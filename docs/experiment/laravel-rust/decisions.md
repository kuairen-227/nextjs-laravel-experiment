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

### Phase 2 の設計判断
- **メンバー管理画面** `/projects/{id}/members`: 参加者全員が一覧を閲覧可能（読み取り専用）、追加・削除の UI はオーナーのみ。一般メンバーが API を直接叩いた場合は 403（`Forbidden`）で何も変更しない。メール照合は小文字化、未登録・重複・形式不正はフォームエラー。オーナー行には削除ボタンを出さず、サーバー側でも拒否。
- メンバー削除は 1 トランザクションで「担当 Issue の `assignee_id` を NULL にして `updated_at` を更新（担当者の変更として扱う）→ membership 削除」。Issue・コメントの作成者 FK は `users` なので作成物は残り、現参加者でなければ画面に「元メンバー」と表示。
- **担当者**: `issues.assignee_id`（users への FK）。作成・更新時に「当該プロジェクトの現参加者（オーナー含む）」であることをサーバーで検証。担当者の変更は Issue 更新（`updated_at` 更新）に含める。変更がない保存では `updated_at` を動かさない。
- **コメント**: 同一 Issue URL への POST で作成（フォーム再描画時も URL が変わらないようにするため）。昇順（投稿日時、`seq`）で表示。コメントは `issues.updated_at` を更新しない。コメント作成は Issue が属するプロジェクトの参加者のみ（それ以外は 404）。
- **検索**: `ILIKE`、空白区切り語を AND（各語はタイトルまたは説明に含まれる）、`\ % _` をエスケープしてリテラル扱い、バインドパラメータのみ使用（SQL 組み立てへの入力混入なし）。1 ページ 20 件、`page` は 1〜最終ページに丸める（不正値は 1）。URL は `?q=…&page=n`。
- **ページネーション UI**: `issue-page-previous`/`issue-page-next` は常に表示し、移動不可のとき `disabled`。
- Inertia の GET（検索・ページ移動）は `preserveState: true` で入力中の値を保持する。
- 空の `member-list`/`comment-list`/`issue-list` 等のコンテナが非表示と判定されないよう、空のときはプレースホルダー行（コメント）または `empty-state`（Issue/プロジェクト一覧）を出す。

