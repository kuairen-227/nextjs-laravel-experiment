# 作業ログ（nextjs-go）

時刻はすべてUTC（`date -u` の実測）。

## 前提・環境
- セッション開始（資料読み込み開始）: 2026-12-06 07:40:55
- ブランチ: `claude/exp-nextjs-go`（main から作成）

## Phase 1
- 開始: 2026-12-06 07:41:20（ブランチ作成・Docker起動）
- 完了: 2026-12-06 07:55:30（`make test PHASE=1` 合格後、コミット直前の実測）

### つまずき・手戻り
1. Docker Hub が 429（レート制限）で `postgres:16` が取得できず、4回リトライ後に `mirror.gcr.io` 経由で取得（約3分のロス）。
2. `go get` が go.mod を `go 1.26.0` に書き換え、toolchain を自動ダウンロード → `GOTOOLCHAIN=local` と依存バージョン固定で復旧（手戻り1回）。
3. `scripts/dev.sh` の起動処理で、バックグラウンドプロセスが標準出力を握って `make up | tail` が終了しない問題 → `setsid` + リダイレクトで修正（手戻り1回）。
4. Goテスト1件（更新日時の変化）がAPIの秒精度のせいで偽陽性の失敗 → DBのマイクロ秒値で比較するよう修正（テスト側の修正1回）。
5. シェルの安全チェックで `rm` を含む heredoc が拒否された → Write ツールでファイル作成に切替（コマンド不実行、影響なし）。

### 親・人への質問
- 0回（Q1 はPhase 3向けの暫定対応で `questions.md` に記録。作業は止めていない）。

### 自己確認
- `make test PHASE=1`: サーバー側 Go テスト 20件 PASS / 画面 Playwright 13件 PASS（0 fail）。

## Phase 2
- 開始: 2026-12-06 07:56:12
- 完了: 2026-12-06 08:02:22（`make test PHASE=2` 合格直後の実測）

### 実装メモ
- メンバー管理API/画面、担当者、コメント、キーワード検索（ILIKE・AND・メタ文字エスケープ）、20件ページネーション（`updated_at DESC, id DESC`）を追加。マイグレーション `002_phase2.sql`。
- `/api/projects/{pid}/issues` の応答を配列からページ付きオブジェクト（items/total/page/totalPages/q）に変更し、Phase 1 のGoテストを更新。

### つまずき・手戻り
1. 一覧再取得中にデータが空になり、画面テストが中間状態を読んで2件失敗 → `useApi` に `keepPrevious` を追加（一覧のみ）、テストを「期待状態になるまで待つ」形に修正（手戻り1回）。
2. メンバー削除に確認ダイアログを入れかけたが、仕様上確認が必要なのはプロジェクト/Issue削除のみのため、`member-remove` は即時実行に変更（実装中の自己修正、テスト前）。

### 親・人への質問
- 0回。

### 自己確認
- `make test PHASE=2`: Goサーバーテスト 37件 PASS（Phase 1: 20 + Phase 2: 17）/ Playwright 24件 PASS（Phase 1: 13 + Phase 2: 11）、0 fail。
- 画面テストは Phase 2 を連続2回実行し安定して合格。
