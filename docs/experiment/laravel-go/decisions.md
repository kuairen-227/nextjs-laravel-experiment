# decisions.md（Laravel Go / run1）

## 事前確認の記録（親が実施。計測対象外）

- Laravel CLI 0.5.1 のインストールは成功（公式 install.sh を SHA-256 `3d907f2a5e386d4bf93b6532958a35f6adfb2e124d5cc71662ffd50e0f019a2f` のファイルから `LARAVEL_CLI_NO_MODIFY_PATH=1` で実行、2026-12-06T12:00:50Z〜12:00:51Z、終了コード0）。CLIバイナリSHA-256 `70f814f8ef4060e1cf1e72332c92eb2b5bccb26d705b1263637b84d3e174369f`。
- `laravel new --go` はセッションのGitHubプロキシの403（`couldn't find https://github.com/laravel/go (HTTP 403)`）で失敗し、**公式CLIでの生成確認は未完了**。CLI成功とは扱わない。これは事前確認上の制約であり、実装時間とは分けて記録する。
- 代替として、匿名git読み取りで公式 `laravel/go` のタグ `v0.2.0`（commit `c4f6c763d9d013675c29e98d889e62d1be1d26ab`）を `git archive` で展開した。このタグがGitHubの最新リリース（`releases/latest`）であることは、ユーザーが公開ページで確認済み。CLIの後処理のうち再現できた範囲: `.env.example`→`.env`、`APP_KEY`の生成（公式コマンド `key:generate`）、`npm ci`、`npm run build`、`go build`、`migrate`、`serve`。CLIの内部処理との完全な同等性は未確認。
- 事前確認の結果: Go 1.27.4（`GOTOOLCHAIN=go1.27.4`）で key:generate 初回約50秒（依存取得含む）、`npm ci` 約13秒、`npm run build` 約1秒、`go build` 成功、PostgreSQL 16への `migrate`（3マイグレーション）成功、`serve` でHTTP 200。2026-12-06T12:41:48Z〜12:43:25Z。
- 事前確認（親が実施、計測対象外・実装時間に含めない）: 使い捨て環境で実施。生成物は実装へ持ち込んでいない。PostgreSQL 16: `mirror.gcr.io/library/postgres:16`、PostgreSQL 16.16、digest `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`（docker.ioは429のためmirror.gcr.io経由。条件差として記録済み）。
- OS: Ubuntu 24.04、Linux 6.18、4 CPU、16GB。Node.js 22.23.5 / npm 10.9.9、Docker 29.9.3、Playwright 1.63.0、Chromium: Google Chrome for Testing 158.0.8127.88。
- Laravel Goは公式発表時点でbeta。Goは1.27以上が必須（コンテナ標準のGo 1.24.7では不可）。

## 生成手順の実施結果

- `git clone --depth 1 --branch v0.2.0 https://github.com/laravel/go`（匿名、403なし）→ `git rev-parse HEAD` = `c4f6c763d9d013675c29e98d889e62d1be1d26ab`（一致）。`add_repo` は不要だった。
- `git archive --format=tar v0.2.0 | tar -x -C apps/laravel-go` で展開。`.env.example`→`.env`、`go run . key:generate`（Go 1.27.4、依存取得込み約41秒）、`npm ci`、`npm run build`、`go build -o app .` を実施。
- テンプレートのウェルカムページ（`handlers/welcome`、`Welcome.tsx`、`resources/js/welcome`、画像、welcomeテスト）は、アプリ実装として置き換え・削除した。

## 使用バージョン

| 項目 | 版 |
|---|---|
| Laravel Go | tag v0.2.0（commit c4f6c763…）、`go.laravel.com v0.2.0`（go.mod / go.sum） |
| Go | 1.27.4（`GOTOOLCHAIN=go1.27.4`、go.modは `go 1.27`）。コンテナ標準は1.24.7 |
| Node.js / npm | 22.23.5 / 10.9.9（package-lock.json） |
| フロント | Inertia v3（@inertiajs/react ^3.8.0）、React 19、TypeScript、Tailwind v4、Vite Plus（テンプレート標準） |
| DB | PostgreSQL 16（mirror.gcr.io/library/postgres:16、digest固定） |
| 主な依存 | pgx v5.12.0（go.laravel.com経由）。独自追加の外部依存なし |

