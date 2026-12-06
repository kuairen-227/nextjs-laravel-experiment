# Issue Tracker — Next.js + Go `route.go`

Next.js 16.5.0 の native language support（experimental `goRoutes`）で、API をすべて `app/api/**/route.go`（Go）で実装した構成。
画面（React/TypeScript）は同じ Next.js アプリ内の `fetch` で Go ルートを呼ぶ。詳細な判断は `docs/experiment/nextjs-go/decisions.md`。

- `app/api/**/route.go` … 薄いアダプタ（`internal/app` の関数を呼ぶだけ）
- `internal/app/` … 認証・認可・検証・DBアクセス（Go、pgx）
- `db/migrations/` … 連番SQL（001: Phase 1, 002: Phase 2, 003: Phase 3）
- `cmd/seed/` … 共通fixture投入（`docs/spec/seed-data.json`）
- `app/` の `*.tsx` … 画面（クライアントコンポーネント）

## コマンド

| コマンド | 内容 |
|---|---|
| `make up` | PostgreSQL 16 起動 → 移行 → `next build` → `next start`（`127.0.0.1:8103`） |
| `make down` | 停止 |
| `make reset PHASE=n` | DB初期化 + Phase n の共通fixture投入 |
| `make test PHASE=n` | 自作の参考テスト（Go静的検査 + Playwright）を Phase n まで実行 |
| `make migrate-check` | Phase 2 のDBへ Phase 3 スキーマを適用して保持確認（fixtureリセットなし） |

必要: Docker、Node.js 22、Go 1.27.4（`GOTOOLCHAIN=go1.27.4` を Makefile が設定）。ポート: アプリ 8103 / DB 54103、Composeプロジェクト `exp-nextjs-go`、DB名 `nextjs_go`。
