# Issue Tracker 技術比較実験

同じIssue Trackerを、次の3つの公式技術構成で実装し、開発体験・品質・保守性・AI支援との相性を比較する実験です。

1. **Laravel Go** — Laravel公式のGo向けフルスタックフレームワーク
2. **Laravel Rust** — Laravel公式のRust向けフルスタックフレームワーク
3. **Next.js Go** — Next.jsアプリ内でGoの`route.go`を使うnative language support

## 比較対象の公式発表

- [Introducing Laravel Go](https://laravel.com/blog/introducing-laravel-for-go)
- [Introducing Laravel Rust](https://laravel.com/blog/introducing-laravel-for-rust)
- [Native Languages in Next.js](https://nextjs.org/blog/native-languages-in-nextjs)

Laravel Go/RustはLaravel公式のフレームワークそのものを対象とします。GoravelやLocoを代替として使いません。Next.js Goは別サービスのGo APIではなく、Next.jsのApp RouterにGoルートを置く構成です。公式発表時点でLaravel Go/Rustはbeta、Next.js Goルートはexperimentalのため、実験時にバージョンと制約を記録します。

## 共通仕様

- [Issue Tracker共通仕様 v1.1案](docs/spec/common-spec-v1.1.md) — 画面、機能、論理データ、業務ルール、Phase 1〜3、受け入れ条件
- [実験運用ルール](docs/spec/experiment-operations.md)
- [Phase別ブリーフ、seed、UIテスト契約](docs/spec/README.md)
- [共通Playwright受け入れスイート](tests/acceptance/README.md)

全構成でPostgreSQL 16を使用します。共通化するのは利用者から見える振る舞いと評価条件です。内部API、ルーティング、物理スキーマ、プロセス構成は各技術に任せます。

## Phase

- **Phase 1:** 登録・認証、プロジェクト、Issueの基本機能
- **Phase 2:** 複数ユーザー、プロジェクトメンバー、担当者、コメント、検索、ページネーション
- **Phase 3:** ラベル、状態履歴、通知、複合検索

## 実験の状態と既存ブランチについて

先行作業の実装ブランチは、誤った比較対象の指示に基づいて作られています。特にLaravel GoのGoravel、Laravel RustのLoco、Next.jsと独立Go APIを使った実装は、この実験の正式な比較結果として扱いません。共通のIssue Tracker要件や一部の設計知見は参考にできますが、公式3構成での実装と受け入れ評価は、比較対象を訂正した仕様の合意後に改めて行います。

最新の比較対象と実施可否は、合意済みの共通仕様と実験運用ルールを確認してください。
