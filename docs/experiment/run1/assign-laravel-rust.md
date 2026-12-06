
---

## この子の割当（構成: Laravel Rust）

| 項目 | 値 |
|---|---|
| 構成名（`<構成>`） | `laravel-rust` |
| 作業ディレクトリ | `apps/laravel-rust/`、`docs/experiment/laravel-rust/` |
| 開始時の `main` SHA | `3ea189b7bb55e4c1849797e2c34b6e75774518caf0ee42bae08bcd5231292a57` |
| ブランチ名（新規作成） | `exp/laravel-rust/run1` |
| アプリポート / DBポート | `8102` / `54102` |
| Composeプロジェクト / DB名 | `exp-laravel-rust` / `laravel_rust` |
| 対象 | Laravel公式のLaravel Rust（Locoではない）。タグ `v0.2.0`、crate `laravel-rust 0.2.0` |

### 事前確認の記録（decisions.md 冒頭へ転記）

- Laravel CLI 0.5.1 のインストールは成功（公式 install.sh を SHA-256 `3d907f2a5e386d4bf93b6532958a35f6adfb2e124d5cc71662ffd50e0f019a2f` のファイルから `LARAVEL_CLI_NO_MODIFY_PATH=1` で実行、2026-12-06T12:00:50Z〜12:00:51Z、終了コード0）。CLIバイナリSHA-256 `70f814f8ef4060e1cf1e72332c92eb2b5bccb26d705b1263637b84d3e174369f`。
- `laravel new --rust` はセッションのGitHubプロキシの403（`couldn't find https://github.com/laravel/rust (HTTP 403)`）で失敗し、**公式CLIでの生成確認は未完了**。CLI成功とは扱わない。これは事前確認上の制約であり、実装時間とは分けて記録する。
- 代替として、匿名git読み取りで公式 `laravel/rust` のタグ `v0.2.0`（commit `46f28287150d7de2e8f39238d78473f697d6ed86`）を `git archive` で展開した。このタグがGitHubの最新リリース（`releases/latest`）であることは、ユーザーが公開ページで確認済み。CLIの後処理のうち再現できた範囲: `.env.example`→`.env`、`APP_KEY`の生成（公式コマンド `key:generate`）、`npm ci`、`npm run build`、`cargo run`（ビルド）、`migrate`、`serve`。CLIの内部処理との完全な同等性は未確認。
- 事前確認の結果: コンテナ標準のRustは1.97.0で、テンプレートの `rust-version = "1.99"` を満たさない。`rustup toolchain install 1.100.1 --profile minimal`（約14秒、static.rust-lang.org経由。`sh.rustup.rs` はネットワーク制限で不可）で1.100.1を導入。`RUSTUP_TOOLCHAIN=1.100.1 cargo run -- key:generate` の初回ビルド約1分35秒、`npm ci` 約7秒、`npm run build` 成功、PostgreSQL 16への `migrate`（3マイグレーション）成功、`serve` でHTTP 200。2026-12-06T12:43:28Z〜12:45:40Z。
- 事前確認（親が実施、計測対象外・実装時間に含めない）: 使い捨て環境で実施。生成物は実装へ持ち込んでいない。PostgreSQL 16: `mirror.gcr.io/library/postgres:16`、PostgreSQL 16.16、digest `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`（docker.ioは429のためmirror.gcr.io経由。条件差として記録済み）。
- OS: Ubuntu 24.04、Linux 6.18、4 CPU、16GB。Node.js 22.23.5 / npm 10.9.9、Docker 29.9.3、Playwright 1.63.0、Chromium: Google Chrome for Testing 158.0.8127.88。
- Laravel Rustは公式発表時点でbeta。`Cargo.lock` はタグに含まれる。

### 生成手順（この通りに行う。結果が違う場合は `log.md` に記録）

1. 公式 `laravel/rust` を匿名で読み取る。cloneが403なら `add_repo`（owner: laravel, repo: rust, **access は read のまま**。pushは禁止）を呼ぶ。
2. 作業ツリー外の一時ディレクトリへ `git clone --depth 1 --branch v0.2.0 https://github.com/laravel/rust <一時dir>` を行い、`git rev-parse HEAD` が `46f28287150d7de2e8f39238d78473f697d6ed86` であることを確認する。
3. `git archive --format=tar v0.2.0 | tar -x -C apps/laravel-rust`（`apps/laravel-rust/` を先に作る）。テンプレートへの手編集は、Phase実装として行う変更以外は行わない。
4. `rustup toolchain install 1.100.1 --profile minimal`、`export RUSTUP_TOOLCHAIN=1.100.1`。`cd apps/laravel-rust`、`cp .env.example .env`、`cargo run -- key:generate`、`npm ci`、`npm run build`。`DATABASE_URL` はComposeのPostgreSQL（ポート54102、DB `laravel_rust`）に向け、`migrate`、`SERVER_PORT=8102` で `serve`（バイナリ `target/debug/laravel-rust-skeleton` または `cargo run -- serve`）。`.env` はcommitしない。
5. 公式ドキュメント: https://laravel.com/rust/docs 、リポジトリ内の `AGENTS.md`・`.agents/skills/` も使ってよい。
