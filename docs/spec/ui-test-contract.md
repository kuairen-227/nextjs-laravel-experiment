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
| 3 | `filter-keyword`, `filter-open` | Phase 3複合検索のキーワード欄と入口（絞り込み項目が最初から表示されていない場合） |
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
- Issue作成・編集、検索・絞り込み、ラベル管理は別画面または同じ画面のどちらでもよい。Issue作成・編集は各 `issue-create` / `issue-edit` 操作からフォームに進めること。検索条件が最初から表示されていない場合は `issue-search-open`、Phase 3の複合検索項目（キーワードを含む）が最初から表示されていない場合は `filter-open` から到達できること。複合検索ではキーワードと各絞り込み条件を同時に指定でき、指定された条件をすべて適用すること。ラベル管理が別画面の場合は `label-management-open` から到達できること。別画面でもプロジェクトのコンテキストを保つこと。
- 通知一覧の入口はナビゲーション等に設け、`notification-open` を付ける。`notification-read` という専用ボタンは要求しない。通知を開く操作で既読化する仕様を満たせばよい。
- 空のプロジェクト一覧では `project-list` と `empty-state` を同時に表示する。`empty-state` は次に可能な操作も案内する。Issue一覧の検索結果が0件の場合にも表示する。
- 削除確認はダイアログでも別画面でもよいが、確定・取消の操作を区別できること。

## 入力部品と操作

- `issue-assignee`、`issue-status`、`filter-status`、`filter-assignee`、`filter-unassigned`、`filter-label` はネイティブselectまたはアクセシブルな同等の選択部品でよい。`filter-keyword` は「キーワード」というアクセシブルな名前を持つテキスト入力欄とし、他の複合検索条件と同時に指定できること。`filter-clear` はキーワードを含むすべての複合検索条件を解除すること。選択状態はPlaywrightから値または選択項目として判定できること。
- 担当者の未割当状態を表現できる。メンバー削除後の未割当確認では、実装がselectであることを前提にせず、未選択状態が利用者とテストから判定可能であること。
- `label-color` はネイティブの `<select>` とし、選択肢の value は合意済み固定パレットの16進色値とする。パレットは次の8色で、この順序・この値とする（表示名は日本語）: `#d73a4a`（赤）、`#e99695`（桃）、`#fbca04`（黄）、`#0e8a16`（緑）、`#1d76db`（青）、`#5319e7`（紫）、`#6a737d`（灰）、`#c5def5`（水色）。サーバーはパレット外の値を拒否する。
- `issue-status` の選択肢の表示名は、状態名そのままの `Open` と `Closed` とする。
- `issue-assignee` と `filter-assignee` の選択肢の表示名は、ユーザー名のみとする（メールアドレスなどを付け足さない）。`filter-unassigned` は「担当者なし」を選ぶ操作（選択肢またはチェックボックス）とし、アクセシブルな名前を「担当者なし」とする。
- `issue-labels` は複数のラベルを付与・解除できる操作部品とする。multiple select の場合は `issue-labels` をその select に付ける。チェックボックス群の場合は `issue-labels` をグループの容器に付け、各チェックボックスのアクセシブルな名前をラベル名とする。保存ボタンを伴う場合は保存完了を画面で確認でき、即時反映の場合は選択後の付与状態を画面で確認できること。
- ラベルの削除とメンバーの削除は、確認操作なしで即時に実行する。削除の確認操作を要求するのはプロジェクトとIssueだけである。
- 状態履歴の各項目は、「変更前の状態 → 変更後の状態」の順で状態名を表示し、変更者名と日時（JST、`YYYY-MM-DD HH:mm`）を含める。項目は新しい順に並べる。
- 通知の各項目は、対象Issueへ移動する操作として表示する。通知に表示する文言（Issueタイトル、コメントの抜粋など）は要求しない。
- 通知を開く操作で既読にする。既読状態は通知一覧でテストから判定できる視覚的・アクセシブルな状態（例: `既読` の表示、`aria-label`、または状態用属性）を持つこと。
- `form-error` は入力エラーまたは拒否理由を画面上で判別できる状態を示す。
- 保存や削除の結果は、遷移前に画面状態（成功した行、更新後の詳細、または明示的な成功表示）から確認できること。

各一覧の項目には `data-testid="project-item"`、`issue-item`、`member-item`、`label-item`、`comment-item`、`notification-item` を使う。各項目から対象の論理IDを `data-id` 属性で取得できるようにする。論理IDや画面URLの形式自体は比較仕様に含めない。
