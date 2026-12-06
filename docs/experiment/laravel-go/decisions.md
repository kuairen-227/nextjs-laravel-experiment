# 技術選定（Laravel Go）

## フレームワーク
- **採用: Goravel v1.18.1**（`github.com/goravel/framework`、HTTPドライバーは `goravel/gin` v1.18.1、DBドライバーは `goravel/postgres` v1.18.0）。
- 理由: 「Go製フルスタックWebフレームワーク」で、Laravel同様にルーティング・ミドルウェア・セッション・ハッシュ・バリデーション・マイグレーション・Artisanコマンド・テスト支援を一式備える。さらに **公式のInertiaアダプター `github.com/goravel/inertia` v1.18.0**（Inertia v3プロトコル、React/Vueスキャフォールド `inertia:install --stack=react`、Vite連携）が存在し、「Inertia + React」条件を満たせる。
- 候補（不採用）: Buffalo（メンテ縮小・Inertia公式対応なし）、GoFiber/Echo/Gin + `romsar/gonertia`（汎用ルーターでありフルスタックではない。認証・マイグレーション・セッション等を寄せ集める必要）、Beego（Inertia対応なし）。Inertiaアダプターが公式に存在するためエスカレーション不要と判断。

## 主要バージョン
Go 1.26.1（goravel/inertia が要求。go.modのtoolchain自動取得）、Inertia v3（`@inertiajs/react` 3.11.0）、React 19、Vite 6、PostgreSQL 16（`postgres:16`）。

## 設計判断
- DBアクセス: GoravelのDBファサード（sqlx）+ 手書きSQL。`app/store` で `?` を `$n` に変換（ファサードのInsertは `?` を変換しないため）。ORMのモデル規約を避け、文字列主キー・部分ユニークインデックス・FK CASCADEをSQLで明示。
- ID: 文字列PK。seed行は seed-data.json の論理ID（`project-main`、`issue-001` 等）をそのまま使い、新規行はUUID v4。`data-id` にはこのIDを出す。
- 認証: セッション（ファイルドライバー）に `user_id` を保存。ログイン時 `Regenerate()` + `session.WriteCookie` で固定化攻撃対策。パスワードは `facades.Hash()`（bcrypt）。
- CSRF: Goravel標準 `VerifyCsrfToken`（`X-CSRF-TOKEN`）。トークンは共有propで配り、Inertiaの `router.on('before')` でヘッダー付与。
- 検証: 文字数はUnicodeコードポイント（rune）で、前後空白除去後に判定する自前ヘルパー（`app/support`）。
- 404: 存在しない対象と権限のない対象は同一の `Errors/NotFound`（HTTP 404、レイアウトも共通）。
- ログアウト後のBack: 認証済みページは `EncryptHistory`、ログアウトのリダイレクト先で `ClearHistory`、保護ページは `Cache-Control: no-store`。
- 削除確認: ページ内インラインの確認（確定/取消ボタン）。
- 追加の開発用DB `lg_test`（同一コンテナ）でGoテストを実行し、開発・E2Eデータと分離。
- Dockerイメージ: Docker Hub が 429 のため `mirror.gcr.io/library/postgres:16` を pull して `postgres:16` にタグ付け（同一イメージ）。

## UI契約の解釈（要確認候補）
- `project-create` / `issue-create` は「作成フォームを開くリンク」、`project-save` / `issue-save` が送信ボタン。
- `form-error` は1ページに最大1要素（複数メッセージはその中のリスト）。
- `empty-state` は空のプロジェクト一覧／Issue一覧に表示。`not-found` は404ページ。
- 詳細ページの状態表示は `issue-detail-status`（`issue-status` は編集フォームの選択肢のみ）。

## Phase 3 の設計判断
- ラベル: `labels`（`UNIQUE (project_id, lower(name))`）と `issue_labels`（複合PK、FK CASCADE）。付与時にラベルとIssueが同一プロジェクトであることをサービス層で検証。色は固定パレットのキー（gray/red/orange/yellow/green/teal/blue/purple）を保存。
- 状態履歴: `issue_status_histories`（`seq bigserial` を同時刻の並び順の副キーに使用）。Issue更新と同一トランザクションで、状態が実際に変わった場合のみ挿入。既存データへの遡及生成なし。
- 通知: `notifications`（recipient/issue/comment、`read_at`）。コメント挿入と同一トランザクションで `INSERT ... SELECT`。担当者なし・投稿者=担当者は対象外。受信者は作成時点の担当者で固定。通知の取得・既読化は `recipient_id = 現在のユーザー` で絞り、他人のものは404。
- 複合検索: `IssueFilter`（キーワード/状態/担当者/担当者なし/ラベル）をAND結合。「担当者なし」は担当者指定より優先。ページ移動は適用済み条件のみ引き継ぐ。

## ラベル色パレット（親からの確定事項に従い更新）
`<select data-testid="label-color">`、option の value は16進コード、表示名は日本語。順序と値: `#d73a4a`(赤) `#e99695`(桃) `#fbca04`(黄) `#0e8a16`(緑) `#1d76db`(青) `#5319e7`(紫) `#6a737d`(灰) `#c5def5`(水色)。「色なし」の選択肢は設けず、初期値は先頭（赤）。サーバーはパレット外の値を拒否する（空は許容）。以前の独自8色（英語キー）は廃止。
