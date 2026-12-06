# decisions.md（Next.js Go）

## 事前確認の記録（親セッション実施・計測対象外）

- 事前確認は成功。Next.js 16.5.0（npm `latest`）で `next.config` の `experimental: { goRoutes: true }` を有効にし、`app/api/hello/route.go`（`package route`、`func GET(w http.ResponseWriter, r *http.Request)`）を置いて `next build` 約17秒（Go 1.27.4でも成功）、`next start` で route.go が JSON を返し、Reactページも表示された。2026-12-06T11:52:31Z〜11:53:18Z（Go 1.24.7）、12:46:47Z〜12:47:15Z（Go 1.27.4、`GOTOOLCHAIN=go1.27.4`）。依存解決: react 19.3.1、typescript 7.0.2。
- 制約: `next start --experimental-new-server` は16.5.0にSwitchyardバイナリが無く起動できない。通常の `next start` でroute.goは動作する。ブログ記載の通り、Goは1.24以上が必要。
- PostgreSQL 16はアプリからの接続確認が未実施（事前確認ではNext.jsのGo routeのみ確認）。DB接続はあなたが実装時に検証する。
- 事前確認（親が実施、計測対象外・実装時間に含めない）: 使い捨て環境で実施。生成物は実装へ持ち込んでいない。PostgreSQL 16: `mirror.gcr.io/library/postgres:16`、PostgreSQL 16.16、digest `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`（docker.ioは429のためmirror.gcr.io経由。条件差として記録済み）。
- OS: Ubuntu 24.04、Linux 6.18、4 CPU、16GB。Node.js 22.23.5 / npm 10.9.9、Docker 29.9.3、Playwright 1.63.0、Chromium: Google Chrome for Testing 158.0.8127.88。
- Next.jsのGoルートは公式発表時点でexperimental。Goは他の2構成と揃えて1.27.4（`GOTOOLCHAIN=go1.27.4`）を使う。

## 使用バージョン

| 項目 | 版 |
|---|---|
| Next.js | 16.5.0（固定、`package.json` / `package-lock.json`） |
| React / React DOM | 19.3.1 |
| TypeScript | 5.9.3（create-next-appの既定。`^5`） |
| Node.js / npm | 22.23.5 / 10.9.9 |
| Go | 1.27.4（`GOTOOLCHAIN=go1.27.4`、`go.mod` は `go 1.26.0` ※x/crypto要求） |
| pgx | github.com/jackc/pgx/v5 v5.13.0（`go.sum`） |
| bcrypt | golang.org/x/crypto v0.60.0 |
| PostgreSQL | 16.16（`mirror.gcr.io/library/postgres:16` digest `sha256:ce811508…dc37a`） |

## 生成手順

1. `npx create-next-app@16.5.0 nextjs-go-tmp --ts --app --no-tailwind --no-eslint --no-src-dir --import-alias "@/*" --use-npm --no-turbopack --yes` を `apps/` で実行し、中身を `apps/nextjs-go/` へ移動（約13秒）。
2. 生成された `next.config.ts` の `cacheComponents` / `partialPrefetching` は削除し、`experimental.goRoutes: true` を有効化。`next/font/google`（ビルド時にネットワーク取得が必要）とサンプルページは削除。
3. `go mod init issuetracker` 相当の `go.mod` を `apps/nextjs-go/` 直下に作成（ドキュメントの「Goモジュールは1つ」の条件）。

## 設計判断

