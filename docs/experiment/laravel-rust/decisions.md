# 技術選定記録（Laravel Rust 構成）

「Laravel」は PHP 製 Laravel ではなく、「Rust 製フルスタック Web フレームワーク + Inertia + React」構成の呼称。

## 採用スタック

| 層 | 採用 | バージョン | 備考 |
|---|---|---|---|
| フルスタックフレームワーク | **Loco** (`loco-rs`) | 1.4.0 | Rust 製・Rails 風。axum 0.8 ベース。設定(YAML)、DB 接続、マイグレーション、CLI/タスク、サーバー起動を提供 |
| HTTP | axum | 0.8 | Loco の土台 |
| Inertia サーバー側 | **`axum-inertia`** | 0.10.0 | Inertia プロトコル実装（`Inertia` extractor、`vite::Production` で manifest/アセットバージョン管理）。axum 0.8 対応 |
| Inertia クライアント | `@inertiajs/react` | 2.3.29 | `axum-inertia` が対象とする v2 系プロトコルに合わせて固定（npm の最新は 3.x だが beta 系/プロトコル差異のリスクを避け 2.x の最終安定版を採用） |
| UI | React 19.3.1 + TypeScript 5.9.3 + Vite 7.3.8 | | 手書き CSS のみ |
| DB | PostgreSQL 16（Docker `postgres:16`） | | Compose プロジェクト名 `lr`、ホスト側ポート 15201、DB `lr_development` / `lr_test`、ユーザー `lr`、Volume `lr_pgdata` |
| DB アクセス | `sqlx` 0.9（SQL 直書き）+ `sea-orm-migration` 2.0（マイグレーション） | | Loco が接続プールを SeaORM 経由で所有。`get_postgres_connection_pool()` で sqlx の `PgPool` を取り出して使用 |
| パスワード | `argon2`（Argon2id 既定パラメータ） | 0.5 | |
| E2E | Playwright（導入済み）の `playwright/test` ランナー + Chromium | 1.63 | `@playwright/test` は未導入だが、グローバルの `playwright` パッケージが `playwright/test` を同梱 |
| サーバー側テスト | `cargo test`（Loco `testing-core` の `request::<App>` + axum-test） | | |

## 候補と選定理由

Rust のフルスタック（サーバー + ルーティング + DB + マイグレーション + CLI まで含む）Web フレームワークとして次を比較した。

| 候補 | Inertia アダプター | 評価 |
|---|---|---|
| **Loco 1.4（採用）** | axum ベースのため `axum-inertia` 0.10 が使える | 設定・DB 接続・マイグレーション・タスク・テスト補助が揃い、「フルスタック」に最も近い。Laravel/Rails 的な構造。 |
| axum + 自前構成 | `axum-inertia` | 軽量だが「フルスタックフレームワーク」とは言いにくい。設定・マイグレーション・CLI を自作することになる |
| Rocket / Actix-web / Poem | crates.io に実用的な Inertia アダプターを確認できず（`rocket-inertia` は存在せず、`inertia` クレートは別物） | 自前でプロトコル実装が必要 |
| Leptos / Dioxus / Yew | 不適 | React ではなく Rust で UI を書くため、構成の前提（Inertia + React）に合わない |

Inertia + React 対応: **`axum-inertia`（crates.io、axum 0.8 対応）が使える**ことを `index.crates.io` で確認し、ソースを読んで採用した。代替の独断選択は発生していない（親への質問なし）。

## 設計判断

### 構造: Loco は土台、画面系ルートは axum Router を `Initializer::after_routes` で接続
`axum-inertia` の `Inertia` extractor は `InertiaConfig: FromRef<State>` を要求する。Loco の `AppContext` に対して外部クレートの型同士の `FromRef` は孤児ルールで実装できないため、`AppState { pool, inertia }`（自前型）を用意し、画面系ルート全体を `Router<AppState>` として組み立てて `WebInitializer::after_routes` で Loco のルーターへ `merge` している。Loco の既定ルート（`/_ping`、`/_health`）はそのまま残る。Loco の `fallback` ミドルウェアは無効化（アプリ側でも 404 の Inertia ページを返すため）。

