import { test, expect } from "@playwright/test";
import { choose, openProject, openMembers, openIssueSearch, openIssue, expectIssueSaved, signIn, signOut } from "./support.js";

test("Phase 2: search, pagination, membership, assignment, comments, and isolation", async ({ page }) => {
  await signIn(page, "alice@example.test");

  await openProject(page, "Issue Tracker開発");
  await openIssueSearch(page);
  await page.getByTestId("issue-search").fill("サンプルIssue");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(20);
  await page.getByTestId("issue-page-next").click();
  await expect(page.getByTestId("issue-search")).toHaveValue("サンプルIssue");
  await expect(page.getByTestId("issue-item")).toHaveCount(3);
  await page.getByTestId("issue-search").fill("認証フロー ログイン画面");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(1);
  await expect(page.getByTestId("issue-list")).toContainText("認証フローのログイン画面を作る");
  await expect(page.getByTestId("issue-list")).not.toContainText("認証フローの検索対象を確認する");
  await page.getByTestId("issue-search").fill("NO-MATCH-[");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(0);
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await page.getByTestId("issue-search").fill("サンプルissue");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(20);
  await expect(page.getByTestId("issue-list")).toContainText("サンプルIssue");
  await page.getByTestId("issue-search").fill("サンプルIssue 003");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(1);
  await expect(page.getByTestId("issue-list")).toContainText("サンプルIssue 003");
  await page.getByTestId("issue-search").fill("サンプルIssue");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(20);
  await expect(page.getByTestId("issue-item").first()).toContainText("サンプルIssue 025");

  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await openProject(page, "チーム改善");
  const projectUrl = page.url();
  await openMembers(page);
  await page.getByTestId("member-email").fill("charlie@example.test");
  await page.getByTestId("member-add").click();
  const charlie = page.getByTestId("member-item").filter({ hasText: "Charlie" });
  await expect(charlie).toBeVisible();

  await page.getByTestId("member-email").fill("CHARLIE@example.test");
  await page.getByTestId("member-add").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
  await expect(page.getByTestId("member-item").filter({ hasText: "Charlie" })).toHaveCount(1);

  const ownerRemove = page.getByTestId("member-item").filter({ hasText: "Alice" }).getByTestId("member-remove");
  if (await ownerRemove.isEnabled()) {
    await ownerRemove.click();
    await expect(page.getByTestId("form-error")).toBeVisible();
  }
  await expect(page.getByTestId("member-item").filter({ hasText: "Alice" })).toBeVisible();

  const formerMemberIssue = `Charlie作成Issue-${Date.now()}`;
  await signOut(page);
  await signIn(page, "charlie@example.test");
  await openProject(page, "チーム改善");
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill(formerMemberIssue);
  await page.getByTestId("issue-description").fill("Work remains after membership removal");
  await choose(page, "issue-assignee", "Charlie");
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, formerMemberIssue);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, formerMemberIssue);
  await page.getByTestId("comment-body").fill("Charlieの作成コメント");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Charlieの作成コメント");

  const title = `E2E担当Issue-${Date.now()}`;
  await signOut(page);
  await signIn(page, "alice@example.test");
  await openProject(page, "チーム改善");
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill(title);
  await page.getByTestId("issue-description").fill("Assignment and comment acceptance");
  await choose(page, "issue-assignee", "Charlie");
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, title);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, title);
  const issueUrl = page.url();
  await page.getByTestId("comment-body").fill("Aliceのコメント");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Aliceのコメント");

  await signOut(page);
  await signIn(page, "bob@example.test");
  await expect(page.getByTestId("project-list")).toContainText("チーム改善");
  await expect(page.getByTestId("project-list")).toContainText("Issue Tracker開発");
  await page.goto(projectUrl);
  await expect(page.getByRole("heading", { name: "チーム改善" })).toBeVisible();
  await expect(page.getByTestId("project-edit")).toHaveCount(0);
  await expect(page.getByTestId("project-delete")).toHaveCount(0);
  const memberEntry = page.getByTestId("project-members-open");
  if (await memberEntry.isVisible().catch(() => false)) {
    await openMembers(page);
    await expect(page.getByTestId("member-add")).toHaveCount(0);
    await expect(page.getByTestId("member-remove")).toHaveCount(0);
  } else {
    await expect(page.getByTestId("member-add")).toHaveCount(0);
    await expect(page.getByTestId("member-remove")).toHaveCount(0);
  }
  await page.goto(issueUrl);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByTestId("comment-body").fill("Bobのコメント");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Bobのコメント");

  await signOut(page);
  await signIn(page, "alice@example.test");
  await page.goto(projectUrl);
  await openMembers(page);
  await page.getByTestId("member-item").filter({ hasText: "Charlie" }).getByTestId("member-remove").click();
  await expect(page.getByTestId("member-item").filter({ hasText: "Charlie" })).toHaveCount(0);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, formerMemberIssue);
  await expect(page.getByTestId("issue-detail")).toContainText("元メンバー");
  await expect(page.getByTestId("comment-list")).toContainText("Charlieの作成コメント");
  await expect(page.getByTestId("comment-list")).toContainText("元メンバー");
  await page.goto(issueUrl);
  await expect(page.getByTestId("issue-detail")).toBeVisible();
  await page.getByTestId("issue-edit").click();
  const assignee = page.getByTestId("issue-assignee");
  if (await assignee.evaluate((element) => element.tagName.toLowerCase()) === "select") {
    await expect(assignee).toHaveValue("");
  } else {
    await expect(assignee).toContainText("未割当");
  }

  await signOut(page);
  await signIn(page, "dave@example.test");
  await openProject(page, "別プロジェクト");
  await openIssue(page, "認証フローの検索対象を確認する");
  const otherIssueUrl = page.url();
  await signOut(page);
  await signIn(page, "bob@example.test");
  await page.goto(otherIssueUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
});