### アーキテクチャ: Goルートに業務ロジックを集約、TypeScriptはUIのみ
- 認証・認可・検証・データアクセス・DBトランザクションは**すべてGoの `route.go`**（`app/api/**/route.go`）経由。TypeScriptの `route.ts` や Server Actions は使っていない（0件）。
- React側は `'use client'` のクライアントコンポーネントが `/api/*`（Goルート）を `fetch` する。TypeScriptの範囲は画面描画・フォーム状態・日付のJST整形のみ。
- 理由: Go route は React描画やServer Actionsと同居できず（公式ドキュメント: "Server Actions, and React execution are unsupported for Go routes"）、GoからTS側のデータ層を呼ぶ手段もない。データ層を1か所（Go）に置くのが最も単純で、認可の抜けが起きにくい。
- `route.go` は薄いアダプタ（`app.XXX(w, r)` を呼ぶだけ）。実処理は `internal/app/`（Goモジュール内の共有パッケージ。ドキュメントが許容する `<module>/internal/...` インポート）。本番では全Goルートが1プロセスで動くため、DB接続プールは `sync.Once` で1回だけ生成して全ルートで共有する。
- Goルートを独立サービスに分割していない（`next start` が1つのGo実行ファイルを内部起動する公式の仕組みのみ）。

### 認証・セッション
- メール+パスワード。パスワードは SHA-256 → base64 で前処理した上で bcrypt（コスト10）。bcryptの72バイト制限を超える最大128文字のパスワードも全体を使うため。ログイン失敗はメール登録有無を明かさない共通メッセージ、未登録メールでもダミーハッシュ比較でタイミング差を抑制。
- セッションはDB保存（`sessions`、トークンはSHA-256ハッシュで保存）、Cookie `session`（HttpOnly, SameSite=Lax, Path=/, 14日）。Go側 `http.SetCookie` で設定（Next.jsのプロキシ層経由でブラウザへ届くことを確認）。
- CSRF: 状態変更リクエストは `X-Requested-With: issue-tracker` ヘッダー必須かつJSON。SameSite=Lax と合わせ、クロスサイトフォームからは送れない。XSSはReactのエスケープ出力（`dangerouslySetInnerHTML` 不使用）。
- 保護画面はクライアント側で `/api/auth/me` と各APIの401を見て `/?next=…` へ誘導し、ログイン後に元の画面へ戻す。HTMLに保護データは含まれない（データはGo APIが認可して返す）。ページには `Cache-Control: no-store` を付け、`pageshow`(persisted) で再読込して戻る操作（bfcache）でも保護情報を出さない。

### アクセス制御
- すべてのプロジェクト配下APIは `memberProject()` で「現在ユーザーが参加者か」をSQLで確認。存在しない・非参加は同じ404「見つかりません」。オーナー専用操作は参加者だが非オーナーなら403（UIはオーナー専用入口を出さない）。
- Issueの取得は常に `project_id` も条件に含める（別プロジェクトのIssue IDを指定しても404）。

### DB
- 物理スキーマは `db/migrations/NNN_*.sql`（連番SQL）を `scripts/migrate.sh` が `schema_migrations` 管理で適用。ORMは使わず pgx + 生SQL。親削除は `ON DELETE CASCADE` で孤立データを残さない（プロジェクト削除→Issue/メンバーシップ/…、Issue削除→コメント等）。
- IDは不透明な文字列（fixtureは `project-main`/`issue-001` など仕様の論理IDをそのまま使用）。
- pgxは `QueryExecModeExec`（prepared statementキャッシュ無し）。`make reset` が `DROP SCHEMA` するため、起動中のアプリが古いプリペアドステートメントで壊れないようにするため。
- fixture投入は `cmd/seed`（`docs/spec/seed-data.json` を読むGo CLI。サービスではなくワンショットの開発用コマンド）。パスワードはアプリと同じ関数でハッシュ化。

### ビルド環境の制約（公式機能の制約として記録）
- Next.js（Turbopack）は内部で `GOTOOLCHAIN=local` を使って `go` を実行するため、PATH上のGoが1.24.7だと `go.mod requires go >= 1.26.0` で失敗する。Makefileで `GOTOOLCHAIN=go1.27.4 go env GOROOT` の `bin` をPATH先頭に置いて解決（`TURBOPACK_GO` だけではコンパイルに効かなかった）。
- ドキュメントの通り、Goルートはビルド時にGo依存のダウンロードをせず、`go.sum` も更新しない（事前に `go mod tidy`/`go get` で取得）。CGO無効のため pgx（純Go）と x/crypto/bcrypt（純Go）を選択。
- `next build` 後の `go vet ./...` はブラケット付きディレクトリ（`[projectId]`）でimportパス不正になるため、静的検査は `go vet ./internal/... ./cmd/...` に限定。

