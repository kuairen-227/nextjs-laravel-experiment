#!/usr/bin/env bash
# make test PHASE=n: 当該Phaseまでの参考テスト（Go静的検査 + API/UIテスト）
set -euo pipefail
cd "$(dirname "$0")/.."
export GOTOOLCHAIN="${GOTOOLCHAIN:-go1.27.4}"
PHASE="${1:-3}"
export PHASE
export APP_BASE_URL="${APP_BASE_URL:-http://127.0.0.1:${APP_PORT:-8103}}"
go vet ./internal/... ./cmd/...
./scripts/reset.sh "$PHASE"
files=()
for n in $(seq 1 "$PHASE"); do files+=("tests/phase${n}.test.mjs"); done
node --test --test-concurrency=1 "${files[@]}"
