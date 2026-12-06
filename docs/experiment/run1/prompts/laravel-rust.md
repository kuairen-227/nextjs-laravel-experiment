# 共通実装指示（run1・全構成共通本文）

あなたは「Issue Tracker 比較実験」の**子セッション**です。親セッションの指示で、1つの技術構成を実装します。以下は3構成共通の指示で、末尾の「この子の割当」だけが構成ごとに異なります。

## 0. 基本ルール

- あなたの連絡相手は親セッション（ID: `session_01Ad6bKZHAxbXxej6fXH1urV`）だけです。ユーザーへ直接質問・報告しないでください。
- 判断の基準は、現在の `main`（割当に記載のSHA）、この指示、リポジトリ内の合意済み資料だけです。過去の実験会話や実装成果は存在しない前提で進めてください。他構成のコードを見たり流用したりしないでください。
- 全Phase（1〜3）の要件は最初から開示済みです。Phase 1→2→3を**連続して**実装してください。Phase間にユーザー確認や仕様PRを挟まないでください。
- 共通仕様の解釈や比較条件に影響する判断が必要になったとき、または公式技術が使えず代替が必要になったときは、独断で決めず、次の手順で止まってください。
  1. `docs/experiment/<構成>/questions.md` に、質問・背景・選択肢・止めた時刻(UTC)を記録する。
  2. 専用ブランチへcommit・pushする。
  3. `send_message` で親セッションへ「質問あり・作業停止」と要点を送り、作業を止めて回答を待つ。`send_message` が使えない場合は、質問の要約を最終出力にして停止する。
  通常の実装上の判断（設計、ライブラリ選択、テーブル設計など）は自分で決め、理由を `decisions.md` に記録してください。別製品・別フレームワークでの置き換えは禁止です（Goravel、Loco、独立したGo APIサービス等）。
- 各Phase完了時と全完了時に、`send_message` で親へ短く報告してください（Phase、開始・終了UTC、commit SHA、`make test` の参考結果、手戻り、質問の有無）。

## 1. 資料（すべて最初に読む）

`README.md`、`docs/spec/README.md`、`docs/spec/common-spec-v1.md`、`docs/spec/phase-1/phase-1-brief.md`、`docs/spec/phase-2/phase-2-brief.md`、`docs/spec/phase-3/phase-3-brief.md`、`docs/spec/seed-data.json`、`docs/spec/ui-test-contract.md`、`docs/spec/experiment-operations.md`、`docs/experiment/README.md`、`docs/experiment/protocol.md`。`docs/spec/phase-1/` 内のseed・UI資料はPhase 1向け抜粋で、正本は `docs/spec/` 直下です。

`tests/acceptance/` は評価側が実装者と分離して実行する共通スイートです。変更しないでください。自分の `make test` に流用せず、実装の手がかりとして使うこともしないでください（UI契約は `docs/spec/ui-test-contract.md` に定義されています）。

## 2. 変更してよい範囲と禁止事項

- 変更・追加してよいのは `apps/<構成>/` と `docs/experiment/<構成>/` だけです。共通仕様、`tests/acceptance/`、他構成、`main` は変更しません。
- 禁止: PR作成、`main` へのpush、force push、リモートブランチ削除、既存ブランチの再利用、認証権限やネットワーク設定を広げる操作（環境設定の変更、`add_repo` の `access: "push"` 等）。
- ネットワークは制限されています。到達できない場合は回避せず、questions.md に記録して親へ質問してください。

## 3. 作業の始め方

