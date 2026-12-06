# Run 1 Phase 3 DB移行確認（親セッション再実行）

Phase 2 完了コミットで作ったDB（Phase 2 fixture＋追加コメント）に、Phase 3 のマイグレーションだけを適用し、既存データの保持を確認する。`make reset PHASE=3` は使わない。Phase 3 fixtureへのリセットによる回帰評価（[acceptance-results.md](acceptance-results.md)）とは別の結果。

実行条件: `main` `ef7b2f1`（#14マージ後）、各構成の `make migrate-check`、2026-12-06 15:13〜15:14Z。

| 構成 | 結果 | 保持確認 | Phase 3保存領域 | Phase 3機能の利用 |
|---|---|---|---|---|
| Laravel Go | OK（exit 0） | users 4 / projects 3 / members 6 / issues 26 / comments 3 の件数と内容ハッシュが移行前後で一致 | labels・issue_labels・状態履歴・notifications が存在し0行（履歴の遡及生成なし） | ラベル付与・状態履歴1件・担当者宛て通知1件 |
| Laravel Rust | OK（exit 0） | users・projects・memberships・issues・担当者・comments が移行前後で一致（diffなし） | status_changes・labels・notifications が0件 | 書き込み可（トランザクション内で挿入し ROLLBACK） |
| Next.js Go | OK（exit 0） | 全テーブルのハッシュと代表値が一致 | issue_status_history・labels・notifications が空 | アプリ経由でラベル作成・付与・複合検索、状態履歴1件、通知1件・既読化 |

## 限界

- スクリプトは各子セッションが作成したもので、親は再実行しただけ。検証観点の独立設計ではない。確認内容は各スクリプトの比較範囲（表の保持確認欄）に限る。
- 3構成の確認方法は同一ではない（Laravel Rustは書き込み可否の確認のみで、機能の利用は行わない）。
- Next.js Goの [4] で「issues=25」と出るのは、スナップショットの26件と異なる。ログインユーザーに見えるIssue数のためと推測するが、原因は未確認。