## 技術選定と理由

- **構成はテンプレート標準のまま**: Inertia + React + TypeScript + Tailwind（公式の標準フロント）。APIを別に作らず、`handlers/<resource>` のリソース指向ハンドラーが `inertia.Render` で画面を返す。
- **ルーティング**: `routes/web.go` に名前付きルート。`auth.Authenticate`（未ログインは `login` へ、元URLをセッションに保持して `auth.RedirectIntendedRoute` で復帰）、`auth.RedirectIfAuthenticated`（ログイン済みのlogin/registerを `home` へ）。
- **認証**: 公式の `auth.Session[models.User]` ＋ `hash.Make`（bcrypt）。メールは入力構造体の `transform:"lowercase"` で小文字化し、`model.Unique` で重複拒否（前後空白は既定の `TrimStrings` ミドルウェアが除去）。ログイン失敗は `auth.Validate` の結果が nil のとき `web.Invalid` で共通メッセージ（メール登録有無を漏らさない）。
- **入力検証**: `r.Validate[T]` ＋ `rule.Field`。文字数は公式ルールがUnicode文字数で数える。日本語メッセージは `rules/` パッケージ（`Required` `Max` `Min` `Email`）で `Check.Message` を付与。
- **認可**: ポリシー関数ではなく `models.FindForUser`（所属しない/存在しない→同じ404）と `models.OwnedProject`（一般メンバー→403）に集約。存在有無を漏らさない仕様のため、非参加者は常に `db.NotFoundError`（404）。
- **DB設計**: `projects` / `project_members`（役割 Owner|Member、(project,user)一意）/ `issues` / `comments`。親削除は外部キー `ON DELETE CASCADE`（プロジェクト削除→子データ、Issue削除→コメント）で孤立データを残さない。作成者・投稿者・オーナーはusersへ `RESTRICT`（アカウント削除は対象外）。担当者はusersへ `SET NULL`。作成者がメンバーでなくなった場合は表示時に「元メンバー」を出す（`models.DisplayNames`）。
- **更新日時**: Issueの更新で変更があるときのみ `updated_at` を明示更新（タイトル・説明・状態・担当者）。コメント投稿・メンバー以外の操作では触らない。メンバー削除に伴う未割当化は担当者変更として `updated_at` を更新する（解釈: 仕様の「担当者が変更されたとき」）。
- **一覧・検索**: `updated_at DESC, id DESC`（同時刻はidで決定的）。`ILIKE ... ESCAPE '\'` で部分一致・大文字小文字無視・`% _ \` をリテラル扱い。空白区切りは語ごとのAND。1ページ20件、`limit/offset`＋`count`（総件数）。ページ移動リンクは検索語を引き継ぐ。
- **日時**: DBはUTC（`timestamp`）。表示用に `models.FormatJST` でJST `YYYY-MM-DD HH:mm` へ整形してpropsで渡す。
- **削除確認**: プロジェクト・Issueは画面内の確認パネル（`*-delete` → `*-delete-confirm` / `*-delete-cancel`）。メンバー・ラベルの削除は確認なし。
- **フィクスチャ**: コンソールコマンド `fixtures:load --phase=n`（`commands/fixtures.go`）が `docs/spec/seed-data.json` を読み、`TRUNCATE users RESTART IDENTITY CASCADE` 後に投入（トランザクション）。Phase 3 fixtureは seed-data.json の notes に従い phase2 のデータを使用。Issueの `updated_at` はファイル順で1分ずつ新しくなるよう設定。パスワードは `hash.Make`。
- **評価入口**: `make up/down/reset/test`、`make migrate-check`（Phase 3）。`.env` はMakefileが生成（git管理外）。アプリは `./app serve` をバックグラウンド起動（pidは `storage/framework/app.pid`）。
- **テスト**: `tests/feature/` に公式の `tests.New`（`RefreshDatabase`）による機能テスト。テスト名のPrefix（`TestPhase1…`/`TestPhase2…`/`TestPhase3…`）で `make test PHASE=n` が選択する。共通受け入れスイート（`tests/acceptance/`）は参照・使用していない。

## 公式機能の制約・所見

- Laravel Go v0.2.0はbeta。`laravel new --go` はプロキシ403で未確認のため、テンプレートはタグのアーカイブから手動展開した。
- `rule.Required` などの組み込みメッセージは英語のため、`rules/` で日本語メッセージを上書き（公式の `Message` / `Label` 機能）。
- 公式CLI（`laravel`）は使わず、`go run . <command>` / ビルド済み `./app <command>` を使用。

## 親からの回答

（なし）

## Phase 3 の設計判断

- **テーブル追加（新規マイグレーション `2026_12_06_000002_create_phase3_tables`、既存マイグレーションは編集しない）**: `labels`（project_id、name、color）、`issue_labels`（(issue,label)一意）、`issue_status_histories`（from/to/changed_by/created_at）、`notifications`（user_id、kind、issue_id、comment_id、read_at）。既存テーブルは無変更。親削除は外部キーの `ON DELETE CASCADE`（Issue削除→付与・履歴・通知・コメント、プロジェクト削除→ラベル含む全て）。
- **ラベル名の大文字小文字無視の一意性**: スキーマビルダーは式インデックスを持たないため、同じマイグレーション内で `db.Exec` により `CREATE UNIQUE INDEX ... (project_id, lower(name))` を作成。ハンドラーでも事前チェックして日本語エラーを返す。色は `models.LabelColors`（固定8色）を `rule.In` で検証（パレット外はサーバーで拒否）。
- **Issueへのラベル付与**: `PUT /projects/{p}/issues/{i}/labels`（`label_ids` の集合で置換）。詳細画面のチェックボックス群（`issue-labels`）で即時反映。他プロジェクトのラベルIDが含まれる場合は422で全体を拒否。付与はIssueの `updated_at` を変えない（仕様の更新契機に含まれない）。
- **状態履歴**: Issue更新と履歴作成を同一トランザクションで実行。状態が実際に変わる場合のみ記録（同状態は履歴なし）。作成時の初期状態は履歴にしない。過去Issueへの遡及生成はしない。表示は `id` 降順（新しい順）。
- **通知**: コメント作成と通知作成を同一トランザクションで実行。担当者なし・投稿者自身が担当者のときは作成しない。通知の受信者はコメント時点の担当者で固定（後で担当者が変わっても変更しない）。通知を開く `GET /notifications/{id}`（本人のみ。他人のIDは404）が既読化してIssueへリダイレクト。一覧の項目自体を対象Issueへのリンクにし、既読は `既読/未読` 表示・`aria-label`・`data-read` で判別可能。メンバーを外された後は、本人の通知一覧には残るがIssueタイトルは表示せず、開いても対象Issueは404。
- **複合検索**: クエリ文字列 `q, status, assignee, unassigned, label, page` をAND結合（`models.SearchIssues`）。Phase 2の簡易検索フォーム（`issue-search`）と、Phase 3の絞り込みフォーム（`filter-*`）を同じ画面に併置し、ページ移動リンクは全条件を引き継ぐ。`filter-clear` はキーワードを含む全条件を解除。
- **ラベル管理画面**: プロジェクト参加者なら誰でも作成・削除でき（仕様に権限制限の記載なし）、削除は確認なし。
- **変更範囲（拡張時の影響）**: 既存ハンドラーの変更は `issues.Update`（履歴作成）、`issues.Show`（履歴・ラベルprops）、`comments.Store`（通知）、`projects.Show`（フィルタ・ラベル）、`models.SearchIssues`（条件追加）と、各画面コンポーネントの追記。Phase 1・2のテストは無修正で通過。

## 初回評価後の修正（再評価1回目）

- **フォームの検証（P1-2）**: 全フォームに `noValidate` を付与し、ブラウザー標準のHTML検証（`type=email`等）に頼らず、サーバー側の検証エラーを `form-error` に表示する。対象: 登録、ログイン、プロジェクト、Issue、メンバー追加、ラベル作成、コメント、検索・絞り込み。
- **ログアウト後の戻る操作（P1-7）**: Inertia公式の履歴暗号化を採用。`inertia.Middleware{EncryptHistory: true}` を全ページに適用し、ログアウトハンドラーで `inertia.ClearHistory(r)` を呼んで鍵を破棄する。戻る操作で保存済みページを復号できなくなり、サーバーへ再取得してログインへ誘導される。独自のキャッシュ制御より、フレームワーク標準の仕組みを選んだ。