### 画面・ルーティング
- Inertia ページ: `Auth/Login|Register`、`Projects/Index|Form|Show`、`Issues/Form|Show`、`NotFound`、`Forbidden`（Phase 2/3 で追加）。
- フォーム画面と POST の URL を同一（`/projects/new`、`/projects/{id}/edit` 等）にして、検証エラー時は **同じページコンポーネントを 200 で再描画**（`errors` を props に入れる）。リダイレクト + フラッシュを使わないためセッションにフラッシュ領域が不要で、エラー時に URL が変わらない。成功時は常に **303 リダイレクト**（PUT/DELETE 後も Inertia 仕様どおり）。
- 存在しない対象と権限のない（非参加）対象は同一の `NotFound`（404）。一般メンバーが権限不足の操作（Phase 2: プロジェクト編集・削除・メンバー管理）をした場合のみ `Forbidden`（403、存在は既に開示済みのため）。
- 未ログイン: `/login?next=<元のパス>` へ 303。`next` は `/` 始まりの相対パスのみ許可（オープンリダイレクト対策）。

### 認証・セッション・CSRF
- Cookie セッション: ランダム 256bit トークンの SHA-256 を `sessions` テーブルに保存（DB 漏えい時にトークンが使えない）。Cookie は `HttpOnly; SameSite=Lax; Max-Age=7日`。ログアウトは DB 行を削除し Cookie をクリア。
- CSRF: ダブルサブミット方式。`XSRF-TOKEN` Cookie（JS 可読）をリクエストヘッダー `X-XSRF-TOKEN` に載せることを全ての状態変更リクエスト（POST/PUT/PATCH/DELETE）で必須化（Inertia が使う axios が自動付与）。不一致は HTTP 419。
- ログアウトは `fetch` で POST 後に `window.location.assign('/login')`（完全なページ遷移）。SPA の History state に保護データが残るのを避け、戻る操作では必ずサーバーへ再取得させる。全ての Inertia/HTML 応答に `Cache-Control: no-store`。
- セキュリティヘッダー: CSP（`script-src 'self'`）、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: same-origin`。XSS は React のエスケープ + `data-page` 属性は maud が属性エスケープ。
- ログイン失敗は存在有無によらず同一メッセージ。未登録メールでもダミーハッシュ検証を行い時間差を抑える。

### データ設計
- **主キーは TEXT**。共通 fixture の論理 ID（`project-main`、`issue-001` …）を `data-id` にそのまま出せるように fixture 行はその ID で投入し、アプリが作る行は UUID v4 文字列を使う（UI 契約の「論理ID を data-id で取得」の解釈。仕様側の確認事項として最終報告に記載）。
- メールアドレスは小文字化・trim して保存し、`lower(email)` に UNIQUE インデックス。
- オーナーは `project_memberships`（role = owner/member）に行を持つ。「プロジェクト 1 件に owner 1 人」を **部分ユニークインデックス**（`WHERE role = 'owner'`）で DB が保証。`projects.owner_id` も保持（表示・参照用）。
- 子データはすべて `ON DELETE CASCADE`（Phase 1: issues、memberships）で孤児データを残さない。メンバー脱退で投稿は消さないため、`issues.created_by` 等は `users` への FK のみ（Membership への FK にしない）。
- Issue 一覧の並び: `updated_at DESC, seq DESC`（`seq` は BIGSERIAL の副次キー）。インデックス `(project_id, updated_at DESC, seq DESC)`。
- 日時は `timestamptz`（UTC 保存）。JST 文字列 `YYYY-MM-DD HH:mm` はサーバー側（chrono）で整形して props に載せる。
- 文字数は trim 後の Unicode 文字数（`chars().count()`）。

### fixture
- `fixtures/seed-data.json` は `docs/spec/seed-data.json` の逐語コピー（`include_str!`）。`phase1` / `phase2` キーを使い、Phase 3 は Phase 2 の fixture（過去履歴は遡及生成しない）。
- fixture に日時は無いため決定的に付与: Issue の `created_at = updated_at = 2026-01-02 00:00Z + (プロジェクト内の位置)分`（最後の Issue が最新）。
- `make reset PHASE=n` = マイグレーション適用 + Loco タスク `reset_fixture phase:n`（全テーブル TRUNCATE → 投入。パスワードは Argon2 ハッシュ化して保存）。

### 環境上の対応
- Docker Hub からの `docker pull postgres:16` が 429（レート制限）になる環境だったため、`scripts/ensure-docker.sh` で `mirror.gcr.io/library/postgres:16`（Docker 公式イメージのミラー）から取得し `postgres:16` にタグ付けするフォールバックを用意した。Compose は常に `postgres:16` を参照する。
- dockerd 未起動なら `ensure-docker.sh` が起動する（この実験環境向けの補助）。

### 未確定・仕様の解釈
- **ラベルの「共通固定パレット」** の具体値は共通仕様に記載が無い。実装側で 8 色を固定（Phase 3 で `decisions.md` に追記し、最終報告で親へ共有する）。
- UI 契約の `data-id`（論理ID）は上記のとおり fixture の ID をそのまま使う解釈とした。