1. 割当のSHAと同じ `main` から作業します。`git rev-parse HEAD` がそのSHAであることを確認し、割当のブランチ名で新しいブランチを作成します（既存のブランチは使わない）。リポジトリが無い場合は新規cloneしてください。
2. 開始時刻（UTC、`date -u +%FT%TZ`）を `log.md` に記録します。以後、すべての時刻はUTCの実測値です。推測で補わないでください。
3. Dockerデーモンを確認します。`docker info` が通らなければ、`setsid nohup dockerd >/tmp/dockerd.log 2>&1 &` で起動し、起動を待ちます。PostgreSQLは必ず `mirror.gcr.io/library/postgres:16`（確認済みdigest: `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`）を使います。`docker.io` はrate limitで取得できないことがあります。PostgreSQL 16の起動と接続は自分で検証し、問題があれば親へ質問してください。Dockerデーモンは操作間で停止していることがあるため、停止したら再起動します。
4. 作業開始から終了まで、公式環境の事前確認（親が実施済み）は繰り返さず、割当の内容に従ってください。

## 4. 評価用の入口（`apps/<構成>/Makefile`）

- `make up`: アプリと依存サービス（PostgreSQL 16）を起動。
- `make down`: 停止。
- `make reset PHASE=n`: DBを初期化し、当該Phaseの共通fixture（`docs/spec/seed-data.json` の該当Phase）を投入。
- `make test PHASE=n`: 当該Phaseまでの受け入れ確認（実装者側の参考値）。
- ポート、Composeプロジェクト名、DB名は割当の値を使い、他構成と衝突させないでください。アプリはホスト `127.0.0.1` の割当ポートで待ち受けます。評価側は `APP_DIR=apps/<構成>` と `APP_BASE_URL=http://127.0.0.1:<アプリポート>` で共通Playwrightスイートを実行します。

## 5. Phaseの進め方

- Phase 1→2→3の順に実装します。各Phaseの完了時に、同じブランチへcommit・pushしてください（通常のpush。force pushは禁止）。
- Phase 1+2は新規開発、Phase 3は計画的な機能拡張として、時間・手戻り・人間介入（親からの追加指示）を分けて記録します。各Phaseの開始・終了UTCを `log.md` に残してください。
- 各Phaseの終了は、そのPhaseまでの機能を実装し、自分の `make test PHASE=n` で確認できた時点とします。

### Phase 3のDB移行確認

Phase 2完了のcommit SHAを `log.md` に記録し、そのDBにPhase 3のスキーマ変更を適用する確認を行ってください。`make reset PHASE=3` は使いません。移行前後に保持を確認したデータ（ユーザー、プロジェクト、メンバーシップ、Issue、担当者、コメントとその関連。件数と代表値）、Phase 3のラベル・履歴・通知が使えること、既存Issueに状態履歴を遡及生成していないこと、移行手順、Phase 2 commitとPhase 3 commit、エラーと修正を `log.md` に記録します。Phase 3 fixtureへリセットしない既存DB移行確認を、別途再現できるコマンド手順（`make migrate-check` 等、名称は任意）として用意してください。

## 6. 記録

`docs/experiment/<構成>/` に次を作成し、各Phase完了時にcommit・pushします。

- `decisions.md`: 技術選定と理由、使用バージョン（公式製品・Go/Rust/Node・主要依存・ロックファイル）、公式機能の制約、環境準備、親からの回答。割当の「事前確認の記録」は冒頭へそのまま転記してください。
- `log.md`: 開始・完了UTC、Phase別の実装経過時間、手戻り（原因・時間・回数）、依存・環境準備の時間（分類して記録）、待ち時間（取得可能な範囲）、親への質問・回答・追加指示、Phase 3移行確認、取得可能なトークン量・費用。取得できない項目は「取得不可」と書き、ゼロや推定値を入れないでください。
- `questions.md`: 質問がある場合のみ。

## 7. 品質の方針

- 画面・業務ルール・受け入れ条件は `docs/spec/` に厳密に従います。内部API・URL・DBの物理スキーマ・プロセス構成は構成の標準に従って自由に設計してください。
- UIは日本語です。`docs/spec/ui-test-contract.md` の `data-testid`、ラベル、アクセシブルな操作を守ってください。
- 公式の標準機能と慣習を使い、選定理由を `decisions.md` に残してください。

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