test("Phase 2: non-members cannot be assigned; comment does not reorder issues", async ({ page }) => {
  await signIn(page, "alice@example.test");
  await openProject(page, "チーム改善");
  const projectUrl = page.url();

  const suffix = Date.now();
  const first = `順序確認-A-${suffix}`;
  const second = `順序確認-B-${suffix}`;
  for (const title of [first, second]) {
    await page.getByTestId("issue-create").click();
    await page.getByTestId("issue-title").fill(title);
    await page.getByTestId("issue-description").fill("sort order check");
    const assignee = page.getByTestId("issue-assignee");
    if (await assignee.evaluate((element) => element.tagName.toLowerCase()) === "select") {
      await expect(assignee.locator("option")).not.toContainText("Dave");
    } else {
      await expect(page.getByRole("option", { name: "Dave" })).toHaveCount(0);
    }
    await page.getByTestId("issue-save").click();
    await expectIssueSaved(page, title);
    await page.goto(projectUrl);
    await expect(page.getByTestId("project-detail")).toBeVisible();
  }

  const issueItems = page.getByTestId("issue-item");
  await expect(issueItems.first()).toContainText(second);
  await openIssue(page, first);
  await page.getByTestId("issue-edit").click();
  await page.getByTestId("issue-description").fill("edited later so it sorts first");
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("issue-detail")).toContainText("edited later so it sorts first");
  await page.goto(projectUrl);
  await expect(page.getByTestId("issue-item").first()).toContainText(first);
  const orderBefore = await page.getByTestId("issue-item").evaluateAll((items) => items.map((item) => item.getAttribute("data-id")));
  await openIssue(page, second);
  await page.getByTestId("comment-body").fill("comment must not reorder this issue");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("comment must not reorder this issue");
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  const orderAfter = await page.getByTestId("issue-item").evaluateAll((items) => items.map((item) => item.getAttribute("data-id")));
  expect(orderAfter).toEqual(orderBefore);

  await openIssueSearch(page);
  await page.getByTestId("issue-search").fill(first);
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(1);
  await expect(page.getByTestId("issue-list")).toContainText(first);
  await page.getByTestId("issue-search").fill("");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(2);
});
