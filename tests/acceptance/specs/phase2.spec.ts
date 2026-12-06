import { test, expect } from "@playwright/test";
import {
  addMember,
  choose,
  createIssue,
  createProject,
  expectFormError,
  expectIssueSaved,
  expectNoAssigneeOption,
  expectUnassigned,
  expectUnavailable,
  itemIds,
  openIssue,
  openIssueSearch,
  openMembers,
  openProject,
  removeMember,
  signIn,
  signOut,
} from "./support.js";

// 各テストは独立しており、検索・ページネーションを除き、新規作成したプロジェクトだけを使う。
// 共通仕様 8.2 の項目との対応をテスト名の接頭辞（P2-n）で示す。

async function search(page: import("@playwright/test").Page, query: string) {
  await page.getByTestId("issue-search").fill(query);
  await page.getByTestId("issue-search-submit").click();
  // 通信が落ち着くまで待つ。前の検索が処理中のまま次の検索語を入力すると、古い結果が後から表示を上書きしうる。
  await page.waitForLoadState("networkidle");
}

test("P2-1 検索とページネーション: AND・大文字小文字・記号・説明文・0件・1ページ20件・条件の維持", async ({ page }) => {
  const items = page.getByTestId("issue-item");
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");
  await openIssueSearch(page);

  await search(page, "サンプルIssue");
  await expect(items).toHaveCount(20);
  const firstPage = await itemIds(page, "issue-item");
  await page.getByTestId("issue-page-next").click();
  await expect(items).toHaveCount(3);
  await expect(page.getByTestId("issue-search")).toHaveValue("サンプルIssue");
  const secondPage = await itemIds(page, "issue-item");
  // 並び順の具体的な内容は実装に任せ、ページ間で重複・欠落がないことだけを確認する。
  expect(new Set([...firstPage, ...secondPage]).size).toBe(23);
  await page.getByTestId("issue-page-previous").click();
  await expect(items).toHaveCount(20);
  expect(await itemIds(page, "issue-item")).toEqual(firstPage);

  // 複数語はAND。両方の語を含むIssueだけが残る。
  await search(page, "認証フロー ログイン画面");
  await expect(items).toHaveCount(1);
  await expect(page.getByTestId("issue-list")).toContainText("認証フローのログイン画面を作る");

  // 別Project側には検索語の両方に一致するIssueがある。Daveでは見え、AliceのProject検索では見えない。
  await signOut(page);
  await signIn(page, "dave@example.test");
  await openProject(page, "別プロジェクト");
  await openIssueSearch(page);
  await search(page, "認証フロー 同じ検索語");
  await expect(items).toHaveCount(1);
  await expect(page.getByTestId("issue-list")).toContainText("認証フローの検索対象を確認する");

  await signOut(page);
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");
  await openIssueSearch(page);
  await search(page, "認証フロー 同じ検索語");
  await expect(items).toHaveCount(0);
  await expect(page.getByTestId("empty-state")).toBeVisible();

  // 説明文も検索対象。大文字小文字は区別しない。
  await search(page, "比較用データ 003");
  await expect(items).toHaveCount(1);
  await expect(page.getByTestId("issue-list")).toContainText("サンプルIssue 003");
  await search(page, "サンプルissue 003");
  await expect(items).toHaveCount(1);

  // 記号は検索文字として扱う（ワイルドカードにならない）。0件では空状態を表示する。
  await search(page, "%");
  await expect(items).toHaveCount(0);
  await expect(page.getByTestId("empty-state")).toBeVisible();
  await search(page, "NO-MATCH-[");
  await expect(items).toHaveCount(0);
  await expect(page.getByTestId("empty-state")).toBeVisible();

  // 空の検索語は絞り込みなし。
  await search(page, "");
  await expect(items).toHaveCount(20);
});

test("P2-2 メンバー管理: 追加・重複と未登録の拒否・オーナー保護・削除", async ({ page }) => {
  await signIn(page, "alice@example.test");
  await createProject(page, `E2Eメンバー-${Date.now()}`);
  await openMembers(page);
  const charlie = page.getByTestId("member-item").filter({ hasText: "Charlie" });
  const alice = page.getByTestId("member-item").filter({ hasText: "Alice" });
  await expect(alice).toBeVisible();

  await addMember(page, "unknown-user@example.test");
  await expectFormError(page);
  await expect(page.getByTestId("member-item")).toHaveCount(1);

  await addMember(page, "charlie@example.test");
  await expect(charlie).toBeVisible();
  await addMember(page, "CHARLIE@example.test");
  await expectFormError(page);
  await expect(charlie).toHaveCount(1);

  // オーナーを外せない。削除操作を出さない実装も許容する。
  const ownerRemove = alice.getByTestId("member-remove");
  if ((await ownerRemove.count()) > 0 && (await ownerRemove.first().isEnabled())) {
    await ownerRemove.first().click();
    await expectFormError(page);
  }
  await expect(alice).toBeVisible();

  await removeMember(page, "Charlie");
  await expect(charlie).toHaveCount(0);
});

test("P2-3 権限: 一般メンバーはメンバー管理・プロジェクトの編集と削除ができない", async ({ page }) => {
  const name = `E2E権限-${Date.now()}`;
  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, name);
  await openMembers(page);
  await addMember(page, "bob@example.test");
  await expect(page.getByTestId("member-item").filter({ hasText: "Bob" })).toBeVisible();

  await signOut(page);
  await signIn(page, "bob@example.test");
  await expect(page.getByTestId("project-list")).toContainText(name);
  await page.goto(projectUrl);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expectUnavailable(page, "project-edit");
  await expectUnavailable(page, "project-delete");
  if (await page.getByTestId("project-members-open").isVisible().catch(() => false)) {
    await openMembers(page);
  }
  await expectUnavailable(page, "member-add");
  await expectUnavailable(page, "member-remove");
});

