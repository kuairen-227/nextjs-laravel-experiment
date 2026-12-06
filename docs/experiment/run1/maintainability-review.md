# Run 1 保守性レビュー（プロトコル §5）

## 前提と限界

- 評価者は親セッション（実装者と同じモデル系統）。実装者セッションとは別だが、独立した評価者ではない。
- 範囲は限定的。全コードは読んでいない。読んだのは、Issue更新・削除ハンドラ、ディレクトリ構成、行数、トランザクションの使い方、各構成の自作テストの有無、子セッションのログ。行数にはフレームワークの雛形を含む。
- 数値の平均は取らず、勝者も決めない。根拠が足りない項目は点数を付けない。

## 規模（`main` `ef7b2f1`、雛形・ロックファイル除く、概算）

| 構成 | 主な言語の行数 | 主要ハンドラの置き場所 | 自作テスト |
|---|---|---|---|
| Laravel Go | Go 2465 / TSX 1075 | `handlers/<リソース>/`（リソース別、最大 `issues.go` 284行） | `tests/feature` の Go テスト3ファイル |
| Laravel Rust | Rust 2139 / TSX 892 | `src/http/handlers/`（リソース別、最大 `issues.rs` 246行） | `tests/phase1〜3.rs` |
| Next.js Go | Go 1827 / TSX 1335 / SQL 98 | `internal/app/`（1パッケージ）。`app/api/**/route.go` は `app.XXX(w, r)` を呼ぶだけの薄いファイル | Playwright の自作テスト（`tests/*.mjs`） |

Phase 2 → Phase 3 の差分（`apps/` のみ、Phase 3 の最終修正前。移行確認スクリプトとテストを含む）: Laravel Go 26ファイル +1301/−70、Laravel Rust 24ファイル +927/−22。Next.js Go はPhaseごとのコミットが `main` に残らないため未算出。

## 項目別

| 観点 | Laravel Go | Laravel Rust | Next.js Go |
|---|---|---|---|
| 読みやすさ・見通し | 4 | 4 | 3 |
| 変更容易性 | 判定不能 | 判定不能 | 判定不能 |
| 整合性・安全性 | 3 | 3 | 3 |
| テスト容易性 | 3 | 3 | 2 |
| 技術への適合 | 4 | 4 | 3 |

### 根拠

- **読みやすさ**
  - Laravel Go: ハンドラがリソースごとのパッケージに分かれ、`FindForUser` → `FindIssue` → 検証 → 更新、という流れが各アクションで揃っている（`handlers/issues/issues.go` の `Update`・`Destroy`）。
  - Laravel Rust: 同様にリソース別で、`Project::find_for` → `Issue::find_in` → `ensure_assignable` が揃っている（`src/http/handlers/issues.rs`）。抽出子（`Authenticated`、`Valid`）で認証と入力検証が型に出ている。
  - Next.js Go: 処理は `internal/app` に集約され、`route.go` が薄い。入口から実装へ1段の間接がある。パッケージが1つで、`issues.go` は370行ありバリデーション・SQL・応答が1関数に混ざる（`updateIssue`）。
- **変更容易性**: 判定不能。Phase 3 の追加で既存機能のどこが変わったかを、Phaseコミット単位で比較できていない（Next.js Goはコミット履歴が残っていない）。上の概算差分は、移行確認スクリプトやテストを含み、変更容易性の根拠としては弱い。
- **整合性・安全性**
  - 3構成とも、Issue更新と状態履歴の記録を同一トランザクションにしている（Laravel Go `db.Transaction`、Laravel Rust `db::transaction`、Next.js Go `tx.Begin`〜`Commit`）。同一状態への更新では履歴を作らない。
  - 3構成ともプロジェクト参加者かの確認を各ハンドラで行っている（`FindForUser`、`find_for`、`memberProject`）。ただし確認は各ハンドラの呼び出しに頼る形で、呼び忘れを構造では防いでいない。
  - 移行は3構成とも既存データを保持した（[migration-check.md](migration-check.md)）。
  - 受け入れ評価で見つかった欠陥は、Laravel Go の `noValidate` 不足とログアウト後の履歴復元（P1-2、P1-7）、Laravel Rust の `noValidate` 不足と記号検索（`%` の扱い）、検索欄の再描画による入力の巻き戻し（P2-1、根本原因は未特定）。
  - 全体として「実用上管理可能」の3とした。削除やコメントでの整合性の網羅的な確認はしていない。
- **テスト容易性**
  - Laravel Go と Laravel Rust は、各言語のテストでHTTP単位の確認ができる構成を持つ。
  - Next.js Go は自作テストがブラウザー経由（Playwright）のみで、ハンドラ単体の確認口が見当たらない（`internal/app` にGoのテストファイルは未確認）。
  - 子セッションの自作テストは、共通スイートの失敗（P1-2、P2-1 等）を事前に検出できなかった。この点は3構成とも同じ。
- **技術への適合**
  - Laravel Go / Rust: 公式の雛形（ルート、Inertia、モデル、検証）に沿って実装している。Laravel Rust は記号検索でフレームワークの検索機能ではなく `strpos` の生SQLを使う（`models/issue.rs`）。
  - Next.js Go: `route.go`（`experimental.goRoutes`）の使い方は薄いラッパーに限られ、実装はアプリ側の通常のGoパッケージに置かれている。この構成の標準的な使い方かは、公式の慣習が未確定のため判断できない。

## 観察（評価外の記録）

- 親の評価環境で、Next.js Go は `make up` 時にGoモジュールキャッシュが空で約9分止まった（環境準備の問題。親が事前取得して解消）。子の環境では別の事象（古いGoツールチェーン）で約5分止まっている（[reflections.md](reflections.md)）。
- Laravel Rust の P2-1 の失敗は、子セッション側では旧実装で再現しなかった。状態管理の堅牢化で解消したが、原因は特定できていない。
