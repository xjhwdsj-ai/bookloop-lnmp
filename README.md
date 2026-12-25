# BookLoop · 校园好书循环站（课业1 · Docker LNMP）

> 25大数据2班 · 课业1公开代码仓库  
> 用 **Docker Compose** 编排一个可实际运行的 **LNMP（Linux + Nginx + MySQL + Python）** 小网站。  
> 网站同时包含前端页面与后端接口，支持搜索、分类、排序、上架、预订、取消预订和 MySQL 持久化。

![BookLoop 首页](docs/screenshots/lnmp-home.png)

## 1. 项目亮点

- **完整的 LNMP 容器栈**：`nginx`（静态站点 + 反向代理）、`backend`（Python 3.12 + Flask + Gunicorn）、`mysql`（MySQL 8.0）由 Docker Compose 统一编排，三者处于自定义 bridge 网络 `bookloop_net`。
- **真实的前后端小网站**：不是静态演示页。前端通过 `fetch()` 调用 `/api/*`，后端用 PyMySQL 对 MySQL 进行查询、参数校验、写入和状态流转。
- **可验证的业务功能**：12 条中文种子图书，6 个分类；可发布新书、预订、取消预订，带 `healthcheck`、持久化数据卷和自动初始化 SQL。
- **工程化交付**：提供 `.env.example`、Dockerfile、Nginx 配置、初始化 SQL、一键启动/停止/重置/验收脚本。
- **真实环境验收**：2026-12-25 在本机 WSL2 Ubuntu 24.04 的 Docker Engine 29.1.3 / Compose 2.40.3 上实际运行；Playwright 驱动 Edge 的端到端验收 **30 项全部通过**。

## 2. 架构

```mermaid
flowchart LR
    U["浏览器 / curl"] -->|"http://localhost:8080"| N["nginx:1.27-alpine<br/>静态前端 + /api/ 反向代理"]
    N -->|"backend:5000<br/>Docker 内网"| B["backend: Python 3.12<br/>Flask 3.1 + Gunicorn 23"]
    B -->|"PyMySQL:3306<br/>utf8mb4"| D["mysql:8.0<br/>数据库 bookloop"]
    subgraph compose["Docker Compose 项目 bookloop-lnmp · 网络 bookloop_net"]
        N
        B
        D
    end
    D --- V[("命名卷 bookloop_mysql_data")]
```

| 层 | 容器 / 镜像 | 作用 | 是否暴露到宿主机 |
|---|---|---|---|
| Web / 反向代理 | `bookloop-nginx`（`bookloop/nginx:1.0.0`，基于 `nginx:1.27-alpine`） | 托管 `index.html` / `styles.css` / `app.js`；将 `/api/` 反代到 `backend:5000`；添加 `X-Edge-Node` 响应头；提供 `/healthz` | 是，`${HTTP_PORT:-8080}:80` |
| 应用 | `bookloop-backend`（`bookloop/backend:1.0.0`，基于 `python:3.12-slim`） | Flask 3.1 + Gunicorn 23 + PyMySQL 1.1.1；提供 JSON API、参数校验和业务逻辑 | 否，仅 Compose 内网 5000 |
| 数据库 | `bookloop-mysql`（`mysql:8.0`，实测 8.0.46） | 存储书目；首次启动执行 `mysql/init.sql`；命名卷持久化 | 否，仅 Compose 内网 3306 |

**请求路径**：浏览器 → Nginx 容器 `:8080` → `/api/` 反代至 `backend:5000` → PyMySQL → `mysql:3306`；静态资源由 Nginx 直接返回。

## 3. 网站功能

**BookLoop 校园好书循环站** 是一个面向同学的二手书循环平台，视觉采用暖纸色 + 深绿 + 珊瑚橙的编辑式设计，前端完全本地运行、不依赖外部 CDN。

