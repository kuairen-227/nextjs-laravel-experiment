# 共通UI識別子（Playwright契約）

- UI表示言語: 日本語
- 自動評価: Playwright + 評価環境に導入済みのChromium
- 以下の `data-testid` 値は3構成で同一にする。見た目、HTML構造、URL、内部APIは共通化しない。
- 表示ラベルとボタン名は日本語で、フォーム要素はアクセシブルな名前を持たせる。自動テストは優先してアクセシブルなロール・名前で操作し、安定しない場合にこの属性を使う。
- テストIDは対象要素そのものに付け、画面内で一意にする。リスト内の繰り返し要素には各行の要素へIDを付ける。

| Phase | `data-testid` | 対象 |
|---|---|---|
| 共通 | `register-open`, `login-open` | 未ログイン時の登録・ログイン入口。フォームがすでに表示されている場合は省略できる |
| 1 | `register-name`, `register-email`, `register-password`, `register-submit` | 登録フォーム |
| 1 | `login-email`, `login-password`, `login-submit`, `logout-button` | 認証操作 |
| 1 | `project-list`, `project-item`, `project-detail`, `project-create`, `project-name`, `project-description`, `project-save`, `project-edit`, `project-delete`, `project-delete-confirm`, `project-delete-cancel` | プロジェクト一覧・作成・編集・削除 |
| 1 | `issue-list`, `issue-item`, `issue-detail`, `issue-create`, `issue-title`, `issue-description`, `issue-status`, `issue-save`, `issue-edit`, `issue-delete`, `issue-delete-confirm`, `issue-delete-cancel` | Issue一覧・作成・編集・削除 |
| 1 | `form-error`, `empty-state`, `not-found` | 共通状態表示 |
| 2 | `project-members-open`, `member-list`, `member-email`, `member-add`, `member-item`, `member-remove` | プロジェクトメンバー管理への入口と操作 |
| 2 | `issue-assignee`, `issue-search-open`, `issue-search`, `issue-search-submit`, `issue-pagination`, `issue-page-next`, `issue-page-previous` | 担当・検索・ページ移動 |
| 3 | `filter-open` | Phase 3複合検索への入口（絞り込み項目が最初から表示されていない場合） |
| 3 | `label-management-open` | ラベル管理への入口（ラベル操作が最初から表示されていない場合） |
| 2 | `comment-list`, `comment-body`, `comment-submit` | コメント |
| 3 | `label-list`, `label-item`, `label-name`, `label-color`, `label-create`, `label-delete`, `issue-labels` | ラベル管理・Issueラベル |
| 3 | `status-history`, `status-history-item` | 状態履歴 |
| 3 | `notification-open`, `notification-list`, `notification-item` | 通知一覧と各通知 |
| 3 | `filter-status`, `filter-assignee`, `filter-unassigned`, `filter-label`, `filter-apply`, `filter-clear` | 複合検索 |

## 画面と遷移の約束

- `/` は未ログイン時に登録・ログインへの入口を提供し、ログイン後は参加プロジェクト一覧を表示する。ログイン・登録フォームを最初から表示してもよいが、その場合は入口IDを省略できる。
- `project-list` にある各 `project-item` を操作すると、そのプロジェクトの詳細とIssue一覧が表示される。`project-detail` は詳細画面に表示する。
- 各 `issue-item` を操作するとIssue詳細が表示され、`issue-detail` は詳細画面に表示する。
- プロジェクト名とIssueタイトルは、それぞれの詳細画面で見出しとして表示する。
- メンバー管理がプロジェクト詳細とは別画面の場合、`project-members-open` から到達できる。ログインユーザーが管理できない場合も、オーナー専用の入口を表示しないか、アクセス不可を明示する。
- Issue作成・編集、検索・絞り込み、ラベル管理は別画面または同じ画面のどちらでもよい。Issue作成・編集は各 `issue-create` / `issue-edit` 操作からフォームに進めること。検索条件が最初から表示されていない場合は `issue-search-open`、Phase 3の絞り込みが最初から表示されていない場合は `filter-open` から到達できること。ラベル管理が別画面の場合は `label-management-open` から到達できること。別画面でもプロジェクトのコンテキストを保つこと。
- 通知一覧の入口はナビゲーション等に設け、`notification-open` を付ける。`notification-read` という専用ボタンは要求しない。通知を開く操作で既読化する仕様を満たせばよい。
- 空のプロジェクト一覧では `project-list` と `empty-state` を同時に表示する。`empty-state` は次に可能な操作も案内する。Issue一覧の検索結果が0件の場合にも表示する。
- 削除確認はダイアログでも別画面でもよいが、確定・取消の操作を区別できること。

## 入力部品と操作

- `issue-assignee`、`issue-status`、`filter-status`、`filter-assignee`、`filter-unassigned`、`filter-label` はネイティブselectまたはアクセシブルな同等の選択部品でよい。選択状態はPlaywrightから値または選択項目として判定できること。
- 担当者の未割当状態を表現できる。メンバー削除後の未割当確認では、実装がselectであることを前提にせず、未選択状態が利用者とテストから判定可能であること。
- `label-color` は、合意済みの固定パレットを選べるネイティブselectまたは同等のアクセシブルな選択部品とする。選択値はパレットの16進色値とする。ラベル作成時にテストが色を選択できること。
- `label-color` はネイティブのselectとし、選択肢のvalueは合意済み固定パレットの16進色値（#RRGGBB）とする。
- `issue-labels` は複数のラベルを付与・解除できる操作部品（multiple selectまたは複数チェックボックス）である。保存ボタンを伴う場合は保存完了を画面で確認でき、即時反映の場合は選択後の付与状態を画面で確認できること。
- 通知を開く操作で既読にする。既読状態は通知一覧でテストから判定できる視覚的・アクセシブルな状態（例: `既読` の表示、`aria-label`、または状態用属性）を持つこと。
- `form-error` は入力エラーまたは拒否理由を画面上で判別できる状態を示す。
- 保存や削除の結果は、遷移前に画面状態（成功した行、更新後の詳細、または明示的な成功表示）から確認できること。

各一覧の項目には `data-testid="project-item"`、`issue-item`、`member-item`、`label-item`、`comment-item`、`notification-item` を使う。各項目から対象の論理IDを `data-id` 属性で取得できるようにする。論理IDや画面URLの形式自体は比較仕様に含めない。
