#!/usr/bin/env bash
# compose の db コンテナ内の psql を呼ぶ
exec docker compose -f "$(dirname "$0")/../compose.yaml" exec -T db psql -U postgres -d nextjs_go -v ON_ERROR_STOP=1 -q "$@"
