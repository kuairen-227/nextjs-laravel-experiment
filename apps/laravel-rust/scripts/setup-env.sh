#!/usr/bin/env sh
# Creates .env for the comparison setup when it does not exist yet.
set -eu

cd "$(dirname "$0")/.."

[ -f .env ] && exit 0

cp .env.example .env

set_var() {
    sed -i "s#^$1=.*#$1=$2#" .env
}

set_var APP_ENV local
set_var APP_DEBUG false
set_var APP_URL "http://127.0.0.1:${APP_PORT:-8102}"
set_var DATABASE_URL "postgres://postgres:postgres@127.0.0.1:${DB_PORT:-54102}/laravel_rust"

printf 'SERVER_HOST=127.0.0.1\nSERVER_PORT=%s\n' "${APP_PORT:-8102}" >> .env

cargo run --quiet -- key:generate
