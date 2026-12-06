# Issue Tracker — Laravel Rust 構成

Rust 製フルスタックフレームワーク **Loco** + **axum-inertia** + **Inertia/React** による Issue Tracker。
共通仕様は `docs/spec/`、技術選定は `docs/experiment/laravel-rust/decisions.md` を参照。

| 項目 | 値 |
|---|---|
| アプリ | http://localhost:8201 |
| PostgreSQL 16（ホスト側） | `localhost:15201`（Compose プロジェクト `lr`、DB `lr_development` / `lr_test`、ユーザー/パスワード `lr`） |

## 評価入口

```sh
make -C apps/laravel-rust up                # DB 起動 → フロントエンドとサーバーをビルド → アプリ起動
make -C apps/laravel-rust down              # アプリ停止 + DB コンテナ停止（Volume は保持）
make -C apps/laravel-rust reset PHASE=1|2|3 # スキーマ適用 + 該当 Phase の共通 fixture を投入
make -C apps/laravel-rust test PHASE=1|2|3  # 当該 Phase までの cargo test + Playwright(Chromium)
```

前提: Docker、Rust、Node 22 / npm、Playwright（グローバル、`NODE_PATH` は Makefile が設定）。
共通 fixture のユーザーのパスワードはすべて `DemoPass123!`。

## 構成

- `src/` — Loco アプリ。`src/web/` が画面系ルート（axum + `axum-inertia`）
- `migration/` — SeaORM マイグレーション（Phase ごとに分割）
- `frontend/` — Vite + React + `@inertiajs/react`（`dist/` は `make build` で生成）
- `fixtures/seed-data.json` — `docs/spec/seed-data.json` の複製
- `tests/` — サーバー側テスト（`cargo test`）、`e2e/` — Playwright テスト