- **首页**：品牌 Hero、书本拼贴、实时书架统计（等待新主人的书、总上架数、预计省下的购书预算）。
- **今日书架**：卡片式展示图书封面、分类、成色、循环价、原价、介绍、主人与校区。
- **搜索 / 分类 / 排序**：关键词搜索（书名/作者/介绍/昵称），6 个分类过滤，最近上架 / 价格升序 / 价格降序。
- **发布一本书**：模态表单，前端校验 + 后端二次校验；成功后新书以“最近上架”出现在书架最前。
- **预订 / 取消预订**：状态从 `available → reserved → available`，由 MySQL 持久化；库存统计实时更新。
- **空状态 / 加载骨架 / Toast**：对无结果、网络错误、操作结果均有反馈。

## 4. 目录结构

```text
bookloop-lnmp/
├── docker-compose.yml          # 3 个服务 + 健康检查 + 网络 + 命名卷
├── .env.example                # 本地教学配置模板（复制为 .env）
├── backend/
│   ├── app.py                  # Flask API、参数校验、MySQL 访问
│   ├── wsgi.py                 # Gunicorn 入口
│   ├── requirements.txt        # Flask / gunicorn / PyMySQL
│   └── Dockerfile
├── frontend/
│   ├── index.html              # 语义化页面与发布表单
│   ├── styles.css              # 响应式视觉样式（无外部资源）
│   ├── app.js                  # 原生 JS：请求、筛选、表单、Toast
│   ├── nginx.conf              # 静态托管、反向代理、gzip、日志格式
│   └── Dockerfile
├── mysql/init.sql              # 建表 + 索引 + 12 条 UTF-8 种子数据
├── scripts/
│   ├── setup.sh                # 一键启动并等待三个服务 healthy
│   ├── stop.sh                 # 停止并保留数据卷
│   ├── reset-data.sh           # 需显式确认后重置本项目演示数据卷
│   └── verify.sh               # 无浏览器依赖的快速验收
└── docs/screenshots/           # 本仓库真实运行截图
```

## 5. 快速开始

### 环境要求

- Linux 或 WSL2 Ubuntu，Docker Engine + Docker Compose v2；
- 可访问 Docker 镜像源（国内网络可在 `/etc/docker/daemon.json` 配置 `registry-mirrors`）。

### 启动

```bash
git clone https://github.com/xjhwdsj-ai/bookloop-lnmp.git
cd bookloop-lnmp
bash scripts/setup.sh
```

脚本会从 `.env.example` 生成本地 `.env`，执行 `docker compose up -d --build`，并等待 MySQL、后端、Nginx 均变为 `healthy`。

打开 **http://localhost:8080**。停止：`bash scripts/stop.sh`。

> 如果 8080 已被占用，编辑 `.env` 中的 `HTTP_PORT` 后重新 `docker compose up -d`。

### 配置项（`.env.example`）

| 变量 | 默认教学值 | 说明 |
|---|---|---|
| `HTTP_PORT` | `8080` | Nginx 发布到宿主机的端口 |
| `MYSQL_ROOT_PASSWORD` | `LabRoot_2026` | MySQL root 口令，仅本地教学用 |
| `MYSQL_DATABASE` / `MYSQL_USER` | `bookloop` / `bookloop` | 数据库与业务账号 |
| `MYSQL_PASSWORD` | `LabBook_2026` | 业务账号口令，仅本地教学用 |
| `APP_VERSION` | `1.0.0` | 后端版本 |
| `REPOSITORY_URL` | 本仓库地址 | 页面页脚“查看源代码”链接 |

⚠ **安全说明**：仓库内口令均为本地教学演示默认值，真实部署必须替换为随机强口令并使用密钥管理；不要提交自行创建的 `.env`。

## 6. API 一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 进程与数据库健康检查；Docker healthcheck 使用 |
| GET | `/api/meta` | 站点信息、运行模式 `Docker Compose · LNMP`、版本与拓扑 |
| GET | `/api/books?keyword=&category=&sort=` | 查询图书；`sort=newest/price_asc/price_desc`；返回 `items/summary/category_counts` |
| POST | `/api/books` | 发布一本书，JSON：`title, author, category, condition, price, original_price?, owner_name, campus, description`；成功 201 |
| POST | `/api/books/{id}/reserve` | `available → reserved`；状态已变化返回 409 |
| POST | `/api/books/{id}/release` | `reserved → available`；状态已变化返回 409 |

