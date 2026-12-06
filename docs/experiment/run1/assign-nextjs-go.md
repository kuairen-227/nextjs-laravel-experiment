
---

## この子の割当（構成: Next.js Go）

| 項目 | 値 |
|---|---|
| 構成名（`<構成>`） | `nextjs-go` |
| 作業ディレクトリ | `apps/nextjs-go/`、`docs/experiment/nextjs-go/` |
| 開始時の `main` SHA | `3ea189b7bb55e4c1849797e2c34b6e75774518caf0ee42bae08bcd5231292a57` |
| ブランチ名（新規作成） | `exp/nextjs-go/run1` |
| アプリポート / DBポート | `8103` / `54103` |
| Composeプロジェクト / DB名 | `exp-nextjs-go` / `nextjs_go` |
| 対象 | Next.jsアプリ内のApp Router `route.go`（native language support、experimental）。独立したGo APIサービスにしない |

### 事前確認の記録（decisions.md 冒頭へ転記）

- 事前確認は成功。Next.js 16.5.0（npm `latest`）で `next.config` の `experimental: { goRoutes: true }` を有効にし、`app/api/hello/route.go`（`package route`、`func GET(w http.ResponseWriter, r *http.Request)`）を置いて `next build` 約17秒（Go 1.27.4でも成功）、`next start` で route.go が JSON を返し、Reactページも表示された。2026-12-06T11:52:31Z〜11:53:18Z（Go 1.24.7）、12:46:47Z〜12:47:15Z（Go 1.27.4、`GOTOOLCHAIN=go1.27.4`）。依存解決: react 19.3.1、typescript 7.0.2。
- 制約: `next start --experimental-new-server` は16.5.0にSwitchyardバイナリが無く起動できない。通常の `next start` でroute.goは動作する。ブログ記載の通り、Goは1.24以上が必要。
- PostgreSQL 16はアプリからの接続確認が未実施（事前確認ではNext.jsのGo routeのみ確認）。DB接続はあなたが実装時に検証する。
- 事前確認（親が実施、計測対象外・実装時間に含めない）: 使い捨て環境で実施。生成物は実装へ持ち込んでいない。PostgreSQL 16: `mirror.gcr.io/library/postgres:16`、PostgreSQL 16.16、digest `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`（docker.ioは429のためmirror.gcr.io経由。条件差として記録済み）。
- OS: Ubuntu 24.04、Linux 6.18、4 CPU、16GB。Node.js 22.23.5 / npm 10.9.9、Docker 29.9.3、Playwright 1.63.0、Chromium: Google Chrome for Testing 158.0.8127.88。
- Next.jsのGoルートは公式発表時点でexperimental。Goは他の2構成と揃えて1.27.4（`GOTOOLCHAIN=go1.27.4`）を使う。

### 生成手順

1. `apps/nextjs-go/` にNext.js 16.5.0のApp Routerアプリを作る（`create-next-app` 等の公式手段。使った手順を `decisions.md` に記録）。`next` は `16.5.0` に固定する。
2. `experimental.goRoutes: true` を有効にし、APIの主要処理はGoの `route.go` で実装する。Goルートと既存TypeScript機能の間で認証・セッションやデータアクセスをどう共有するかは設計事項（理由を `decisions.md` に記録）。Goルートで済まないものをTypeScriptルートにした場合は、その理由と範囲を記録する。
3. 公式資料: https://nextjs.org/blog/native-languages-in-nextjs と、インストール済みの `next` パッケージ内のドキュメント。
4. 起動は `next start`（通常サーバー）を既定とし、アプリポート8103で待ち受ける。
