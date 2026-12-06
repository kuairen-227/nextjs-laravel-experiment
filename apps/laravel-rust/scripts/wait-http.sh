#!/usr/bin/env bash
# usage: wait-http.sh URL [seconds]
url="$1"; n="${2:-90}"
for _ in $(seq 1 "$n"); do
  curl -fsS -o /dev/null "$url" 2>/dev/null && exit 0
  sleep 1
done
echo "timed out waiting for $url" >&2
exit 1
