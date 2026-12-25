#!/usr/bin/env bash
# 一键启动课业1：Linux + Nginx + MySQL + Python(Flask) 的 Docker Compose 环境
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "[bookloop] 已从 .env.example 生成本地教学配置 .env"
fi

docker compose up -d --build
echo "[bookloop] 等待服务健康检查通过..."
for i in $(seq 1 90); do
  status="$(docker inspect --format '{{.State.Health.Status}}' bookloop-nginx 2>/dev/null || true)"
  backend="$(docker inspect --format '{{.State.Health.Status}}' bookloop-backend 2>/dev/null || true)"
  mysql="$(docker inspect --format '{{.State.Health.Status}}' bookloop-mysql 2>/dev/null || true)"
  if [[ "$status" == "healthy" && "$backend" == "healthy" && "$mysql" == "healthy" ]]; then
    echo "[bookloop] 三个服务均已 healthy"
    docker compose ps
    echo "[bookloop] 打开 http://localhost:${HTTP_PORT:-8080}"
    exit 0
  fi
  sleep 2
done
echo "[bookloop] 等待超时，请查看 docker compose ps 与 docker compose logs" >&2
docker compose ps
exit 1
