#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${APP_PORT:-8103}"
mkdir -p .run
if [ -f .run/next.pid ] && kill -0 "$(cat .run/next.pid)" 2>/dev/null; then
  echo "already running (pid $(cat .run/next.pid))"; exit 0
fi
setsid nohup ./node_modules/.bin/next start -p "$PORT" -H 127.0.0.1 > .run/next.log 2>&1 &
echo $! > .run/next.pid
for i in $(seq 1 60); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/auth/me" || true)
  if [ "$code" = "401" ] || [ "$code" = "200" ]; then echo "app ready on :$PORT"; exit 0; fi
  sleep 1
done
echo "app failed to start"; tail -30 .run/next.log; exit 1
