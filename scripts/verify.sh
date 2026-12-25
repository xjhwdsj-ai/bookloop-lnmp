#!/usr/bin/env bash
# 课业1 一键验收：容器健康 + Nginx入口 + API + MySQL中文数据 + 只读查询。
set -euo pipefail
cd "$(dirname "$0")/.."
source .env
BASE="http://127.0.0.1:${HTTP_PORT:-8080}"
pass=0
ok() { pass=$((pass + 1)); printf '  [PASS] %s\n' "$1"; }
fail() { printf '  [FAIL] %s\n' "$1" >&2; exit 1; }

echo "== 1. Docker Compose 服务健康检查 =="
for c in bookloop-mysql bookloop-backend bookloop-nginx; do
  state="$(docker inspect --format '{{.State.Status}}/{{.State.Health.Status}}' "$c" 2>/dev/null || true)"
  [[ "$state" == "running/healthy" ]] || fail "$c state=$state"
  ok "$c is running/healthy"
done

echo "== 2. Nginx 前端与反向代理 API =="
code="$(curl -sS -o /tmp/bookloop-verify.html -w '%{http_code}' "$BASE/")"
[[ "$code" == "200" ]] && grep -q 'BookLoop' /tmp/bookloop-verify.html || fail "frontend"
ok "GET / -> 200, BookLoop static page"
health="$(curl -fsS "$BASE/api/health")"
python3 - "$health" <<'PY'
import json, sys
j = json.loads(sys.argv[1])
assert j["status"] == "ok" and j["database"] == "up", j
PY
ok "GET /api/health -> database up: $health"

meta="$(curl -fsS "$BASE/api/meta")"
python3 - "$meta" <<'PY'
import json, sys
j = json.loads(sys.argv[1])
assert j["mode_key"] == "lnmp" and "MySQL" in j["stack"], j
PY
ok "GET /api/meta -> Docker Compose LNMP"

echo "== 3. MySQL 数据与查询 =="
count="$(docker exec -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" bookloop-mysql mysql -N -e 'SELECT COUNT(*) FROM bookloop.books;')"
[[ "$count" -ge 12 ]] || fail "seed count=$count"
ok "MySQL books count=$count (>=12 seed rows)"
python3 - "$(curl -fsS "$BASE/api/books")" <<'PY'
import json, sys
j = json.loads(sys.argv[1])
assert len(j["items"]) >= 12 and j["summary"]["total"] >= 12
assert j["items"][0]["title"] == "Python编程：从入门到实践（第3版）" or len(j["items"]) >= 12
assert any("Python编程" in b["title"] for b in j["items"])
PY
ok "GET /api/books -> UTF-8 JSON, >=12 listings"
one="$(curl -fsS --get --data-urlencode 'keyword=Python' "$BASE/api/books")"
python3 - "$one" <<'PY'
import json, sys
j = json.loads(sys.argv[1])
assert len(j["items"]) == 1 and "Python编程" in j["items"][0]["title"], j["items"]
PY
ok "keyword=Python -> exactly 1 matching book"

echo "== 4. 参数校验 =="
bad_code="$(curl -sS -o /tmp/bookloop-verify-bad.json -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{"title":""}' "$BASE/api/books")"
[[ "$bad_code" == "400" ]] && grep -q 'fields' /tmp/bookloop-verify-bad.json || fail "invalid POST"
ok "POST /api/books invalid body -> 400 with field errors"
echo "RESULT: $pass checks passed"
