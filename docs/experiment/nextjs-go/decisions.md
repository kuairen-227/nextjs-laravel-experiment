# 技術選定（Next.js + Go 構成）

## 構成概要
- ブラウザ → **Next.js (8301)** → `/api/*` を rewrites で **Go バックエンド (8302, 127.0.0.1のみ)** へ転送 → **PostgreSQL 16 (15301)**。
- ブラウザからは Next.js の同一オリジンだけを見る（CORS不要、Cookieは同一オリジン）。バックエンドは 127.0.0.1 にのみバインドし、直接到達させない。
- 画面は Next.js App Router のクライアントコンポーネントが `/api` を叩いて描画する。URL・APIは本構成の標準に従い、共通仕様で固定しない。

## 採用バージョンと理由
| 領域 | 採用 | 候補 | 理由 |
|---|---|---|---|
| Next.js | 16.5.0 (App Router, TypeScript) / React 19.3.1 | Pages Router | 現行最新安定版。16系では middleware が `proxy.ts` に改名されており、それに従った。 |
| Go | 1.24.7（環境同梱） | — | `go.mod` は `go 1.24.0`。`GOTOOLCHAIN=local` で自動ダウンロードを禁止（`go get` が新しい toolchain を要求するため固定）。 |
| HTTPルーティング | 標準 `net/http` ServeMux（Go 1.22+ のメソッド・パスパターン） | chi, gin, echo | `GET /api/projects/{pid}` 形式で足りる。外部依存を増やさず、小さく保てる。 |
| DBドライバ | `jackc/pgx/v5` (v5.7.6) + `pgxpool` | database/sql+lib/pq, GORM, sqlc | 素のSQLで業務ルール（更新日時の条件付き更新、境界チェック）を明示できる。ORMは使わない。 |
| マイグレーション | 自前（`embed` したSQLを番号順に適用、`schema_migrations` で管理） | golang-migrate, goose | 依存追加を避けた最小実装。Phaseごとに SQL ファイルを追加する運用にした。 |
| パスワード | `golang.org/x/crypto/bcrypt` (v0.38.0) | argon2id | 標準的で十分。一方向ハッシュ。 |
| 認証/セッション | サーバーサイドセッション（ランダム32byteトークンのSHA-256のみDB保存）、HttpOnly + SameSite=Lax Cookie | JWT, NextAuth/Auth.js | ログアウトで即時失効できる。Go側で完結。Auth.js は分離構成では二重管理になるため不採用。 |
| CSRF | 状態変更APIに独自ヘッダー `X-Requested-With: issue-tracker` を要求 + SameSite=Lax | トークン方式 | 独自ヘッダーはCORSプリフライト無しに他オリジンから付けられず、Go側はCORSを許可しない。 |
| XSS | Reactの出力エスケープ、説明・コメントは `<pre>` + テキストノードのみ（`dangerouslySetInnerHTML` 不使用）、`X-Content-Type-Options`/`X-Frame-Options` | CSP | CSPはNext.jsのインラインスクリプトにnonceが必要で本実験の範囲を超えるため見送り。 |
| データ取得 | 自作の小さな `useApi` フック（fetch） | SWR, TanStack Query | 画面数が少なく、キャッシュ共有が不要。依存を増やさない。 |
| スタイル | プレーンCSS（`globals.css`） | Tailwind | レスポンシブ対応は比較対象外。依存を減らす。 |
| E2E | Playwright ライブラリ（グローバル導入済み 1.63）+ `node:test` | @playwright/test | 環境のChromiumは導入済みPlaywrightに対応。`@playwright/test` を入れると版違いでブラウザが見つからないため、ライブラリ直接利用にした。 |
| サーバーテスト | Go標準 `testing` + `httptest`、専用DB `ng_test` | testcontainers | docker-composeのPostgreSQLをそのまま使う。 |
| DB配置 | docker-compose（project名 `ng`、`postgres:16`、ホスト15301）。Go/Next はホストプロセスとして起動 | 全コンテナ化 | イメージ取得の制約（下記）と起動の単純さのため。 |

## 設計判断
- **ID**: 文字列ID。共通seedの論理ID（`project-main`, `issue-001` 等）をそのまま主キーにし、画面の `data-id` にも出す。新規作成分は `prj_<hex>` などのランダムID。
- **非参加者・不存在は同一の404**: プロジェクトの参加確認を先に行い、Issueは `project_id` と組で検索するため、他プロジェクトのIssue IDを指定しても404。画面側も同じ `not-found` 表示。
- **オーナー判定**: `project_memberships` に役割 `Owner` を持たせ、部分一意インデックスで「1プロジェクト1オーナー」をDBで保証。`projects.owner_id` も保持。
- **Issue更新日時**: `UPDATE ... SET updated_at = CASE WHEN (title,description,status) IS DISTINCT FROM (...) THEN now() ELSE updated_at END` で、実際に値が変わったときだけ更新。
- **削除**: すべて外部キーの `ON DELETE CASCADE` で孤立データを残さない（プロジェクト削除→Issue等）。
- **ログアウト後の戻る**: `Cache-Control: no-store`（bfcache抑止）、`AuthGate` が `/api/auth/me` の確認前は保護コンテンツを描画しない、`pageshow(persisted)` で再確認。さらに `proxy.ts` がセッションCookieなしの保護ページアクセスをログインへリダイレクト（`next` パラメータ付き、同一オリジンの絶対パスのみ許可）。
- **フォーム**: `noValidate`、`maxlength` なし（ブラウザ標準の検証で止まらず、サーバー検証メッセージを `form-error` に出すため）。
- **日時**: DBは `timestamptz`（UTC）、APIはRFC3339(UTC)、画面でJSTに整形して `YYYY-MM-DD HH:mm`。
- **seedの更新日時**: Issue配列の順に1分ずつ新しくする（番号が大きいほど新しい）。

