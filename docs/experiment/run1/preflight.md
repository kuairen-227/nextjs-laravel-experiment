# run1 事前確認記録（親セッション、計測対象外）

実装時間には含めない。使い捨て環境（`/tmp/.../scratchpad/preflight`）で実施し、生成物は実験ブランチへ持ち込まない。時刻はUTC。

## 開始条件

- main SHA: `3ea189b7bb55e4c1849797e2c34b6e75774518caf0ee42bae08bcd5231292a57`
- 共通指示本文 SHA-256: `fcd944785d0daaec258ef0287cbecc422910046579bce673873a3ded348acf94`
- 構成別プロンプト SHA-256: laravel-go `19c289d92516497b81fa4c77dd9e9ffd2a0db33710cad0271b49b1d87d28f0d8` / laravel-rust `49530b48a2b278e52b76d68c659263813bb1121c3767da754b97d87c6ae71229` / nextjs-go `1fb6ad76757ce802f5babb11fae020182ff5377d2b17673284980f146b90a84d`

## 環境の差と対処

| 事象 | 対処 |
|---|---|
| Dockerデーモンが起動していない | `dockerd` を手動起動。操作間で停止することがあり、`setsid nohup` で起動する |
| docker.io が429 | `mirror.gcr.io/library/postgres:16` を使用（public.ecr.aws と同一digest） |
| Go 1.24.7（Laravel Goは1.27以上が必要） | `GOTOOLCHAIN=go1.27.4`（proxy.golang.org経由、約4秒） |
| Rust 1.97.0（Laravel Rustは1.99以上が必要） | `rustup toolchain install 1.100.1 --profile minimal`（約14秒）。`sh.rustup.rs` は遮断 |
| 環境の許可ホスト | `github.com` を追加（ユーザー承認、効果は限定的） |

## Laravel CLI

- 12:00:50Z〜12:00:51Z、公式 `https://laravel.com/install.sh`（SHA-256 `3d907f2a5e386d4bf93b6532958a35f6adfb2e124d5cc71662ffd50e0f019a2f`）を、ユーザーの指示に従いファイルから `LARAVEL_CLI_NO_MODIFY_PATH=1` で実行。終了コード0、Laravel CLI 0.5.1。バイナリSHA-256 `70f814f8ef4060e1cf1e72332c92eb2b5bccb26d705b1263637b84d3e174369f`。**インストールは成功**。
- `laravel new --go` / `--rust` は、セッションのGitHubプロキシが `github.com/laravel/{go,rust}` へ403を返し失敗（12:02〜12:03Z）。**公式CLIによる生成確認は未完了**。`add_repo` は匿名読み取り可能との応答のみで、HTTPの403は変わらなかった。認証権限・ネットワークは広げていない。

## Laravel Go / Rust（代替手順での確認）

- CLIのバイナリ文字列から、CLIは `releases/latest` のリダイレクト先タグを取得し、`/archive/refs/tags/<tag>.tar.gz` を展開して、`.env` と `APP_KEY` を作り、npmとビルドを行うと推定した（推定）。
- 最新リリースが v0.2.0 であることは、ユーザーが公開の releases/latest で確認（Go: `c4f6c763d9d013675c29e98d889e62d1be1d26ab`、Rust: `46f28287150d7de2e8f39238d78473f697d6ed86`。匿名gitで取得したタグのcommitと一致）。
- 展開: 匿名 `git clone` → `git archive --format=tar v0.2.0`。
- Laravel Go（12:41:48Z〜12:43:25Z）: `.env.example`→`.env`、`go run . key:generate`（約50秒、依存取得含む）、`npm ci`、`npm run build`、`go build`、PG16へ `migrate`（3件）、`serve` が HTTP 200。
- Laravel Rust（12:43:28Z〜12:45:40Z）: rustup 1.100.1、`cargo run -- key:generate`（初回ビルド約1分35秒）、`npm ci`、`npm run build`、PG16へ `migrate`（3件）、`serve` が HTTP 200。`Cargo.lock` はタグに含まれる。
- CLI内部処理との完全な同等性は未確認（APP_KEYの生成は公式の `key:generate` を使用）。

## Next.js Go

- Next.js 16.5.0（react 19.3.1、typescript 7.0.2）、`experimental.goRoutes: true`、`app/api/hello/route.go`。`next build` 約17秒（Go 1.24.7）、Go 1.27.4でも成功（12:46:47Z〜12:47:15Z）。`next start` で route.go が `{"message":"Hello from Go!"}` を返した。
- `next start --experimental-new-server` は16.5.0にSwitchyardバイナリが無く起動不可。
- アプリ経由のPG16接続は未確認（PG16コンテナの起動は別に確認）。

## 記録上の注意

- 事前確認時間は実装時間に含めない。3つの子は、それぞれ新しい作業場所で同じ手順を行い、その時間は「依存・環境準備」として分類する。
- 親セッションのトークン・費用は取得不可（`context_usage` のみ観測可能）。

## 子セッションの起動（並行）

| 構成 | セッションID | 作成時刻(UTC) | ブランチ |
|---|---|---|---|
| Laravel Go | `session_01Ad6bKawAzj3FnxpaWzPNtT` | 2026-12-06T12:49:12Z | `exp/laravel-go/run1` |
| Laravel Rust | `session_01Ad6bKa35fqS5ZpgXVLWUKU` | 2026-12-06T12:49:14Z | `exp/laravel-rust/run1` |
| Next.js Go | `session_01Ad6bKYzvfdLHY7a5xg3yZV` | 2026-12-06T12:49:17Z | `exp/nextjs-go/run1` |

モデル `claude-sonnet-5-5`・effort `medium` を3つとも明示指定。同一main SHA（`3ea189b…`）。実行方式は並行。重なり時間は完了時に実測して記録する。親から子へ渡した起動メッセージは、親ブランチ上のプロンプトを取得してSHA-256検証させる内容（構成名・SHA以外は同一）。