test("P2-4 担当者・コメント・脱退: 選択肢は参加者のみ、脱退後も作成物は残り、担当は未割当に戻り、アクセスを失う", async ({ page }) => {
  const suffix = Date.now();
  const name = `E2Eチーム-${suffix}`;
  const aliceIssue = `Alice担当Issue-${suffix}`;
  const charlieIssue = `Charlie作成Issue-${suffix}`;

  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, name);
  await openMembers(page);
  await addMember(page, "charlie@example.test");
  await expect(page.getByTestId("member-item").filter({ hasText: "Charlie" })).toBeVisible();
  await addMember(page, "bob@example.test");
  await expect(page.getByTestId("member-item").filter({ hasText: "Bob" })).toBeVisible();
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();

  // 担当者に選べるのは参加者だけ（非参加のDaveは選べない）。
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill(aliceIssue);
  await page.getByTestId("issue-description").fill("Assignment acceptance");
  await expectNoAssigneeOption(page, "Dave");
  await choose(page, "issue-assignee", "Charlie");
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, aliceIssue);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, aliceIssue);
  const aliceIssueUrl = page.url();
  await page.getByTestId("comment-body").fill("Aliceのコメント");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Aliceのコメント");

  // メンバーも作成・コメントできる。
  await signOut(page);
  await signIn(page, "charlie@example.test");
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await createIssue(page, projectUrl, charlieIssue, { assignee: "Charlie" });
  await openIssue(page, charlieIssue);
  await page.getByTestId("comment-body").fill("Charlieの作成コメント");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Charlieの作成コメント");

  await signOut(page);
  await signIn(page, "bob@example.test");
  await page.goto(aliceIssueUrl);
  await expect(page.getByRole("heading", { name: aliceIssue })).toBeVisible();
  await expect(page.getByTestId("comment-list")).toContainText("Aliceのコメント");
  await page.getByTestId("comment-body").fill("Bobのコメント");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Bobのコメント");

  // 脱退: 作成物は残り「元メンバー」と表示され、担当中のIssueは未割当に戻る。
  await signOut(page);
  await signIn(page, "alice@example.test");
  await page.goto(projectUrl);
  await openMembers(page);
  await removeMember(page, "Charlie");
  await expect(page.getByTestId("member-item").filter({ hasText: "Charlie" })).toHaveCount(0);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, charlieIssue);
  await expect(page.getByTestId("issue-detail")).toContainText("元メンバー");
  await expect(page.getByTestId("comment-list")).toContainText("Charlieの作成コメント");
  await expect(page.getByTestId("comment-list")).toContainText("元メンバー");
  await page.goto(aliceIssueUrl);
  await expect(page.getByTestId("issue-detail")).toBeVisible();
  await page.getByTestId("issue-edit").click();
  await expectUnassigned(page);

  // 脱退したユーザーは、そのプロジェクトにアクセスできない。
  await signOut(page);
  await signIn(page, "charlie@example.test");
  await expect(page.getByTestId("project-list")).not.toContainText(name);
  await page.goto(projectUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
});

test("P2-5 プロジェクト境界: 別プロジェクトのIssueは参加者以外に見えない", async ({ page }) => {
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");
  const mainUrl = page.url();

  await signOut(page);
  await signIn(page, "dave@example.test");
  await openProject(page, "別プロジェクト");
  await openIssue(page, "認証フローの検索対象を確認する");
  const otherIssueUrl = page.url();
  await page.goto(mainUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();

  // 契約は「見つかりません」画面にlogout-buttonがあることを求めない。通常画面へ戻ってからログアウトする。
  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await signOut(page);
  await signIn(page, "bob@example.test");
  await page.goto(otherIssueUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
});

test("P2-6 並び順: 更新で先頭に来る。コメントでは並びが変わらない", async ({ page }) => {
  const suffix = Date.now();
  const first = `順序確認-A-${suffix}`;
  const second = `順序確認-B-${suffix}`;
  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, `E2E並び-${suffix}`);
  await createIssue(page, projectUrl, first);
  await createIssue(page, projectUrl, second);

  const items = page.getByTestId("issue-item");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText(second);

  await openIssue(page, first);
  await page.getByTestId("issue-edit").click();
  await page.getByTestId("issue-description").fill("edited later so it sorts first");
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("issue-save")).toBeHidden();
  await expect(page.getByTestId("issue-detail")).toContainText("edited later so it sorts first");
  await page.goto(projectUrl);
  await expect(items.first()).toContainText(first);
  const orderBefore = await itemIds(page, "issue-item");

  await openIssue(page, second);
  await page.getByTestId("comment-body").fill("comment must not reorder this issue");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("comment must not reorder this issue");
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await expect(items).toHaveCount(2);
  expect(await itemIds(page, "issue-item")).toEqual(orderBefore);
});
test("P2-7 検索: コメント本文だけにある語は検索結果に含めない", async ({ page }) => {
  const suffix = Date.now();
  const projectName = `E2Eコメント検索-${suffix}`;
  const title = `通常の検索対象-${suffix}`;
  const commentOnly = `comment-only-token-${suffix}`;

  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, projectName);
  await createIssue(page, projectUrl, title, { description: "説明にも検索語は含めない" });
  await openIssue(page, title);
  await page.getByTestId("comment-body").fill(commentOnly);
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText(commentOnly);

  await page.goto(projectUrl);
  await openIssueSearch(page);
  await search(page, commentOnly);
  await expect(page.getByTestId("issue-item")).toHaveCount(0);
  await expect(page.getByTestId("empty-state")).toBeVisible();
});