## UI契約の解釈（`data-testid`）
- `project-create` / `issue-create`: フォームを開くボタン。`project-save` / `issue-save` が送信。
- `project-edit`: 編集画面へのリンク（プロジェクト詳細にある）。`project-delete` はプロジェクト詳細と編集画面の両方に置き（同一画面に重複なし）、削除確認はインライン表示（`-confirm` / `-cancel`）。
- `issue-edit`: Issue詳細で編集フォームを開く。`issue-delete` も詳細画面。
- `issue-status`: `<select>` (`Open` / `Closed`)。
- 一覧要素 `*-item` に `data-id` を付与。

## 環境上の事実
- Docker Hub は `429 Too Many Requests`（レート制限）で `postgres:16` を取得できなかった。`mirror.gcr.io/library/postgres:16`（同一イメージ）を取得して `docker tag ... postgres:16` した。`docker-compose.yml` は `postgres:16` を参照する。評価環境が Docker Hub に到達できれば追加作業不要。
- Go の `go get` は最新の依存に合わせて go.mod を 1.26 に引き上げ、toolchain の自動取得を試みた。`GOTOOLCHAIN=local` と依存バージョンの固定（x/crypto v0.38.0, pgx v5.7.6）で回避した。

## Phase 2 の判断
- **担当者の整合**: `assignee_id` は現参加者のみ受け付ける（バックエンドで `project_memberships` を確認）。画面の選択肢も現メンバーのみ。
- **メンバー削除**: 1トランザクションで「メンバーシップ削除 + 担当中Issueを未割当 + updated_at 更新」。担当者が変わる操作なので共通仕様 10.3 の「担当者が変更されたとき更新日時を更新」に従った（仕様に明記なし。解釈として記録）。
- **「元メンバー」判定**: 作成者・コメント投稿者の現メンバーシップを LEFT JOIN で判定し、`former: true` を返して画面が「（元メンバー）」と表示。
- **検索**: 空白区切り（全角空白含む `strings.Fields`）の各語を `title ILIKE OR description ILIKE`（`%` `_` `\` をエスケープ）の AND。コメントは対象外。
- **ページ**: 範囲外ページは最終ページへ丸める。状態はURLクエリ（`?q=&page=`）に持たせ、戻る操作でも維持。
- **メンバー一覧の閲覧**: 参加者全員が閲覧可（担当者選択に必要）。追加・削除はオーナーのみ（一般メンバーは403、非参加者は404）。メールアドレスは参加者間で表示される。
- **メンバー削除の確認**: 仕様で確認操作が要求されるのはプロジェクト・Issue削除のみのため、`member-remove` は確認なしで即時実行。
- **コメントの並び**: 投稿の古い順（`created_at, id`）。

## Phase 3 の判断
- **ラベルの同一プロジェクト保証**: `issue_labels(issue_id,label_id,project_id)` を `issues(id,project_id)` / `labels(id,project_id)` への複合外部キーにし、アプリ層のチェックに加えてDBでも越境付与を禁止（テストで直接INSERTの拒否を確認）。ラベル・Issue削除は `ON DELETE CASCADE`。
- **ラベルの権限**: 仕様に役割指定がないため、参加者（オーナー・一般メンバー）全員がラベルの作成・削除・付与を行える。ラベル削除に確認操作は設けない（仕様で確認が要求されるのはプロジェクト・Issue削除のみ）。
- **ラベル色**: 共通固定パレットの値が仕様にないため、暫定8色（`#d73a4a #e99695 #fbca04 #0e8a16 #1d76db #5319e7 #6a737d #c5def5`）を `<select data-testid="label-color">` で選択。`questions.md` Q1。差し替えは `labels.go` の `LabelPalette` と `labels/page.tsx` の `PALETTE`。
- **状態履歴**: `FOR UPDATE` で旧状態を読み、Issue更新と履歴INSERTを同一トランザクションにして整合を保つ。同一状態・他項目のみの更新・Issue作成時は履歴を作らない。固定データへの遡及生成なし。
- **通知**: コメントINSERTと同一トランザクションで「担当者あり かつ 投稿者≠担当者」のときだけ1件作成。受信者は作成時点の担当者で固定（担当変更後も不変）。`GET /api/notifications` は常に認証ユーザー本人宛てのみ。他人の通知の既読化は404。
- **メンバー脱退後の通知**: 本人の通知履歴は残すが、現在その対象プロジェクトの参加者でない場合は `accessible:false` とし、プロジェクト名・Issue名・コメント内容・IDをAPIが一切返さず、画面も「アクセスできなくなった…」とだけ表示（情報漏えい防止）。
- **通知UI**: `notification-item` に `data-read` と既読/未読バッジ。`notification-read` は未読の項目にだけ表示される「既読にする」ボタン。Issueへ移動するボタン（`notification-open`）を押すと既読にして遷移。未読バッジ・一括既読は対象外のため作らない。
- **複合検索**: `status` / `assignee` / `unassigned=1` / `label`（複数指定可）/ `q` を AND。画面は「担当者なし」チェックで担当者セレクトを無効化（ANDだと常に0件になるため）。`issue-search-submit` と `filter-apply` は同じフォームを送信（どちらでも全条件が適用される）。`filter-clear` は全条件（キーワード含む）を解除。

## ラベル色パレット（確定）
親経由でユーザーが確定: `#d73a4a`(赤) `#e99695`(桃) `#fbca04`(黄) `#0e8a16`(緑) `#1d76db`(青) `#5319e7`(紫) `#6a737d`(灰) `#c5def5`(水色)。select の value は16進、表示名は日本語。暫定実装との差は表示名「ピンク」→「桃」のみ。
