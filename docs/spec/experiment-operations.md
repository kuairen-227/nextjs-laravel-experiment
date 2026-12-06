# 比較実験 運用ルール（公式対象・全Phase事前開示）

## 比較実験プロトコル

実行条件の固定、計測定義、受け入れ評価、保守性レビュー、結論の範囲は[比較実験プロトコル](../experiment/protocol.md)に従い、Claudeセッション起動前に管理表を記入します。

## 実装開始前に渡す資料

3構成すべてに、合意済み共通仕様、Phase 1〜3の各ブリーフ、全Phase共通シードデータ、全Phase共通UIテスト契約を同時に渡します。Phase間に追加のユーザー承認や仕様PRは挟まず、Phase 1→2→3の順に実装します。

全Phaseを最初から開示するため、Phase 3は未知の変更要求への適応テストではなく、計画的な機能拡張の比較です。

## 比較対象と固定条件

| 構成 | 対象 |
|---|---|
| Laravel Go | Laravel公式のLaravel Goフレームワーク |
| Laravel Rust | Laravel公式のLaravel Rustフレームワーク |
| Next.js Go | Next.jsアプリ内のApp Router Go `route.go`（native language support） |

公式情報:
- [Laravel Go](https://laravel.com/blog/introducing-laravel-for-go)
- [Laravel Rust](https://laravel.com/blog/introducing-laravel-for-rust)
- [Next.js Native Languages](https://nextjs.org/blog/native-languages-in-nextjs)

Laravel GoをGoravel、Laravel RustをLoco等で代用しません。Next.js Goを独立したGo APIサービスに分割しません。各公式技術の利用可能バージョン・依存要件を確認し、使用バージョン、コミット、制約、選定理由を`docs/experiment/<構成>/decisions.md`に記録します。公式機能が利用できない、または共通要件を満たせない場合は、代替技術を独断で採用せず、作業を止めて親セッションへ質問します。

Laravel Go/Rustは公式発表時点でbeta、Next.jsのGoルートはexperimentalです。実験で用いる時点の状態も記録します。

すべてPostgreSQL 16を使用し、データベースとポートは構成ごとに分離します。アプリの画面・業務ルール・受け入れ条件は同一にします。内部API、URL/ルーティング、プロセス配置、物理DBスキーマは共通化しません。

## 共通の評価入口

各実装は評価側から共通に呼べるターゲットを提供します。内部コマンドは実装ごとに異なってよいものとします。

- `make up`: アプリと依存サービスを起動
- `make down`: 起動したサービスを停止
- `make reset PHASE=n`: DBを初期化し、該当Phaseの共通fixtureを投入
- `make test PHASE=n`: 当該Phaseまでの受け入れ確認を実行

ポート割当は実験管理表に記録します。共通受け入れ合否は評価側のPlaywrightスイートで決め、実装者の自己申告テストは参考値として別記録します。

実験管理表は [docs/experiment/README.md](../experiment/README.md) に置きます。各構成の実装開始前に公式製品のバージョン・必要ツールチェーン・PostgreSQL 16接続を使い捨ての作業場所で事前確認し、結果と所要時間を記録します。事前確認時間はPhase 1+2／Phase 3の実装時間に含めず、確認用のコードや生成物を実験実装へ持ち込みません。

Phase 3ではPhase 2の受け入れが完了したDBにスキーマ変更を適用し、既存データが保持されることを確認します。この確認では `make reset PHASE=3` を行いません。Phase 3 fixtureへのリセットは既存DBからの移行を検証しないためです。

## 比較・計測

- Phase 1+2は新規開発比較、Phase 3は計画的な機能拡張として別集計します。
- 各Phaseは受け入れ条件の合格で完了。評価後の修正・再評価は最大2回とし、未合格の場合は未達として記録します。
- 同じモデル、同じ指示、同等の権限、同じ共通資料・fixture・Playwright手順を使います。
- 記録: 開始・終了、実時間、可能ならAI作業時間と待ち時間、取得可能ならトークン、人間の指示・確認・修正・回答、受け入れ合否、不具合と修正回数。
- 保守性・AIとの相性は共通ルーブリックで評価します。画面から判定できない要件はコードレビューまたはDB確認で評価します。
- 各構成は独立した作業場所で実装し、別構成のコードを流用しません。
