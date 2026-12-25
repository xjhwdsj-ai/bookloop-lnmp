#!/usr/bin/env bash
# 仅重置本项目的教学演示数据卷（bookloop_mysql_data），随后重新初始化并启动。
# 仅用于课程实验数据；如已录入需要保留的真实数据，请勿执行。
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${CONFIRM_RESET:-}" != "bookloop-reset" ]]; then
  echo "将清空本项目演示数据库卷 bookloop_mysql_data。确认请执行：CONFIRM_RESET=bookloop-reset $0" >&2
  exit 2
fi
docker compose down -v
"$(dirname "$0")/setup.sh"
