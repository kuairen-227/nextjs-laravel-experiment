# nextjs-laravel-experiment

## 目的

同じアプリケーション要件を3つの公式技術構成で実装し、構成ごとの開発体験と成果を比較する実験です。特定のアプリケーションを作ること自体ではなく、技術構成の違いが実装に与える影響を調べます。

## 比較する3構成

1. **Laravel Go** — Laravel公式のGo向けフルスタックフレームワーク
2. **Laravel Rust** — Laravel公式のRust向けフルスタックフレームワーク
3. **Next.js Go** — Next.jsアプリ内でGoの`route.go`を使うnative language support

各構成の公式発表:

- [Introducing Laravel Go](https://laravel.com/blog/introducing-laravel-for-go)
- [Introducing Laravel Rust](https://laravel.com/blog/introducing-laravel-for-rust)
- [Native Languages in Next.js](https://nextjs.org/blog/native-languages-in-nextjs)

Laravel Go/RustはLaravel公式の各フレームワークを指します。Next.js Goは、Next.jsのApp RouterにGoルートを置く構成です。公式発表時点でLaravel Go/Rustはbeta、Next.js Goルートはexperimentalです。使用バージョンと制約を実験記録に残します。

## 比較方法

- 全構成に同じアプリケーション要件、seed data、UIテスト契約を渡します。
- PostgreSQL 16を共通条件とし、受け入れ評価には共通Playwrightスイートを使います。
- Phase 1〜2を新規実装、Phase 3を計画的な機能拡張として比較します。
- 実装時間、品質、手戻り、人間の介入、保守性、AI支援との相性を記録します。
- 共通化するのは利用者から見える振る舞いと評価条件です。内部API、ルーティング、物理スキーマ、プロセス構成は各技術に任せます。

## 実験資料

- [共通仕様 v1.0](docs/spec/common-spec-v1.md)
- [Phase別ブリーフ、seed、UIテスト契約](docs/spec/README.md)
- [実験運用ルール](docs/spec/experiment-operations.md)
- [実験管理表と比較実験プロトコル](docs/experiment/README.md)
- [共通Playwright受け入れスイート](tests/acceptance/README.md)
