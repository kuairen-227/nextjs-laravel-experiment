# Issue Tracker — Laravel Go (Goravel + Inertia + React)

Go full-stack framework [Goravel](https://www.goravel.dev) v1.18.1 + official `goravel/inertia` adapter (Inertia v3) + React 19 + PostgreSQL 16.

| Item | Value |
|---|---|
| App | http://127.0.0.1:8101 |
| PostgreSQL (host) | 127.0.0.1:15101 (db `lg_app`, user `lg`) |
| Compose project | `lg` |

```
make up                 # start PostgreSQL + build + run the app
make reset PHASE=1|2|3  # fresh schema + common fixture (docs/spec/seed-data.json)
make test PHASE=1|2|3   # Go server-side tests (db lg_test) + Playwright acceptance tests up to PHASE
make down
```

Requirements: Docker (postgres:16), Go (toolchain auto-download for 1.26), Node 22 + pnpm, Playwright with Chromium (`require('playwright')`).
Layout: `app/services` (domain rules), `app/http/controllers` (Inertia pages), `resources/js/Pages` (React), `tests/` (Go) and `tests/e2e` (Playwright).
