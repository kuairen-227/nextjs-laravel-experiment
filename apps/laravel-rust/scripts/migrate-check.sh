#!/usr/bin/env bash
# Applies the Phase 3 schema to a database built by the Phase 2 commit, without loading the
# Phase 3 fixture, and compares what the Phase 2 data looked like before and after.
set -euo pipefail

cd "$(dirname "$0")/.."
app_dir="$PWD"
repo_root="$(git rev-parse --show-toplevel)"
phase2_commit="${PHASE2_COMMIT:-050c793b120e587af6c0773dc04b4bde5bcca2afcc030ddaf7999af7683883aa}"
export RUSTUP_TOOLCHAIN="${RUSTUP_TOOLCHAIN:-1.100.1}"

psql_app() {
    docker compose exec -T db psql -U postgres -d laravel_rust -v ON_ERROR_STOP=1 -At "$@"
}

snapshot() {
    psql_app <<'SQL'
select 'users', count(*), coalesce(string_agg(email, ',' order by id), '') from users;
select 'projects', count(*), coalesce(string_agg(name, ',' order by id), '') from projects;
select 'memberships', count(*), coalesce(string_agg(project_id || ':' || user_id || ':' || role, ',' order by id), '') from project_memberships;
select 'issues', count(*), md5(string_agg(id || title || status || created_by_id || coalesce(assignee_id::text, '-') || updated_at, ',' order by id)) from issues;
select 'assigned', count(*), coalesce(string_agg(id || '>' || assignee_id, ',' order by id), '') from issues where assignee_id is not null;
select 'comments', count(*), md5(coalesce(string_agg(id || ':' || issue_id || ':' || user_id || ':' || body, ',' order by id), '')) from comments;
SQL
}

worktree="$(mktemp -d)/phase2"
trap 'git -C "$repo_root" worktree remove --force "$worktree" >/dev/null 2>&1 || true' EXIT

echo "== Building the Phase 2 commit ($phase2_commit) in a temporary worktree"
git -C "$repo_root" worktree add --detach "$worktree" "$phase2_commit" >/dev/null
phase2_app="$worktree/apps/laravel-rust"
cp .env "$phase2_app/.env"

echo "== Creating the Phase 2 database and loading the Phase 2 fixture"
(cd "$phase2_app" && touch src/app.rs && cargo run --quiet -- migrate:fresh --force && cargo run --quiet -- fixture:load 2 --file "$repo_root/docs/spec/seed-data.json")

psql_app <<'SQL'
insert into comments (issue_id, user_id, body, created_at, updated_at)
select id, assignee_id, 'phase 2 comment ' || id, now(), now() from issues where assignee_id is not null and id <= 3;
SQL

snapshot > /tmp/laravel-rust-before.txt
echo "== Before (Phase 2 commit)"
cat /tmp/laravel-rust-before.txt

touch src/app.rs
echo "== Applying the Phase 3 migrations from the current commit ($(git rev-parse HEAD))"
cargo run --quiet -- migrate --force

snapshot > /tmp/laravel-rust-after.txt
echo "== After (Phase 3 commit)"
cat /tmp/laravel-rust-after.txt

diff /tmp/laravel-rust-before.txt /tmp/laravel-rust-after.txt && echo "== Existing data preserved"

echo "== Phase 3 storage is available and empty (no history was back-filled)"
psql_app <<'SQL'
select 'status_changes', count(*) from issue_status_changes;
select 'labels', count(*) from labels;
select 'notifications', count(*) from notifications;
begin;
insert into labels (project_id, name, color, created_at, updated_at) values (1, 'check', '#d73a4a', now(), now());
insert into issue_label (issue_id, label_id) select 1, currval(pg_get_serial_sequence('labels', 'id'));
insert into issue_status_changes (issue_id, from_status, to_status, changed_by_id, created_at, updated_at) values (1, 'Open', 'Closed', 1, now(), now());
insert into notifications (user_id, kind, issue_id, comment_id, created_at, updated_at) select 2, 'comment', issue_id, id, now(), now() from comments limit 1;
select 'writable', (select count(*) from issue_label), (select count(*) from issue_status_changes), (select count(*) from notifications);
rollback;
SQL
