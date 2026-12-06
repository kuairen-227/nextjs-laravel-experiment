#!/usr/bin/env bash
# Phase 2 の DB へ Phase 3 のスキーマ変更を適用する移行確認（make reset PHASE=3 は使わない）。
#  1. Phase 2 までのスキーマ(001,002)で DB を作り、Phase 2 fixture + 追加コメントを投入
#  2. 移行前スナップショット（件数・内容ハッシュ・代表値）を取得
#  3. 003 を適用（アプリ起動中のまま）
#  4. 移行後スナップショットが移行前と一致することを確認（履歴の遡及生成なし）
#  5. Phase 3 機能（ラベル・履歴・通知）が既存データ上で使えることをAPI経由で確認
set -euo pipefail
cd "$(dirname "$0")/.."
export GOTOOLCHAIN="${GOTOOLCHAIN:-go1.27.4}"
PSQL=./scripts/psql.sh
OUT=${OUT:-.run/migrate-check}
mkdir -p "$OUT"

snapshot() {
  $PSQL -tA <<'SQL'
SELECT 'users            ', count(*), md5(coalesce(string_agg(concat_ws('|', id, name, email, password_hash, created_at), ';' ORDER BY id), '')) FROM users
UNION ALL SELECT 'projects         ', count(*), md5(coalesce(string_agg(concat_ws('|', id, name, description, owner_id, created_at, updated_at), ';' ORDER BY id), '')) FROM projects
UNION ALL SELECT 'project_members  ', count(*), md5(coalesce(string_agg(concat_ws('|', project_id, user_id, role, joined_at), ';' ORDER BY project_id, user_id), '')) FROM project_members
UNION ALL SELECT 'issues           ', count(*), md5(coalesce(string_agg(concat_ws('|', id, project_id, title, description, status, created_by, coalesce(assignee_id,'-'), created_at, updated_at), ';' ORDER BY id), '')) FROM issues
UNION ALL SELECT 'issues(assigned) ', count(*), '' FROM issues WHERE assignee_id IS NOT NULL
UNION ALL SELECT 'comments         ', count(*), md5(coalesce(string_agg(concat_ws('|', id, issue_id, author_id, body, created_at), ';' ORDER BY id), '')) FROM comments
UNION ALL SELECT 'sample issue-001 ', 1, (SELECT concat_ws('|', title, status, assignee_id, created_by) FROM issues WHERE id = 'issue-001')
UNION ALL SELECT 'sample project   ', 1, (SELECT concat_ws('|', name, owner_id) FROM projects WHERE id = 'project-main');
SQL
}

echo "== [1] Phase 2 スキーマ(001,002)でDBを作成し Phase 2 fixture を投入"
$PSQL -c "SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
MIGRATE_TO=2 ./scripts/migrate.sh
go run ./cmd/seed ../../docs/spec/seed-data.json 2
$PSQL <<'SQL'
INSERT INTO comments (id, issue_id, author_id, body) VALUES
  ('comment-m1', 'issue-001', 'alice', '移行前のコメント1'),
  ('comment-m2', 'issue-001', 'bob',   '移行前のコメント2'),
  ('comment-m3', 'issue-002', 'charlie', '移行前のコメント3');
SQL
echo "   Phase 2 までのテーブル: $($PSQL -tA -c "SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema='public'")"
snapshot | tee "$OUT/before.txt"

echo "== [2] Phase 3 スキーマ(003)を既存DBへ適用（reset は実行しない）"
./scripts/migrate.sh
echo "   適用後のテーブル: $($PSQL -tA -c "SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema='public'")"

echo "== [3] 移行後スナップショットと比較"
snapshot | tee "$OUT/after.txt"
diff "$OUT/before.txt" "$OUT/after.txt" && echo "   OK: 既存データは移行前後で一致"
hist=$($PSQL -tA -c "SELECT count(*) FROM issue_status_history")
[ "$hist" = "0" ] && echo "   OK: 状態履歴は遡及生成されていない (issue_status_history=0)"
[ "$($PSQL -tA -c "SELECT count(*) FROM labels")" = "0" ] && [ "$($PSQL -tA -c "SELECT count(*) FROM notifications")" = "0" ] && echo "   OK: labels / notifications は空で利用可能"

echo "== [4] 既存データ上で Phase 3 機能を利用（アプリ経由）"
APP_BASE_URL="${APP_BASE_URL:-http://127.0.0.1:${APP_PORT:-8103}}" node scripts/migrate-check-api.mjs

echo "== [5] 利用後のDB確認"
$PSQL -tA <<'SQL'
SELECT 'labels=' || (SELECT count(*) FROM labels) || ' issue_labels=' || (SELECT count(*) FROM issue_labels)
    || ' history=' || (SELECT count(*) FROM issue_status_history) || ' notifications=' || (SELECT count(*) FROM notifications)
    || ' comments=' || (SELECT count(*) FROM comments);
SQL
echo "migrate-check: OK"
