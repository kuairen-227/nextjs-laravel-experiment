import { test, expect } from "@playwright/test";
import { choose, openProject, openIssue, signIn, signOut } from "./support.js";

test("Phase 2: membership, assignment, comments, pagination, search, and isolation", async ({ page }) => {
  await signIn(page, "alice@example.test");

  await openProject(page, "Issue Tracker開発");
  await page.getByTestId("issue-search").fill("サンプルIssue");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(20);
  await page.getByTestId("issue-page-next").click();
  await expect(page.getByTestId("issue-search")).toHaveValue("サンプルIssue");
  await expect(page.getByTestId("issue-item")).toHaveCount(3);
  await page.getByTestId("issue-search").fill("認証フロー");
  await page.getByTestId("issue-search-submit").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(2);
  await expect(page.getByTestId("issue-list")).not.toContainText("別プロジェクト");

  await openProject(page, "チーム改善");
  const projectUrl = page.url();
  await page.getByTestId("member-email").fill("charlie@example.test");
  await page.getByTestId("member-add").click();
  const charlie = page.getByTestId("member-item").filter({ hasText: "Charlie" });
  await expect(charlie).toBeVisible();
  await page.getByTestId("member-email").fill("unknown@example.test");
  await page.getByTestId("member-add").click();
  await expect(page.getByTestId("form-error")).toBeVisible();

  const title = `E2E担当Issue-${Date.now()}`;
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill(title);
  await page.getByTestId("issue-description").fill("Assignment and comment acceptance");
  await choose(page, "issue-assignee", "Charlie");
  await page.getByTestId("issue-save").click();
  await page.goto(projectUrl);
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
  await page.goto(issueUrl);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByTestId("comment-body").fill("Bobのコメント");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Bobのコメント");

  await signOut(page);
  await signIn(page, "alice@example.test");
  await page.goto(projectUrl);
  await expect(page.getByTestId("member-list")).toBeVisible();
  await page.getByTestId("member-item").filter({ hasText: "Charlie" }).getByTestId("member-remove").click();
  await page.goto(issueUrl);
  await page.getByTestId("issue-edit").click();
  await expect(page.getByTestId("issue-assignee")).toHaveValue("");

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
