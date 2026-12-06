# 比較実験管理表

実験条件・計測・評価の詳細は[比較実験プロトコル](protocol.md)を参照する。

この表は、各構成の作業開始前に親セッションが記入し、各Phase完了時と実験終了時に更新する。未確認の値は推測せず「未確認」と記載する。

| 構成 | 公式製品・バージョン／コミット | 実装ブランチ・開始時main SHA | Go／Rust／Node.js等のバージョン | アプリ／DBポート | Composeプロジェクト／DB名 | 事前確認 | Phase 1+2計測 | Phase 3計測 | Phase 3移行確認 | 受け入れ結果 |
|---|---|---|---|---|---|---|---|---|---|---|
| Laravel Go | Laravel Go v0.2.0（tag、commit `c4f6c763d9d013675c29e98d889e62d1be1d26ab`、`go.laravel.com v0.2.0`）。Laravel CLI 0.5.1（インストール成功）。beta | `exp/laravel-go/run1` / `3ea189b7bb55e4c1849797e2c34b6e75774518caf0ee42bae08bcd5231292a57` | Go 1.27.4（GOTOOLCHAIN）、Node 22.23.5、npm 10.9.9 | 8101 / 54101 | `exp-laravel-go` / `laravel_go` | 完了（制約あり）: `laravel new --go` はプロキシ403で失敗＝公式CLIでの生成確認は未完了。`git archive` でv0.2.0を展開し、key:generate・npm・build・migrate・serve・PG16接続を確認（12:41:48Z〜12:43:25Z）。詳細は [preflight.md](run1/preflight.md) | 未実施 | 未実施 | OK（親が `main` ef7b2f1 で再実行）。詳細は [migration-check.md](run1/migration-check.md) | 最終 7/7・14/14・18/18（初回 P3 14/18、スイート f8ab920）。詳細は [acceptance-results.md](run1/acceptance-results.md) |
| Laravel Rust | Laravel Rust v0.2.0（tag、commit `46f28287150d7de2e8f39238d78473f697d6ed86`、crate `laravel-rust 0.2.0`）。Laravel CLI 0.5.1（インストール成功）。beta | `exp/laravel-rust/run1` / `3ea189b7bb55e4c1849797e2c34b6e75774518caf0ee42bae08bcd5231292a57` | Rust 1.100.1（rustup）、Node 22.23.5、npm 10.9.9 | 8102 / 54102 | `exp-laravel-rust` / `laravel_rust` | 完了（制約あり）: `laravel new --rust` はプロキシ403で失敗＝公式CLIでの生成確認は未完了。`git archive` でv0.2.0を展開し、key:generate・npm・build・migrate・serve・PG16接続を確認（12:43:28Z〜12:45:40Z）。詳細は [preflight.md](run1/preflight.md) | 未実施 | 未実施 | OK（親が `main` ef7b2f1 で再実行）。詳細は [migration-check.md](run1/migration-check.md) | 最終 7/7・14/14・18/18（初回 P3 14/18、スイート f8ab920）。詳細は [acceptance-results.md](run1/acceptance-results.md) |
| Next.js Go | Next.js 16.5.0（`experimental.goRoutes`）。experimental | `exp/nextjs-go/run1` / `3ea189b7bb55e4c1849797e2c34b6e75774518caf0ee42bae08bcd5231292a57` | Go 1.27.4（GOTOOLCHAIN）、Node 22.23.5、npm 10.9.9 | 8103 / 54103 | `exp-nextjs-go` / `nextjs_go` | 完了（制約あり）: route.goのビルド・`next start` 動作を確認（Go 1.24.7: 11:52:31Z〜11:53:18Z、Go 1.27.4: 12:46:47Z〜12:47:15Z）。`--experimental-new-server` は16.5.0にSwitchyardバイナリが無く不可。アプリからのPG16接続は未確認（PG16コンテナの起動は確認）。詳細は [preflight.md](run1/preflight.md) | 未実施 | 未実施 | OK（親が `main` ef7b2f1 で再実行）。詳細は [migration-check.md](run1/migration-check.md) | 最終 7/7・14/14・18/18（初回 P3 17/18、スイート f8ab920）。詳細は [acceptance-results.md](run1/acceptance-results.md) |

## 事前確認（計測対象外）

実装開始前に、各公式製品を使えることと評価環境の基本接続を確認する。確認の開始・終了時刻と結果は記録するが、Phase 1+2／Phase 3の実装時間には含めない。

1. 実験に使う公式製品とバージョン、必要な言語ツールチェーン、依存条件を確認する。
2. 実験ブランチとは分けた使い捨ての作業場所で、公式製品の最小構成を生成・起動またはビルドし、対象機能が使えることを確かめる。Next.js Goでは同一Next.jsアプリ内のGo route.go が対象。
3. PostgreSQL 16へ接続できることを確認する。アプリごとに分離するポート、Composeプロジェクト名、DB名を割り当てる。
4. 確認したバージョン、公式資料、制約、結果、所要時間を上表と各構成の decisions.md に記録する。
5. 事前確認用のコードや生成物は実験実装へ持ち込まない。公式機能を使えない、または共通要件を満たせない場合は、別技術で代用せず親セッションへ質問する。

## 計測の記録

各構成の記録には、Phaseごとの開始・終了時刻と実時間、可能な場合のAI作業時間と待ち時間、取得可能なトークン量、親からの質問・回答・追加指示、修正・再評価回数、受け入れ結果を含める。開始時点のmain SHAと作業ブランチも記録し、共通仕様やテストの変更がある場合は、各構成が参照したコミットを明記する。

## Phase 3のDB移行確認

Phase 2の受け入れが終わったDBを使い、Phase 3のスキーマ変更を適用する。ここでは make reset PHASE=3 を実行しない。このコマンドはPhase 3 fixtureをロードするため、既存DBからの移行確認にはならない。

移行前後で、Phase 2までに存在するユーザー、プロジェクト、メンバーシップ、Issue、担当者、コメントとその関連が保持されることを確認する。Phase 3で追加されるラベル・履歴・通知機能の保存領域が利用可能であることも確認する。既存Issueには状態履歴を遡及生成しない。確認方法と結果、対象コミット、エラーや修正を記録する。各実装のコマンドやDB操作方法はその構成固有の手順とする。

Run 1 の最終報告: [final-report.md](run1/final-report.md)、保守性レビュー: [maintainability-review.md](run1/maintainability-review.md)
子セッションの振り返りと考察（定性的な補足）: [reflections.md](run1/reflections.md)
