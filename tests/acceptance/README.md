# 共通Playwright受け入れスイート

このスイートは3構成を同じ画面操作で評価する独立した評価用ツールです。各アプリの `make test` は実装者が書くサーバー側・ローカルUIテストとして別に記録し、構成間の受け入れ合否はこの共通スイートで比較します。

## 実行方法

1. 対象アプリを起動します（`make up`）。
2. `tests/acceptance` で `npm install` を実行します。Chromiumが環境にない場合は、`npx playwright install chromium` を実行します。
3. 対象アプリのディレクトリとURLを指定して、Phaseごとのコマンドを実行します。各コマンドは先に対象アプリで `make reset PHASE=n` を呼び、対応する共通fixtureを投入します。

Linux/macOSの例:

```sh
APP_DIR=/absolute/path/to/implementation/apps/laravel-go \
APP_BASE_URL=http://127.0.0.1:8101 \
npm run test:phase1
```

同様に `test:phase2` と `test:phase3` を実行します。対象構成に応じて `APP_DIR` と `APP_BASE_URL` を変えます。

## 動作

- 1 workerで実行し、共通DBに対する並行テストを避けます。
- URLルート、内部API、DB構造に依存しません。遷移は画面操作と共通 `data-testid` を使います。
- 各Phaseの前にfixtureをロードするため、状態を分離して繰り返し評価できます。
- 受け入れテストは各実装の作業者から分離した評価側で実行します。実装者のテスト結果のみで共通合否を決めません。

## 前提

UIは `docs/spec/ui-test-contract.md` の識別子に従います。日本語ラベルとアクセシブルな名前を備えます。ProjectとIssueの一覧項目はクリックして詳細を開ける操作要素として実装します。削除確認はダイアログ・画面のどちらでも構いませんが、確定と取消を区別できる必要があります。
