import { test, expect } from "@playwright/test";
import { openProject, openIssue, signIn, signOut } from "./support.js";

test("Phase 3: labels, history, notifications, and combined filters", async ({ page }) => {
  const labelName = `e2e-label-${Date.now()}`;
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");

  await page.getByTestId("label-name").fill(labelName);
  await page.getByTestId("label-create").click();
  await expect(page.getByTestId("label-list")).toContainText(labelName);

  await openIssue(page, "認証フローのログイン画面を作る");
  const labels = page.getByTestId("issue-labels");
  await labels.click();
  await page.getByRole("option", { name: labelName }).click();

  await page.getByTestId("issue-edit").click();
  await page.getByTestId("issue-status").selectOption("Closed");
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("status-history")).toContainText("Open");
  await expect(page.getByTestId("status-history")).toContainText("Closed");

  await page.getByTestId("comment-body").fill("Phase 3 notification test");
  await page.getByTestId("comment-submit").click();

  await signOut(page);
  await signIn(page, "bob@example.test");
  const notificationLink = page.getByRole("link", { name: /通知/ }).or(
    page.getByRole("button", { name: /通知/ }),
  ).first();
  await notificationLink.click();
  const notification = page.getByTestId("notification-item").filter({ hasText: "Phase 3 notification test" });
  await expect(notification).toBeVisible();
  await notification.getByTestId("notification-read").click();

  await signOut(page);
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");
  await page.getByTestId("filter-status").selectOption("Closed");
  await page.getByTestId("filter-assignee").selectOption({ label: "Bob" });
  await page.getByTestId("filter-label").selectOption({ label: labelName });
  await page.getByTestId("filter-apply").click();
  await expect(page.getByTestId("issue-item").filter({ hasText: "認証フローのログイン画面を作る" })).toBeVisible();
});