### Phase 3 の設計判断（計画的拡張）
追加はマイグレーション `m20261206_000003_phase3`（追加のみ。既存テーブルは `issues` に複合ユニーク制約を 1 つ足しただけ）と、新規モジュール `labels.rs` / `notifications.rs`、`issues.rs`・`comments.rs`・`projects.rs` の拡張で行った。既存の URL・画面・テストは変更していない。
- **ラベル**: `labels(project_id, name, color)` に `UNIQUE (project_id, lower(name))`。**固定パレット**（共通仕様に具体値がなかったため、親セッション経由で実験責任者が確定した 8 色を使用。3 構成共通）: `<select data-testid="label-color">`、選択肢の value は 16 進コード、表示名は日本語、この順 — `#d73a4a`（赤）`#e99695`（桃）`#fbca04`（黄）`#0e8a16`（緑）`#1d76db`（青）`#5319e7`（紫）`#6a737d`（灰）`#c5def5`（水色）。ラベルには 16 進コードをそのまま保存し、パレット外の値はサーバーで拒否する。UI の選択肢にはこの 8 色のみで空欄は設けず、既定は先頭（赤）。API 上は色なし（空）も受け付ける（データモデルの「任意の表示色」）。ラベルの作成・削除は参加者なら誰でも可（オーナー限定の記述が仕様にないため）。名称変更は対象外。
- **「同一プロジェクト」制約を DB で保証**: `issue_labels(issue_id, label_id, project_id)` が `(issue_id, project_id) → issues(id, project_id)` と `(label_id, project_id) → labels(id, project_id)` の複合 FK を持つ。アプリ側の検証（不正 ID は「このプロジェクトのラベルを選択してください」）に加え、直接 SQL でも他プロジェクトのラベルは付与できない。ラベル削除・Issue 削除・プロジェクト削除はいずれも CASCADE。
- **付与・解除 UI**: Issue の作成・編集フォーム内の `issue-labels`（チェックボックス群、アクセシブル名＝ラベル名）。詳細表示では同じ `issue-labels` が付与済みラベルのチップ（なしは「ラベルなし」）。ラベルの付け外しは `updated_at` を更新しない（共通仕様 10.3 は title/description/status/assignee のみ）。差分のみ INSERT/DELETE。
- **状態履歴**: `issue_status_history(from_status, to_status, changed_by, changed_at)`（`from <> to` の CHECK）。Issue 更新の **同一トランザクション内**で行ロック（`SELECT … FOR UPDATE`）して旧状態を読み、変化があったときだけ履歴を挿入（同じ状態への保存では挿入されず、作成時も記録しない。過去分の遡及生成なし）。詳細画面 `status-history` に新しい順（`changed_at DESC, seq DESC`）。変更者が現参加者でなければ「元メンバー」。
- **通知**: `notifications(recipient_id, project_id, issue_id, comment_id, actor_id, read_at)`。コメント作成と**同一トランザクション**で、担当者が存在し、かつ投稿者本人でない場合のみ 1 件挿入。受信者は作成時点の担当者で固定（後から担当者を変えても過去通知は変わらない）。Issue/コメント/プロジェクト削除で CASCADE 削除。一覧・既読・オープンはすべて `recipient_id = ログインユーザー` 条件で、他人の通知 ID は存在しないものと同じ 404。通知を開く操作は POST（CSRF 保護下）で既読にして Issue へ 303。一覧の「既読にする」ボタン（`notification-read`、既読なら無効化）も提供。未読バッジ・一括既読は対象外のため実装しない。
- **メンバー削除後の通知**: 行は本人分として保持するが、一覧ではプロジェクト名・Issue 名・投稿者名を一切返さず（サーバー側で NULL 化）、「詳細は表示できません」の定型文のみ。開くと既読にして通知一覧へ戻る（Issue へは遷移しない）。
- **複合検索**: 同じ一覧 URL のクエリ（`q`, `status`, `assignee`, `unassigned`, `label`, `page`）で、条件を AND 結合（`QueryBuilder` によるバインドパラメータのみ）。`unassigned=1` は担当者条件より優先（UI でも担当者セレクトを無効化）。ラベル条件は `issue_labels.project_id = issues.project_id` を必須にして他プロジェクトのラベル ID では何も一致しない。不正な状態値は無視。ページ移動でも条件を保持。`filter-clear` はキーワードも含め全条件を消す。

### fixture
- `fixtures/seed-data.json` は `docs/spec/seed-data.json` の逐語コピー（`include_str!`）。`phase1` / `phase2` キーを使い、Phase 3 は Phase 2 の fixture（過去履歴は遡及生成しない）。
- fixture に日時は無いため決定的に付与: Issue の `created_at = updated_at = 2026-01-02 00:00Z + (プロジェクト内の位置)分`（最後の Issue が最新）。
- `make reset PHASE=n` = マイグレーション適用 + Loco タスク `reset_fixture phase:n`（全テーブル TRUNCATE → 投入。パスワードは Argon2 ハッシュ化して保存）。

### 環境上の対応
- Docker Hub からの `docker pull postgres:16` が 429（レート制限）になる環境だったため、`scripts/ensure-docker.sh` で `mirror.gcr.io/library/postgres:16`（Docker 公式イメージのミラー）から取得し `postgres:16` にタグ付けするフォールバックを用意した。Compose は常に `postgres:16` を参照する。
- dockerd 未起動なら `ensure-docker.sh` が起動する（この実験環境向けの補助）。

### 未確定・仕様の解釈
- **ラベルの「共通固定パレット」**: 共通仕様に具体値がなかったが、Phase 3 実装中に親から確定事項（上記 8 色）の連絡があり、それに従った。
- UI 契約の `data-id`（論理ID）は上記のとおり fixture の ID をそのまま使う解釈とした。
