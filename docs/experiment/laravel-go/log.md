# 実験ログ（Laravel Go）

時刻はすべて UTC（`date -u` 実測）。

## 環境・前提
- ブランチ: `claude/exp-laravel-go`。ポート: app 8101 / PostgreSQL 15101。Compose project `lg`。
- Docker Hub が `429 Too Many Requests` で `postgres:16` を取得できず、`mirror.gcr.io/library/postgres:16` から pull して `postgres:16` にタグ付けした（環境依存の回避策。親へは最終報告で通知）。

## Phase 1
- 開始: 2026-12-06T07:40:48Z（最初の `date -u`。資料読込・フレームワーク調査含む）
- 完了: 2026-12-06T07:58:56Z
- 手戻り・つまずき（約6回）
  1. Docker Hub 429 → ミラー利用。
  2. GoravelのDBファサード `Insert` は `?` を `$n` に変換しない（`unused argument: 0`）→ `app/store` ラッパーを追加。
  3. セッション `Regenerate()` 後に Cookie が旧IDのまま → `session.WriteCookie` を再呼び出し（ログイン/ログアウト）。
  4. `type="email"` のブラウザー標準検証でサーバー検証メッセージが出ない → フォームに `noValidate`。`useForm` のフィールドキー付きエラーを `props.errors` だけでは拾えない → `form.errors` とマージ。
  5. ログアウト後の Back で保護ページが復元 → `EncryptHistory` + ログアウト後のレンダリングで `ClearHistory`（Inertiaアダプターの `ClearHistory` はリクエスト単位のため、セッションに印を残して次のレンダリングで適用）。
  6. 404の描画がゲストと認証済みで異なった（フォールバックルートにはセッション/Inertiaミドルウェアが掛からない）→ NotFound専用の共通レイアウトにした。
  - テスト設計中の手戻り: `issue-status` を詳細ページにも付ける案は、編集遷移直後に詳細側の要素と衝突するため撤回（`issue-detail-status` を使用）。
- 質問: 親への質問 0回、人への質問 0回（UI識別子の解釈は decisions.md に記録）。
- 自己確認: `make test PHASE=1` 合格。Goサーバー側テスト 8（認証・検証・プロジェクト境界・Issue更新日時・並び順・削除連鎖・HTTPアクセス制御/CSRF）、Playwright E2E 9。

## Phase 2
- 開始: 2026-12-06T07:59:41Z
- 完了: 2026-12-06T08:04:36Z
- 手戻り・つまずき（約3回、いずれもテスト側の誤り）
  1. fetch がリダイレクトを追従し 303 を直接検証できない → 状態（DB/画面）の事後確認に変更。
  2. 検索E2Eの待機が前回結果で満たされて競合 → 対象 data-id の出現を待つ形に変更。
  3. サーバーテストの期待値誤り（POSTの非Inertiaリダイレクトは302、「%」単独検索は「%」を含む題名にマッチする）→ テスト修正。
  - 実装上の判断: メンバー削除は確認ダイアログなし（Playwrightが標準でダイアログを却下するため。仕様にも確認要件なし）。担当解除でもIssueの updated_at を更新（担当者変更に該当）。範囲外ページ番号は最終ページへ丸める。
- 質問: 親への質問 0回、人への質問 0回。
- 自己確認: `make test PHASE=2` 合格。Goサーバー側テスト 16（Phase1: 8 + Phase2: 8）、Playwright E2E 17（Phase1: 9 + Phase2: 8）。
