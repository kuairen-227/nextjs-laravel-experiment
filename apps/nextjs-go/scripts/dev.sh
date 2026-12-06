#!/usr/bin/env bash
# Next.js + Go 構成の起動・停止ヘルパー。 Makefile から呼ぶ。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="$ROOT/.run"
BIN="$ROOT/backend/bin/server"
export GOTOOLCHAIN=local
export DATABASE_URL="${DATABASE_URL:-postgres://ng:ng_dev_password@127.0.0.1:15301/ng_app?sslmode=disable}"
export SEED_PATH="${SEED_PATH:-$ROOT/../../docs/spec/seed-data.json}"
BACKEND_PORT=8302
FRONTEND_PORT=8301
mkdir -p "$RUN"

wait_http() { # url, name, tries
  local i
  for i in $(seq 1 "${3:-60}"); do
    if curl -fsS -o /dev/null "$1" 2>/dev/null; then return 0; fi
    sleep 1
  done
  echo "timeout waiting for $2 ($1)" >&2
  return 1
}

is_running() { [ -f "$RUN/$1.pid" ] && kill -0 "$(cat "$RUN/$1.pid")" 2>/dev/null; }

stop_proc() {
  if is_running "$1"; then
    local pid
    pid="$(cat "$RUN/$1.pid")"
    # 子プロセス（next start など）も含めて停止
    pkill -TERM -P "$pid" 2>/dev/null || true
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
    kill -KILL "$pid" 2>/dev/null || true
  fi
  : >"$RUN/$1.pid"
}

db_up() {
  (cd "$ROOT" && docker compose up -d --wait db >/dev/null)
  # テスト用DB（Goサーバーテスト用）。存在しなければ作成する。
  docker exec ng-postgres psql -U ng -d ng_app -tAc "SELECT 1 FROM pg_database WHERE datname='ng_test'" | grep -q 1 ||
    docker exec ng-postgres psql -U ng -d ng_app -c "CREATE DATABASE ng_test" >/dev/null
}

build_backend() {
  (cd "$ROOT/backend" && go build -o bin/server ./cmd/server)
}

build_frontend() {
  (cd "$ROOT/frontend" && { [ -d node_modules ] || pnpm install --frozen-lockfile; } && pnpm exec next build)
}

# start_bg NAME DIR CMD...: 端末から切り離してバックグラウンド起動し、PIDを記録する
start_bg() {
  local name="$1" dir="$2"
  shift 2
  (cd "$dir" && exec setsid "$@" >"$RUN/$name.log" 2>&1 </dev/null) &
  echo $! >"$RUN/$name.pid"
}

start_backend() {
  is_running backend && return 0
  start_bg backend "$ROOT/backend" "$BIN"
  wait_http "http://127.0.0.1:$BACKEND_PORT/api/healthz" backend 30
}

start_frontend() {
  is_running frontend && return 0
  start_bg frontend "$ROOT/frontend" ./node_modules/.bin/next start -H 127.0.0.1 -p "$FRONTEND_PORT"
  wait_http "http://127.0.0.1:$FRONTEND_PORT/login" frontend 60
}

case "${1:-}" in
  up)
    db_up
    build_backend
    if [ ! -f "$ROOT/frontend/.next/BUILD_ID" ] || [ -n "${REBUILD:-}" ]; then build_frontend; fi
    start_backend
    start_frontend
    echo "up: frontend http://localhost:$FRONTEND_PORT  backend http://127.0.0.1:$BACKEND_PORT  db 127.0.0.1:15301"
    ;;
  build)
    build_backend
    build_frontend
    ;;
  down)
    stop_proc frontend
    stop_proc backend
    (cd "$ROOT" && docker compose down >/dev/null 2>&1 || true)
    echo "down"
    ;;
  reset)
    phase="${2:?phase required}"
    db_up
    build_backend
    was_running=0
    if is_running backend; then was_running=1; fi
    stop_proc backend
    "$BIN" reset --phase "$phase"
    # 接続プールのキャッシュを持ち越さないため、リセット後にバックエンドを起動し直す
    if [ "$was_running" = 1 ] || is_running frontend; then start_backend; fi
    ;;
  *)
    echo "usage: $0 {up|build|down|reset PHASE}" >&2
    exit 2
    ;;
esac
