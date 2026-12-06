#!/usr/bin/env bash
# Phase 2 完了commitで作ったDBへ Phase 3 のマイグレーションを適用し、データ保持を確認する。
# `make reset PHASE=3` は使わない（Phase 3 fixtureへリセットしない）。
#
#   make migrate-check            # PHASE2_COMMIT 既定値は Phase 1+2 完了 commit
#   PHASE2_COMMIT=<sha> make migrate-check
set -euo pipefail

PHASE2_COMMIT=${PHASE2_COMMIT:-5fb21b3ce868b7c3bfa20380a7ed9a7b2792c1dd50a6d3773ba085e6f8150c61}
CHECK_DB=${CHECK_DB:-laravel_go_migcheck}
CHECK_PORT=${CHECK_PORT:-8191}

APP_DIR=$(cd "$(dirname "$0")/.." && pwd)
REPO_ROOT=$(cd "$APP_DIR/../.." && pwd)
WORK=$(mktemp -d)
PSQL="docker exec -i exp-laravel-go-db-1 psql -U postgres -v ON_ERROR_STOP=1 -At"
BASE_URL=${DATABASE_URL%/*}
export DATABASE_URL="${BASE_URL}/${CHECK_DB}?sslmode=disable"
export SERVER_PORT=$CHECK_PORT
export APP_URL="http://127.0.0.1:${CHECK_PORT}"
export GOTOOLCHAIN=${GOTOOLCHAIN:-go1.27.4}

cleanup() {
  [ -n "${SERVER_PID:-}" ] && kill "$SERVER_PID" 2>/dev/null || true
  git -C "$REPO_ROOT" worktree remove --force "$WORK/phase2" 2>/dev/null || true
}
trap cleanup EXIT

step() { echo; echo "== $*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
sql() { $PSQL -d "$CHECK_DB" -c "$1"; }

# 保持確認の対象（Phase 2 までのデータ）。テーブルごとの件数と内容ハッシュ。
snapshot() {
  sql "SELECT 'users', count(*), md5(string_agg(id||'|'||name||'|'||email||'|'||password, ',' ORDER BY id)) FROM users
       UNION ALL SELECT 'projects', count(*), md5(string_agg(id||'|'||name||'|'||coalesce(description,'')||'|'||owner_id, ',' ORDER BY id)) FROM projects
       UNION ALL SELECT 'project_members', count(*), md5(string_agg(project_id||'|'||user_id||'|'||role, ',' ORDER BY id)) FROM project_members
       UNION ALL SELECT 'issues', count(*), md5(string_agg(id||'|'||project_id||'|'||title||'|'||status||'|'||created_by||'|'||coalesce(assignee_id::text,'-')||'|'||updated_at, ',' ORDER BY id)) FROM issues
       UNION ALL SELECT 'comments', count(*), md5(string_agg(id||'|'||issue_id||'|'||user_id||'|'||body, ',' ORDER BY id)) FROM comments
       UNION ALL SELECT 'issues_with_assignee', count(*), '-' FROM issues WHERE assignee_id IS NOT NULL"
}

step "Phase 2 commit ${PHASE2_COMMIT} をビルド"
git -C "$REPO_ROOT" cat-file -e "${PHASE2_COMMIT}^{commit}" || fail "commit が見つかりません"
git -C "$REPO_ROOT" worktree add --detach "$WORK/phase2" "$PHASE2_COMMIT" >/dev/null
(cd "$WORK/phase2/apps/laravel-go" && go build -o "$WORK/app-phase2" .)

step "検証用DB ${CHECK_DB} を作り直す"
$PSQL -d postgres -c "DROP DATABASE IF EXISTS ${CHECK_DB}" -c "CREATE DATABASE ${CHECK_DB}" >/dev/null

step "Phase 2 のスキーマ適用とフィクスチャ投入"
cd "$APP_DIR"
"$WORK/app-phase2" migrate
"$WORK/app-phase2" fixtures:load --phase=2
sql "INSERT INTO comments (issue_id, user_id, body, created_at, updated_at)
     SELECT id, assignee_id, 'Phase 2 時点のコメント ' || id, now(), now() FROM issues WHERE assignee_id IS NOT NULL AND id <= 3"
sql "SELECT to_regclass('labels') IS NULL AND to_regclass('notifications') IS NULL" | grep -qx t || fail "Phase 2 DBにPhase 3テーブルがあります"

step "移行前スナップショット"
snapshot | tee "$WORK/before.txt"

step "Phase 3 のマイグレーションを既存DBへ適用"
go build -o "$WORK/app-phase3" .
"$WORK/app-phase3" migrate

step "移行後スナップショット"
snapshot | tee "$WORK/after.txt"
diff "$WORK/before.txt" "$WORK/after.txt" && echo "OK: Phase 2 までのデータは件数・内容とも保持されている"

step "Phase 3 の保存領域と、履歴を遡及生成していないこと"
for t in labels issue_labels issue_status_histories notifications; do
  n=$(sql "SELECT count(*) FROM $t") || fail "$t が使えません"
  [ "$n" = 0 ] || fail "$t に移行直後 $n 行あります（遡及生成禁止）"
  echo "OK: $t は存在し 0 行"
done

step "移行済みDBでPhase 3機能を実行（ラベル・状態履歴・通知）"
"$WORK/app-phase3" serve >"$WORK/serve.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 60); do curl -fs "$APP_URL/up" >/dev/null 2>&1 && break; sleep 1; done
curl -fs "$APP_URL/up" >/dev/null || { cat "$WORK/serve.log"; fail "アプリが起動しません"; }

JAR="$WORK/jar"
token() { grep XSRF-TOKEN "$JAR" | awk '{print $7}' | python3 -c "import sys,urllib.parse;print(urllib.parse.unquote(sys.stdin.read().strip()))"; }
call() { # method path json
  curl -s -b "$JAR" -c "$JAR" -X "$1" -H "X-XSRF-TOKEN: $(token)" -H 'Content-Type: application/json' -H 'Accept: application/json' \
    ${3:+-d "$3"} -o /dev/null -w '%{http_code}' "$APP_URL$2"
}
curl -s -c "$JAR" -o /dev/null "$APP_URL/login"
[ "$(call POST /login '{"email":"alice@example.test","password":"DemoPass123!"}')" = 302 ] || fail "ログインできません"

PROJECT=$(sql "SELECT id FROM projects WHERE name='Issue Tracker開発'")
ISSUE=$(sql "SELECT id FROM issues WHERE project_id=$PROJECT AND assignee_id IS NOT NULL AND status='Open' ORDER BY id LIMIT 1")
ASSIGNEE=$(sql "SELECT assignee_id FROM issues WHERE id=$ISSUE")
ALICE=$(sql "SELECT id FROM users WHERE email='alice@example.test'")

call POST "/projects/$PROJECT/labels" '{"name":"移行確認","color":"#1d76db"}' >/dev/null
LABEL=$(sql "SELECT id FROM labels WHERE project_id=$PROJECT AND name='移行確認'")
[ -n "$LABEL" ] || fail "ラベルを作成できません"
call PUT "/projects/$PROJECT/issues/$ISSUE/labels" "{\"label_ids\":[$LABEL]}" >/dev/null
call PUT "/projects/$PROJECT/issues/$ISSUE" '{"title":"移行確認","status":"Closed","assignee_id":'"$ASSIGNEE"'}' >/dev/null
call POST "/projects/$PROJECT/issues/$ISSUE/comments" '{"body":"移行後のコメント"}' >/dev/null

[ "$(sql "SELECT count(*) FROM issue_labels WHERE issue_id=$ISSUE AND label_id=$LABEL")" = 1 ] || fail "ラベル付与"
[ "$(sql "SELECT count(*) FROM issue_status_histories WHERE issue_id=$ISSUE AND from_status='Open' AND to_status='Closed' AND changed_by=$ALICE")" = 1 ] || fail "状態履歴"
[ "$(sql "SELECT count(*) FROM issue_status_histories")" = 1 ] || fail "既存Issueへ履歴が遡及生成されています"
[ "$(sql "SELECT count(*) FROM notifications WHERE user_id=$ASSIGNEE AND issue_id=$ISSUE")" = 1 ] || fail "通知"
echo "OK: ラベル付与・状態履歴1件・担当者宛て通知1件"

step "結果: Phase 2 DB への Phase 3 移行確認 OK"
