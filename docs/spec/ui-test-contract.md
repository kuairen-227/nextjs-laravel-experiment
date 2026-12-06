# 共通UI識別子（Playwright契約）

- UI表示言語: 日本語
- 自動評価: Playwright + 最新Chromium
- 以下の `data-testid` 値は3構成で同一にする。見た目、HTML構造、URL、内部APIは共通化しない。
- 表示ラベルとボタン名は日本語で、フォーム要素はアクセシブルな名前を持たせる。自動テストは優先してアクセシブルなロール・名前で操作し、安定しない場合にこの属性を使う。

| Phase | `data-testid` | 対象 |
|---|---|---|
| 1 | `register-name`, `register-email`, `register-password`, `register-submit` | 登録フォーム |
| 1 | `login-email`, `login-password`, `login-submit`, `logout-button` | 認証操作 |
| 1 | `project-list`, `project-create`, `project-name`, `project-description`, `project-save`, `project-edit`, `project-delete`, `project-delete-confirm`, `project-delete-cancel` | プロジェクト一覧・作成・編集・削除 |
| 1 | `issue-list`, `issue-create`, `issue-title`, `issue-description`, `issue-status`, `issue-save`, `issue-edit`, `issue-delete`, `issue-delete-confirm`, `issue-delete-cancel` | Issue一覧・編集操作 |
| 1 | `form-error`, `empty-state`, `not-found` | 共通状態表示 |
| 2 | `member-list`, `member-email`, `member-add`, `member-remove` | メンバー管理 |
| 2 | `issue-assignee`, `issue-search`, `issue-search-submit`, `issue-pagination`, `issue-page-next`, `issue-page-previous` | 担当・検索・ページ移動 |
| 2 | `comment-list`, `comment-body`, `comment-submit` | コメント |
| 3 | `label-list`, `label-name`, `label-color`, `label-create`, `label-delete`, `issue-labels` | ラベル管理・Issueラベル |
| 3 | `status-history` | 状態履歴 |
| 3 | `notification-list`, `notification-item`, `notification-read` | 通知一覧・既読 |
| 3 | `filter-status`, `filter-assignee`, `filter-unassigned`, `filter-label`, `filter-apply`, `filter-clear` | 複合検索 |

削除確認はダイアログでも別画面でもよいが、確定・取消の操作を区別できること。各一覧のアイテム識別子は `data-testid="project-item"`、`issue-item`、`member-item`、`comment-item`、`notification-item` を使い、対象の論理IDを `data-id` 属性で取得できるようにする。論理IDや画面URLの形式自体は比較仕様に含めない。

