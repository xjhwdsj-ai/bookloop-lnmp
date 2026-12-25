(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const CATEGORY_MARKS = {
    计算机: "</>",
    文学: "文",
    社科: "社",
    艺术: "艺",
    科普: "科",
    外语: "Aa",
  };
  const STATUS_META = {
    available: { label: "可预订", cls: "" },
    reserved: { label: "已预订", cls: "is-reserved" },
    exchanged: { label: "已传递", cls: "is-exchanged" },
  };
  const SORT_HINTS = {
    newest: "按最新上架排序",
    price_asc: "按循环价从低到高",
    price_desc: "按循环价从高到低",
  };
  const SORT_OPTIONS = ["newest", "price_asc", "price_desc"];

  const state = {
    meta: null,
    items: [],
    summary: null,
    categories: [],
    activeCategory: "",
    keyword: "",
    sort: "newest",
    requestId: 0,
    busyIds: new Set(),
    lastRouting: null,
    lastEdgeNode: null,
    lastAppNode: null,
  };

  const els = {
    envLabel: $("#envLabel"),
    artAvailable: $("#artAvailable"),
    statAvailable: $("#statAvailable"),
    statTotal: $("#statTotal"),
    statSaved: $("#statSaved"),
    footerEnv: $("#footerEnv"),
    repoLink: $("#repoLink"),
    searchInput: $("#searchInput"),
    clearSearch: $("#clearSearch"),
    sortSelect: $("#sortSelect"),
    categoryChips: $("#categoryChips"),
    routeBar: $("#routeBar"),
    resultCount: $("#resultCount"),
    resultHint: $("#resultHint"),
    bookGrid: $("#bookGrid"),
    emptyState: $("#emptyState"),
    publishModal: $("#publishModal"),
    publishForm: $("#publishForm"),
    publishTitle: $("#publishTitle"),
    closeModal: $("#closeModal"),
    cancelPublish: $("#cancelPublish"),
    submitPublish: $("#submitPublish"),
    formError: $("#formError"),
    descCount: $("#descCount"),
    toast: $("#toast"),
    toastText: $("#toastText"),
    toastIcon: $("#toastIcon"),
  };

  const defaultEmptyHtml = els.emptyState.innerHTML;
  let searchTimer = null;
  let toastTimer = null;

  class ApiError extends Error {
    constructor(message, data = {}, status = 0) {
      super(message);
      this.name = "ApiError";
      this.data = data;
      this.status = status;
    }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    }[character]));
  }

  function formatInteger(value) {
    const number = Number(value || 0);
    return Number.isFinite(number) ? number.toLocaleString("zh-CN") : "0";
  }

  function formatPrice(value) {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return "0";
    return Number.isInteger(number) ? String(number) : number.toFixed(2);
  }

  async function requestJSON(url, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers: { Accept: "application/json", ...(options.headers || {}) },
      });
    } catch (error) {
      throw new ApiError("无法连接到书架服务，请检查网络或稍后重试");
    }
    let data = {};
    try {
      data = await response.json();
    } catch (error) {
      data = {};
    }
    if (!response.ok) {
      throw new ApiError(data.error || `请求未成功（${response.status}）`, data, response.status);
    }
    return { data, response };
  }

  function showToast(message, type = "success") {
    window.clearTimeout(toastTimer);
    els.toast.hidden = false;
    els.toast.classList.toggle("is-error", type === "error");
    els.toastIcon.textContent = type === "error" ? "!" : "✓";
    els.toastText.textContent = message;
    void els.toast.offsetWidth;
    els.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("is-visible");
      window.setTimeout(() => {
        if (!els.toast.classList.contains("is-visible")) els.toast.hidden = true;
      }, 240);
    }, 3600);
  }

  async function loadMeta() {
    try {
      const { data } = await requestJSON("/api/meta");
      state.meta = data;
      document.body.dataset.mode = data.mode_key || "lnmp";
      els.envLabel.textContent = data.mode || "BookLoop";
      els.footerEnv.textContent = `${data.mode || "BookLoop"} · v${data.version || "1.0"}`;
      if (data.repository_url) els.repoLink.href = data.repository_url;
      renderRoute();
    } catch (error) {
      els.envLabel.textContent = "BookLoop 校园好书循环站";
    }
  }

  function renderSummary() {
    const summary = state.summary;
    if (!summary) return;
    els.statAvailable.textContent = formatInteger(summary.available);
    els.artAvailable.textContent = formatInteger(summary.available);
    els.statTotal.textContent = formatInteger(summary.total);
    els.statSaved.textContent = `¥${formatInteger(Math.round(summary.saved))}`;
  }

  function renderChips() {
    const allCount = state.summary ? state.summary.total : 0;
    const chips = [
      `<button type="button" class="chip${state.activeCategory === "" ? " is-active" : ""}" data-category="" aria-pressed="${state.activeCategory === ""}"><span>全部好书</span><span class="chip-count">${allCount}</span></button>`,
    ];
    state.categories.forEach((category) => {
      const active = state.activeCategory === category.name;
      chips.push(
        `<button type="button" class="chip${active ? " is-active" : ""}" data-category="${escapeHtml(category.name)}" aria-pressed="${active}"><span>${escapeHtml(CATEGORY_MARKS[category.name] || "·")} ${escapeHtml(category.name)}</span><span class="chip-count">${category.total}</span></button>`
      );
    });
    els.categoryChips.innerHTML = chips.join("");
  }

  function shortPodName(name) {
    if (!name) return "";
    return name.length > 26 ? `${name.slice(0, 23)}…` : name;
  }

  function renderRoute() {
    const meta = state.meta;
    const routing = state.lastRouting;
    if (!meta || meta.mode_key !== "kubernetes" || !routing) {
      els.routeBar.hidden = true;
      return;
    }

    const cache = String(routing.cache || "").toUpperCase();
    const pills = [];
    if (cache) {
      pills.push(
        `<span class="route-pill ${cache === "HIT" ? "is-cache-hit" : "is-cache-miss"}" title="Redis 缓存命中时无需访问 MySQL；未命中时回源到 MySQL 从库并写入 Redis 主库"><span class="route-key">Redis 缓存</span><span class="route-value">${escapeHtml(cache)}</span></span>`
      );
    }
    const routePairs = [
      ["MySQL 读", routing.mysql_read],
      ["MySQL 写", routing.mysql_write],
      ["Redis 读", routing.redis_read],
      ["Redis 写", routing.redis_write],
    ];
    routePairs.forEach(([label, value]) => {
      pills.push(
        `<span class="route-pill" title="${escapeHtml(label)}：${escapeHtml(value || "本次请求未触发")}"><span class="route-key">${label}</span><span class="route-value${value ? "" : " is-idle"}">${value ? `${value}` : "—"}</span></span>`
      );
    });
    if (state.lastAppNode) {
      pills.push(
        `<span class="route-pill" title="真实处理本次请求的 Flask Pod：${escapeHtml(state.lastAppNode)}"><span class="route-key">Flask Pod</span><span class="route-value">${escapeHtml(shortPodName(state.lastAppNode))}</span></span>`
      );
    }
    if (state.lastEdgeNode) {
      pills.push(
        `<span class="route-pill" title="真实接收本次请求的 Nginx Pod：${escapeHtml(state.lastEdgeNode)}"><span class="route-key">Nginx 入口</span><span class="route-value">${escapeHtml(shortPodName(state.lastEdgeNode))}</span></span>`
      );
    }
    els.routeBar.innerHTML = `
      <div class="route-head">
        <span class="route-live" aria-hidden="true"></span>
        <div><strong>实时请求链路</strong><small>本次页面请求的真实路由</small></div>
      </div>
      <div class="route-items">${pills.join("")}</div>
    `;
    els.routeBar.hidden = false;
    els.routeBar.dataset.cache = cache;
  }

  function skeletonMarkup(count = 8) {
    return Array.from({ length: count }, () => '<div class="skeleton-card" aria-hidden="true"></div>').join("");
  }

  function titleClass(title) {
    const length = Array.from(title || "").length;
    if (length >= 16) return " is-very-long";
    if (length >= 10) return " is-long";
    return "";
  }

  function bookCardMarkup(book) {
    const status = STATUS_META[book.status] || STATUS_META.available;
    const isBusy = state.busyIds.has(book.id);
    let action = "";
    let actionLabel = "";
    let actionClass = "";
    if (book.status === "available") {
      action = "reserve";
      actionLabel = "预订这本书";
    } else if (book.status === "reserved") {
      action = "release";
      actionLabel = "取消预订";
      actionClass = " is-release";
    } else {
      actionLabel = "已找到新主人";
    }
    if (isBusy) actionLabel = "处理中…";

    const original = book.original_price != null
      ? `<span class="price-original">¥${formatPrice(book.original_price)}</span>`
      : "";
    const ownerInitial = Array.from(String(book.owner_name || "书").trim())[0] || "书";
    const disabled = action && !isBusy ? "" : " disabled";
    const categoryMark = CATEGORY_MARKS[book.category] || "·";
    return `
      <article class="book-card${book.status === "reserved" ? " is-reserved" : ""}" data-book-id="${book.id}" style="animation-delay:${Math.min(book.id, 12) * 18}ms">
        <div class="book-cover cover-${escapeHtml(book.cover)}">
          <div class="cover-top">
            <span class="cover-category">${escapeHtml(categoryMark)} · ${escapeHtml(book.category)}</span>
            <span class="cover-id">No.${String(book.id).padStart(2, "0")}</span>
          </div>
          <div class="cover-title${titleClass(book.title)}">${escapeHtml(book.title)}</div>
          <div class="cover-author">${escapeHtml(book.author)}</div>
        </div>
        <div class="book-body">
          <div class="book-tags">
            <span class="tag tag-condition">${escapeHtml(book.condition)}</span>
            <span class="tag tag-status ${status.cls}"><span class="tag-dot" aria-hidden="true"></span>${status.label}</span>
          </div>
          <h3 class="book-title">${escapeHtml(book.title)}</h3>
          <p class="book-author-line">${escapeHtml(book.author)} 著</p>
          <p class="book-desc">${escapeHtml(book.description)}</p>
          <div class="book-owner">
            <span class="owner-avatar" aria-hidden="true">${escapeHtml(ownerInitial)}</span>
            <span>${escapeHtml(book.owner_name)}</span>
            <span class="owner-sep">/</span>
            <span>${escapeHtml(book.campus)}</span>
          </div>
          <div class="book-footer">
            <div class="price-wrap" aria-label="循环价 ${formatPrice(book.price)} 元">
              <span class="price-symbol">¥</span><span class="price-now">${formatPrice(book.price)}</span>${original}
            </div>
            <button class="reserve-btn${actionClass}" type="button" data-id="${book.id}" data-action="${action}"${disabled} aria-label="${escapeHtml(actionLabel)}：${escapeHtml(book.title)}">${escapeHtml(actionLabel)}</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderBooks() {
    const hasItems = state.items.length > 0;
    els.bookGrid.hidden = !hasItems;
    els.emptyState.hidden = hasItems;
    if (hasItems) {
      els.bookGrid.innerHTML = state.items.map(bookCardMarkup).join("");
    } else {
      els.bookGrid.innerHTML = "";
    }
  }

  function updateGridMeta() {
    const count = state.items.length;
    if (count > 0) {
      els.resultCount.textContent = `找到 ${count} 本好书`;
      const filters = [];
      if (state.activeCategory) filters.push(state.activeCategory);
      if (state.keyword) filters.push(`“${state.keyword}”`);
      els.resultHint.textContent = `${filters.length ? filters.join(" · ") + " · " : ""}${SORT_HINTS[state.sort]}`;
    } else {
      els.resultCount.textContent = "暂时没有匹配的书";
      els.resultHint.textContent = "换个关键词或分类试试看";
    }
  }

  function showLoadError(message) {
    els.bookGrid.hidden = true;
    els.emptyState.hidden = false;
    els.emptyState.innerHTML = `
      <div class="empty-mark">!</div>
      <h3>书架暂时没有连上</h3>
      <p>${escapeHtml(message || "请稍后再试")}</p>
      <button class="btn btn-primary js-retry" type="button">重新加载 <span class="btn-arrow">↻</span></button>
    `;
  }

  async function loadBooks({ initial = false } = {}) {
    const requestId = ++state.requestId;
    const firstLoad = initial && state.items.length === 0;
    if (firstLoad) {
      els.bookGrid.hidden = false;
      els.emptyState.hidden = true;
      els.bookGrid.innerHTML = skeletonMarkup(8);
      els.resultCount.textContent = "正在整理书架…";
      els.resultHint.textContent = "请稍候";
    }
    els.bookGrid.setAttribute("aria-busy", "true");

    const params = new URLSearchParams();
    if (state.keyword) params.set("keyword", state.keyword);
    if (state.activeCategory) params.set("category", state.activeCategory);
    if (state.sort) params.set("sort", state.sort);
    const query = params.toString();

    try {
      const { data, response } = await requestJSON(`/api/books${query ? `?${query}` : ""}`, { cache: "no-store" });
      if (requestId !== state.requestId) return;
      state.items = Array.isArray(data.items) ? data.items : [];
      state.summary = data.summary || null;
      state.categories = Array.isArray(data.category_counts) ? data.category_counts : [];
      state.lastRouting = data._routing || null;
      state.lastEdgeNode = response.headers.get("X-Edge-Node");
      state.lastAppNode = response.headers.get("X-App-Node");
      renderSummary();
      renderChips();
      renderBooks();
      updateGridMeta();
      renderRoute();
      if (!state.items.length) {
        els.emptyState.innerHTML = defaultEmptyHtml;
      }
    } catch (error) {
      if (requestId !== state.requestId) return;
      if (error instanceof ApiError) {
        showLoadError(error.message);
      } else {
        showLoadError("加载书架时出现了意外，请稍后重试。");
      }
      els.resultCount.textContent = "加载失败";
      els.resultHint.textContent = "请检查服务状态";
    } finally {
      if (requestId === state.requestId) els.bookGrid.removeAttribute("aria-busy");
    }
  }

  async function handleBookAction(button) {
    const bookId = Number(button.dataset.id);
    const action = button.dataset.action;
    if (!bookId || !["reserve", "release"].includes(action) || state.busyIds.has(bookId)) return;

    state.busyIds.add(bookId);
    button.disabled = true;
    button.textContent = "处理中…";
    const card = button.closest(".book-card");
    if (card) card.classList.add("is-busy");

    try {
      const { data } = await requestJSON(`/api/books/${bookId}/${action}`, { method: "POST" });
      showToast(data.message || (action === "reserve" ? "预订成功" : "已取消预订"));
      state.busyIds.delete(bookId);
      await loadBooks();
    } catch (error) {
      showToast(error.message || "操作未完成，请稍后重试", "error");
      state.busyIds.delete(bookId);
      await loadBooks();
    }
  }

  function openModal() {
    if (!els.publishModal.hidden) return;
    els.publishModal.hidden = false;
    document.body.classList.add("modal-open");
    window.setTimeout(() => {
      const firstInput = els.publishForm.querySelector('[name="title"]');
      if (firstInput) firstInput.focus({ preventScroll: true });
    }, 90);
  }

  function clearFormErrors() {
    $$(".field.is-invalid", els.publishForm).forEach((field) => field.classList.remove("is-invalid"));
    els.formError.hidden = true;
    els.formError.textContent = "";
  }

  function closeModal() {
    if (els.publishModal.hidden) return;
    els.publishModal.hidden = true;
    document.body.classList.remove("modal-open");
    clearFormErrors();
  }

  function showFormError(error) {
    clearFormErrors();
    const fields = error.data && error.data.fields ? error.data.fields : {};
    const keys = Object.keys(fields);
    let firstInvalid = null;
    keys.forEach((key) => {
      const input = els.publishForm.querySelector(`[name="${key}"]`);
      if (!input) return;
      const wrapper = input.closest(".field");
      if (wrapper) wrapper.classList.add("is-invalid");
      if (!firstInvalid) firstInvalid = input;
    });
    const detail = keys.length ? `请检查：${keys.map((key) => fields[key]).join("；")}` : (error.message || "提交失败，请稍后再试");
    els.formError.textContent = detail;
    els.formError.hidden = false;
    if (firstInvalid) firstInvalid.focus({ preventScroll: false });
  }

  async function handlePublishSubmit(event) {
    event.preventDefault();
    clearFormErrors();
    if (!els.publishForm.reportValidity()) return;

    const payload = Object.fromEntries(new FormData(els.publishForm).entries());
    const submitLabel = $(".submit-label", els.submitPublish);
    els.submitPublish.disabled = true;
    submitLabel.textContent = "正在上架…";
    els.publishForm.setAttribute("aria-busy", "true");
    try {
      const { data } = await requestJSON("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      showToast(`《${data.book ? data.book.title : payload.title}》已上架，等待下一位读者。`);
      els.publishForm.reset();
      els.descCount.textContent = "0";
      closeModal();
      state.activeCategory = "";
      state.keyword = "";
      state.sort = "newest";
      els.searchInput.value = "";
      els.sortSelect.value = "newest";
      els.clearSearch.hidden = true;
      state.items = [];
      await loadBooks({ initial: true });
    } catch (error) {
      if (error instanceof ApiError) showFormError(error);
      else showFormError(new ApiError("提交失败，请稍后再试"));
    } finally {
      els.submitPublish.disabled = false;
      submitLabel.textContent = "确认上架";
      els.publishForm.removeAttribute("aria-busy");
    }
  }

  function setActiveCategory(category) {
    state.activeCategory = category;
    renderChips();
    loadBooks();
  }

  function bindEvents() {
    document.addEventListener("click", (event) => {
      const publishTrigger = event.target.closest(".js-open-publish");
      if (publishTrigger) {
        event.preventDefault();
        openModal();
        return;
      }
      if (event.target.closest(".js-retry")) {
        state.items = [];
        loadBooks({ initial: true });
      }
    });

    els.closeModal.addEventListener("click", closeModal);
    els.cancelPublish.addEventListener("click", closeModal);
    els.publishModal.addEventListener("click", (event) => {
      if (event.target.closest("[data-close-modal]")) closeModal();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !els.publishModal.hidden) closeModal();
    });

    els.publishForm.addEventListener("submit", handlePublishSubmit);
    els.publishForm.addEventListener("input", (event) => {
      const field = event.target.closest(".field");
      if (field) field.classList.remove("is-invalid");
    });
    els.publishForm.elements.description.addEventListener("input", (event) => {
      els.descCount.textContent = String(event.target.value.length);
    });

    els.searchInput.addEventListener("input", (event) => {
      const value = event.target.value.trim();
      els.clearSearch.hidden = !event.target.value;
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        if (state.keyword === value) return;
        state.keyword = value;
        loadBooks();
      }, 280);
    });
    els.searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        window.clearTimeout(searchTimer);
        state.keyword = els.searchInput.value.trim();
        loadBooks();
      }
      if (event.key === "Escape") {
        els.searchInput.value = "";
        state.keyword = "";
        els.clearSearch.hidden = true;
        loadBooks();
      }
    });
    els.clearSearch.addEventListener("click", () => {
      els.searchInput.value = "";
      els.clearSearch.hidden = true;
      state.keyword = "";
      els.searchInput.focus();
      loadBooks();
    });
    els.sortSelect.addEventListener("change", (event) => {
      const value = event.target.value;
      state.sort = SORT_OPTIONS.includes(value) ? value : "newest";
      loadBooks();
    });
    els.categoryChips.addEventListener("click", (event) => {
      const chip = event.target.closest("button[data-category]");
      if (!chip) return;
      const category = chip.dataset.category || "";
      if (category === state.activeCategory) return;
      setActiveCategory(category);
    });
    els.bookGrid.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (button) handleBookAction(button);
    });
  }

  function init() {
    bindEvents();
    loadMeta();
    loadBooks({ initial: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
