# decisions.md (Laravel Rust)

## 事前確認の記録（親セッション実施・計測対象外）

- Laravel CLI 0.5.1 のインストールは成功（公式 install.sh を SHA-256 `3d907f2a5e386d4bf93b6532958a35f6adfb2e124d5cc71662ffd50e0f019a2f` のファイルから `LARAVEL_CLI_NO_MODIFY_PATH=1` で実行、2026-12-06T12:00:50Z〜12:00:51Z、終了コード0）。CLIバイナリSHA-256 `70f814f8ef4060e1cf1e72332c92eb2b5bccb26d705b1263637b84d3e174369f`。
- `laravel new --rust` はセッションのGitHubプロキシの403（`couldn't find https://github.com/laravel/rust (HTTP 403)`）で失敗し、**公式CLIでの生成確認は未完了**。CLI成功とは扱わない。これは事前確認上の制約であり、実装時間とは分けて記録する。
- 代替として、匿名git読み取りで公式 `laravel/rust` のタグ `v0.2.0`（commit `46f28287150d7de2e8f39238d78473f697d6ed86`）を `git archive` で展開した。このタグがGitHubの最新リリース（`releases/latest`）であることは、ユーザーが公開ページで確認済み。CLIの後処理のうち再現できた範囲: `.env.example`→`.env`、`APP_KEY`の生成（公式コマンド `key:generate`）、`npm ci`、`npm run build`、`cargo run`（ビルド）、`migrate`、`serve`。CLIの内部処理との完全な同等性は未確認。
- 事前確認の結果: コンテナ標準のRustは1.97.0で、テンプレートの `rust-version = "1.99"` を満たさない。`rustup toolchain install 1.100.1 --profile minimal`（約14秒）で1.100.1を導入。`RUSTUP_TOOLCHAIN=1.100.1 cargo run -- key:generate` の初回ビルド約1分35秒、`npm ci` 約7秒、`npm run build` 成功、PostgreSQL 16への `migrate`（3マイグレーション）成功、`serve` でHTTP 200。2026-12-06T12:43:28Z〜12:45:40Z。
- 事前確認（親が実施、計測対象外・実装時間に含めない）: 使い捨て環境で実施。生成物は実装へ持ち込んでいない。PostgreSQL 16: `mirror.gcr.io/library/postgres:16`、PostgreSQL 16.16、digest `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`（docker.ioは429のためmirror.gcr.io経由）。
- OS: Ubuntu 24.04、Linux 6.18、4 CPU、16GB。Node.js 22.23.5 / npm 10.9.9、Docker 29.9.3、Playwright 1.63.0、Chromium: Google Chrome for Testing 158.0.8127.88。
- Laravel Rustは公式発表時点でbeta。`Cargo.lock` はタグに含まれる。

## 実装時の環境（子セッション）

- 公式 `laravel/rust` v0.2.0（46f2828）を匿名cloneで取得できた（add_repo不要）。`git archive` で `apps/laravel-rust/` へ展開。
- Rust 1.100.1（rustup minimal）、crate `laravel-rust 0.2.0`、Node 22系、Docker 29.9.3、PostgreSQL 16.16（mirror.gcr.io、上記digest）。ロックファイル: `Cargo.lock`、`package-lock.json`。
- 追加crate: `sha2 0.11`, `base64 0.22`（パスワードのダイジェスト用。いずれも laravel-rust の依存として既にlockに存在）。
- フレームワーク構成: Inertia v3 + React + TypeScript + Tailwind（スケルトン標準）。セッションはDBドライバ。

## 技術判断

- **フロント**: スケルトン標準のInertia/Reactをそのまま使用。`<Form>`でPOST/PUT、削除は `router.delete`。Welcome画面・WebGPUデモ・外部フォント参照（bunny.net）は不要のため削除。
- **認証**: 公式の `Auth` / `Authenticate` / `RedirectIfAuthenticated`。ログイン失敗は `invalid!` で共通メッセージ。ログアウトは `auth.logout()` + Inertiaの履歴暗号化（`encrypt_history`）と `clear_history` で戻る操作でも保護情報を出さない。
- **URL**: `/`（未ログイン=ログイン、ログイン済=プロジェクト一覧）、`/login` `/register`、`/projects/...`、`/projects/{p}/issues/...`。
- **認可**: `Project::find_for` / `find_owned_by` が非参加・非オーナー・不存在をすべて404に統一（共通仕様10.5）。Issueは `Issue::find_in(project, id)` でProject境界を強制。
- **パスワード（フレームワーク制約への対処）**: 公式のbcryptは先頭72バイトまでしか扱えず、`Password` 型は72バイト超を拒否する。共通仕様は8〜128文字を要求するため、SHA-256→Base64（44文字）でダイジェストしてからbcryptに渡す（`src/support/password.rs`）。製品の置換ではなくアプリ側の前処理。親へ報告事項として記載。
- **ID**: `data-id` はDBの数値IDを出力（fixtureの論理IDは保持しない）。
- **状態**: `Open`/`Closed` を文字列列に保存（Rust enum `IssueStatus`）。
- **fixture**: `fixture:load {phase}` コンソールコマンドが `docs/spec/seed-data.json` を直接読む。Phase 3はphase2データ。
- **評価入口**: `Makefile`（`up/down/reset/test/migrate-check`）。`.env` は `scripts/setup-env.sh` が生成（APP_DEBUG=false）。`make test` は `cargo test --test phaseN`。
- 時刻はUTC保存・JST表示（`support::time::jst`）。

## 親からの回答
なし（質問なし）。

## Phase 2 判断
- 担当者は `issues.assignee_id`（Phase 2マイグレーションで追加）。担当者・コメントは参加者のみ。非参加者を担当者に指定するとフォームエラー。
- メンバー管理は `/projects/{p}/members`（オーナーのみ、他は404）。メンバー削除時は `Issue::unassign` で担当を外し、作成Issue・コメントは保持して作者を「元メンバー」表示。
- 検索は `#[laravel::query]` の `q` を空白分割し、語ごとに title/description の `contains`（大文字小文字非区別のLIKE、記号はエスケープ済み）をANDで結合。1ページ20件、`updated_at desc, id desc`。ページ移動時は `q` を維持。
- ページネーション操作は前/次ボタン（端では無効化）。
