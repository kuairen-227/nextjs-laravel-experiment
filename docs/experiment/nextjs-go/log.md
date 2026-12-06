# log.md

- 指示メッセージ受信（date -u）: 2026-12-06T12:49:24Z
- 指示SHA256確認: 一致（1fb6ad76...84d）。ブランチ exp/nextjs-go/run1 は main 3ea189b と同一HEADで他commitなし、そのまま使用。
- Dockerデーモン起動済み確認、postgres:16 (mirror.gcr.io) pull 完了: 2026-12-06T12:50:00Z（依存・環境準備）
- **Phase 1 開始: 2026-12-06T12:50:30Z**
- 資料読了〜Go/Next環境調査: 12:50〜12:57頃。create-next-app 生成: 約13秒（依存・環境準備）。
- 環境準備での手戻り: Turbopackが `GOTOOLCHAIN=local` で go を起動するため PATH 先頭へ go1.27.4 が必要（原因: Next.jsの仕様。約5分、1回）。
- Phase 1 の自作テスト（Playwright）で2回修正: ①初回描画で入口ボタンが未表示（セッション確認中の描画）→未ログイン前提でフォームを先に描画、②テストが登録直後にgotoしてCookieを取りこぼす（テスト側の待機不足）。
- **Phase 1 完了（make test PHASE=1 成功、4テスト）: 2026-12-06T13:00:44Z**（commit前時刻。commit SHAは下記）
- **Phase 2 開始: 2026-12-06T13:02:16Z**（Phase 1 commit 38a872f）
- Phase 2 の自作テスト: 修正1回（テスト側の文言正規表現）。スクリプト修正: reset.sh の NOTICE 抑制、GOTOOLCHAIN の既定値設定。
- **Phase 2 完了（make test PHASE=2 成功、6テスト）: 2026-12-06T13:04:24Z**
