#!/usr/bin/env bash
# db/migrations/NNN_*.sql を番号順に適用する。MIGRATE_TO=n で n 番までに制限できる。
set -euo pipefail
cd "$(dirname "$0")/.."
PSQL=./scripts/psql.sh
$PSQL -c "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
for f in db/migrations/*.sql; do
  v=$(basename "$f" .sql)
  n=$((10#${v%%_*}))
  if [ -n "${MIGRATE_TO:-}" ] && [ "$n" -gt "$MIGRATE_TO" ]; then continue; fi
  applied=$($PSQL -tA -c "SELECT 1 FROM schema_migrations WHERE version='$v'")
  if [ -z "$applied" ]; then
    echo "migrate: apply $v"
    { echo "BEGIN;"; cat "$f"; echo "INSERT INTO schema_migrations (version) VALUES ('$v');"; echo "COMMIT;"; } | $PSQL
  fi
done
