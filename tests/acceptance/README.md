# 共通Playwright受け入れスイート

このスイートは3構成を同じ画面操作で評価する独立した評価用ツールです。各アプリの `make test` は実装者が書くサーバー側・ローカルUIテストとして別に記録し、構成間の受け入れ合否はこの共通スイートで比較します。

## 実行方法

1. 対象アプリを起動します（`make up`）。
2. `tests/acceptance` で `npm ci` を実行します。Playwrightは環境に導入済みのChromiumを使用します。標準配置以外の場合は `CHROMIUM_EXECUTABLE_PATH` に実行ファイルのパスを指定します。ブラウザーのダウンロードは行いません。
3. 対象アプリのディレクトリとURLを指定して、Phaseごとのコマンドを実行します。各コマンドはPhase 1から指定Phaseまで順に、各Phaseの `make reset PHASE=n` と受け入れテストを実行します。

Linux/macOSの例:

```sh
APP_DIR=/absolute/path/to/implementation/apps/laravel-go \
APP_BASE_URL=http://127.0.0.1:8101 \
npm run test:phase1
```

同様に `test:phase2` と `test:phase3` を実行します。対象構成に応じて `APP_DIR` と `APP_BASE_URL` を変えます。

## 動作

- Playwright Testは1.63.0に固定し、lockfileに依存関係を記録します。
- 1 workerで実行し、共通DBに対する並行テストを避けます。
- URLルート、内部API、DB構造に依存しません。遷移は画面操作と共通 `data-testid` を使います。
- 各Phaseの前に対応するfixtureをロードするため、状態を分離して繰り返し評価できます。Phase 2/3の実行時も、Phase 1から順に再評価します。
- 受け入れテストは各実装の作業者から分離した評価側で実行します。実装者のテスト結果のみで共通合否を決めません。

## UI契約

画面と操作の共通前提は `docs/spec/ui-test-contract.md` に定義します。日本語ラベル、アクセシブルな操作、詳細画面での見出し、保存結果の表示、通知既読状態などを3構成で揃えます。ProjectとIssueの一覧項目は操作して詳細を開ける要素にします。削除確認はダイアログ・画面のどちらでも構いませんが、確定と取消を区別できる必要があります。

## 未実施の確認

このPRでは受け入れテストを実行していません。各アプリのPhase 1〜3が揃った後、最初にNext.js Goで試運転してテスト自身の不具合を修正し、その後3構成すべてに同じコマンドを実行します。