**数据库 `books` 表**：`id`、`title`、`author`、`category`、`condition_label`、`price`、`original_price`、`owner_name`、`campus`、`description`、`cover`、`status`(ENUM `available/reserved/exchanged`)、`created_at`、`updated_at`；带分类、状态、上架时间索引。

前后端都做输入校验：书名 2–80 字，作者 2–60 字，介绍 4–300 字，价格为 0–9999.99，原价不得低于循环价；SQL 全部使用 `%s` 参数化，前端动态文本使用 HTML 转义。

## 7. 实际运行与验收记录

执行环境：Windows 10 Home + WSL2 Ubuntu 24.04.4，Docker Engine **29.1.3**，Docker Compose **2.40.3**，内核 6.6.87-microsoft-standard-WSL2，24 vCPU，约 7.7 GiB 内存分配给 WSL。

```text
$ docker compose ps
bookloop-mysql     mysql:8.0               Up (healthy)   3306/tcp
bookloop-backend   bookloop/backend:1.0.0  Up (healthy)   5000/tcp
bookloop-nginx     bookloop/nginx:1.0.0    Up (healthy)   0.0.0.0:8080->80/tcp

$ curl -s http://localhost:8080/api/health
{"status":"ok","database":"up","app":"BookLoop","version":"1.0.0"}
```

**浏览器端到端验收（Playwright → Microsoft Edge，真实 HTTP/API/数据库）**：30 项检查全部通过，无控制台错误、无横向溢出。

- 初始 12 本书、11 本可预订；预计节省 `¥650`；
- 分类“文学”返回 2 本；搜索 `Python` 返回 1 本；按价格升序首本为 `¥12`；
- 通过页面表单发布《平凡的世界（全三册）》成功，总上架 13 本、可预订 12 本、预计节省 `¥722`；新书出现在最前；
- 预订后状态变为“已预订”、可预订 11 本、Toast 提示成功；取消预订后恢复可预订 12 本；
- 非法 POST 返回 400 字段错误；预订不存在的 id 返回 409。

运行 `bash scripts/verify.sh`（无需浏览器）当前环境返回 **10 checks passed**。仓库的 `mysql/init.sql` 保持 12 条种子，额外的第 13 条来自验收过程中的真实上架操作。

### 真实运行截图

| 首页（首屏） | 今日书架 |
|---|---|
| ![首页](docs/screenshots/lnmp-home.png) | ![书架](docs/screenshots/lnmp-shelf.png) |

| 发布表单（填写中） | 发布成功（13 本，Toast） |
|---|---|
| ![发布表单](docs/screenshots/lnmp-publish-form.png) | ![发布成功](docs/screenshots/lnmp-publish-success.png) |

![预订成功](docs/screenshots/lnmp-reserved.png)

**真实 Windows Terminal 命令输出截图（服务健康、HTTP 响应头、MySQL UTF-8 数据、网络与卷）**：

![终端验证](docs/screenshots/lnmp-terminal.png)

原始验收数据保存在交付材料的 `evidence/lnmp-e2e.json`、`evidence/lnmp-browser-metrics.json`、`evidence/lnmp-terminal.png`。本仓库的图片均来自本次实际运行。

## 8. 重新初始化与注意

- 仅重建本项目演示数据卷：`CONFIRM_RESET=bookloop-reset bash scripts/reset-data.sh`（会清空 `bookloop_mysql_data`，请先备份需要的数据）。
- `mysql/init.sql` 首行 `SET NAMES utf8mb4`，确保中文种子数据通过 UTF-8 写入（MySQL 客户端默认字符集不一致时尤其重要）。
- 本项目为单机教学环境，MySQL 直接存演示口令且 Nginx 仅 HTTP；生产化应补充 TLS、最小权限账号、Secret 管理、备份与监控。
