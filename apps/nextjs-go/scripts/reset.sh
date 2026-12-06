#!/usr/bin/env bash
# make reset PHASE=n: スキーマを作り直し、Phase n の共通fixtureを投入する。
set -euo pipefail
cd "$(dirname "$0")/.."
PHASE="${1:-3}"
./scripts/psql.sh -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
./scripts/migrate.sh
go run ./cmd/seed ../../docs/spec/seed-data.json "$PHASE"
