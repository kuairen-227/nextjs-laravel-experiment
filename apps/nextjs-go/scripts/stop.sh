#!/usr/bin/env bash
cd "$(dirname "$0")/.."
if [ -f .run/next.pid ]; then
  pid=$(cat .run/next.pid)
  kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true
  : > .run/next.pid
fi
exit 0
