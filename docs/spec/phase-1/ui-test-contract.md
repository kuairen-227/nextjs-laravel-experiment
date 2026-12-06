# Phase 1 共通UIテスト契約

- 表示言語は日本語。評価にはPlaywrightと最新Chromiumを使用します。
- 見た目、HTML構造、内部API、URLルートは共通化しません。
- 操作はまずアクセシブルなロール・日本語名を使い、必要時に下表の `data-testid` を利用します。
- フォーム項目には表示ラベルを付け、キーボード操作できるようにします。

| `data-testid` | 対象 |
|---|---|
| `register-name`, `register-email`, `register-password`, `register-submit` | 登録 |
| `login-email`, `login-password`, `login-submit`, `logout-button` | 認証 |
| `project-list`, `project-create`, `project-name`, `project-description`, `project-save`, `project-edit` | Project一覧・作成・編集 |
| `project-delete`, `project-delete-confirm`, `project-delete-cancel` | Project削除確認 |
| `issue-list`, `issue-create`, `issue-title`, `issue-description`, `issue-status`, `issue-save`, `issue-edit` | Issue一覧・作成・編集 |
| `issue-delete`, `issue-delete-confirm`, `issue-delete-cancel` | Issue削除確認 |
| `form-error`, `empty-state`, `not-found` | 共通状態表示 |

一覧項目には `project-item` または `issue-item` を使い、論理IDを `data-id` 属性で取得可能にします。論理IDやURLの形式そのものは共通化しません。