## 親からの回答
（なし）

## Phase 2 の判断
- マイグレーション `002_phase2.sql`: `issues.assignee_id`（users参照）と `comments`（Issue削除でカスケード）。
- 担当者はPATCHの `assigneeId` で設定（`null`/空で未割当）。JSONの「未指定」と「null」を区別するため `optString` 型を定義。担当者は常に「現在の参加者」を `project_members` で検証（非メンバーは422）。
- メンバー削除は1トランザクションで「担当中Issueの `assignee_id` をNULLに戻し（`updated_at` も更新：担当者変更に当たるため）→ メンバーシップ削除」。Issue・コメントの作成者は `users` を参照したまま残し、表示時に `project_members` との結合で「元メンバー」を判定（作者IDは返すが氏名は出さない）。
- メンバー一覧のメールアドレスはオーナーにのみ返す（一般メンバーには氏名と役割のみ）。担当者・絞り込みの選択肢はユーザー名のみ。
- 検索は `ILIKE ... ESCAPE '\'`。語を空白で分割して各語をAND、`%` `_` `\` はエスケープして記号を通常文字として扱う。並びは `updated_at DESC, created_at DESC, id DESC`（決定的）。1ページ20件、`page` 範囲外は空配列。
- コメントはIssue詳細GETの応答に同梱し（画面1回の取得）、投稿APIは最新のコメント一覧を返す。コメント投稿はIssueの `updated_at` を変更しない。
- メンバー管理は別画面 `/projects/[id]/members`（オーナーのみ入口 `project-members-open`。一般メンバーには「メンバー一覧」リンクのみ表示し、管理操作は出さない）。

## Phase 3 の判断
- マイグレーション `003_phase3.sql` は既存テーブルを変更せず、新テーブル（`labels`・`issue_labels`・`issue_status_history`・`notifications`）のみ追加。既存Issueの履歴は作らない（Issue作成自体も履歴にしない）。ラベル名の一意性は `UNIQUE (project_id, lower(name))`。親削除は FK の `ON DELETE CASCADE`（Issue→ラベル付与・履歴・通知・コメント、ラベル→付与、プロジェクト→全部）。
- 状態変更履歴: Issue更新と履歴INSERTを同一トランザクションで実行。状態が変わったときだけ記録（同状態指定・他項目のみの更新では増えない）。
- 通知: コメントINSERTと通知INSERTを同一トランザクションで実行。担当者あり かつ 投稿者以外のときだけ1件作成。受信者は作成時点の担当者で固定（後から担当が変わっても不変）。通知APIは `recipient_id = ログインユーザー` で絞り、他人の通知の既読化は404。通知に表示するIssueタイトルは、受信者が現在もそのプロジェクトの参加者である場合のみ返す（退会後の履歴は保持するが情報は出さない）。通知を開く操作（クリック）で `POST /api/notifications/[id]/read` → Issueへ遷移。
- ラベル付与は `PUT .../issues/[id]/labels`（ラベルID配列で置換）。全IDが同一プロジェクトのラベルでなければ422。チェックボックス群 `issue-labels` は即時反映（楽観更新、失敗時は巻き戻し）。ラベルの作成・削除は参加者なら可（確認なし）。色はサーバー側で固定8色のみ許可。
- 複合検索: `GET .../issues?q&status&assignee&unassigned&label&page` を同じSQLビルダーで AND 結合（`unassigned=1` は `assignee_id IS NULL`）。UIはURLクエリに条件を保持し、ページ移動・検索ボックスでも他条件を維持。Phase 2 の簡易検索（`issue-search*`）と Phase 3 の絞り込み（`filter-*`、キーワードは `q` を共有）を併存。
- DB移行確認は `make migrate-check`（`scripts/migrate-check.sh` + `migrate-check-api.mjs`）として再現可能。
