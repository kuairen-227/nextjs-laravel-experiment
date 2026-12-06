import { test, expect } from "@playwright/test";
import { choose, openProject, openIssueFilters, openLabelManagement, openIssue, expectIssueSaved, signIn, signOut } from "./support.js";

async function saveIfFormIsOpen(page) {
  const save = page.getByTestId("issue-save");
  if (await save.isVisible().catch(() => false)) {
    await save.click();
    await expect(page.getByTestId("issue-detail")).toBeVisible();
  }
}

async function selectPaletteColor(page) {
  const color = page.getByTestId("label-color");
  await expect(color).toHaveJSProperty("tagName", "SELECT");
  const value = await color.locator("option").evaluateAll((options) => {
    const option = options.find((item) => !item.disabled && /^#[0-9a-f]{6}$/i.test(item.value));
    return option?.value ?? null;
  });
  expect(value).toMatch(/^#[0-9a-f]{6}$/i);
  await color.selectOption(value ?? "");
  await expect(color).toHaveValue(value ?? "");
  return value;
}

async function setLabelState(page, label, enabled) {
  const control = page.getByTestId("issue-labels");
  if (await control.evaluate((element) => element.tagName.toLowerCase()) === "select") {
    const selected = await control.locator("option:checked").allTextContents();
    const isSelected = selected.some((value) => value.trim() === label);
    if (enabled && !isSelected) await control.selectOption({ label });
    if (!enabled && isSelected) await control.selectOption([]);
    return;
  }
  await choose(page, "issue-labels", label);
}

async function expectRead(notification) {
  const read = await notification.evaluate((element) => {
    const text = element.textContent ?? "";
    const label = element.getAttribute("aria-label") ?? "";
    const state = element.getAttribute("data-read");
    return /既読/.test(text) || /既読/.test(label) || state === "true" || element.classList.contains("read");
  });
  expect(read).toBe(true);
}

test("Phase 3: labels, history, notifications, and exact combined filters", async ({ page }) => {
  const labelName = `e2e-label-${Date.now()}`;
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");
  await openLabelManagement(page);

  await page.getByTestId("label-name").fill(labelName);
  await selectPaletteColor(page);
  await page.getByTestId("label-create").click();
  await expect(page.getByTestId("label-list")).toContainText(labelName);

  await page.getByTestId("label-name").fill(labelName);
  await selectPaletteColor(page);
  await page.getByTestId("label-create").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
  await expect(page.getByTestId("label-list").getByText(labelName, { exact: true })).toHaveCount(1);

  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await openProject(page, "Issue Tracker開発");
  const issueTitle = "認証フローのログイン画面を作る";
  await openIssue(page, issueTitle);
  await page.getByTestId("issue-edit").click();
  await setLabelState(page, labelName, true);
  await saveIfFormIsOpen(page);
  await expect(page.getByTestId("issue-detail")).toContainText(labelName);

  await page.getByTestId("issue-edit").click();
  await setLabelState(page, labelName, false);
  await saveIfFormIsOpen(page);
  await expect(page.getByTestId("issue-detail")).not.toContainText(labelName);
  await page.getByTestId("issue-edit").click();
  await setLabelState(page, labelName, true);
  await saveIfFormIsOpen(page);
  await expect(page.getByTestId("issue-detail")).toContainText(labelName);

  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Closed");
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("issue-detail")).toContainText("Closed");
  await expect(page.getByTestId("status-history-item")).toHaveCount(1);
  await expect(page.getByTestId("status-history-item").first()).toContainText("Open");
  await expect(page.getByTestId("status-history-item").first()).toContainText("Closed");
  await expect(page.getByTestId("status-history-item").first()).toContainText("Alice");
  await expect(page.getByTestId("status-history")).toContainText(/\d{4}-\d{2}-\d{2}/);

  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("status-history-item")).toHaveCount(2);
  await expect(page.getByTestId("status-history-item").nth(0)).toContainText("Open");
  await expect(page.getByTestId("status-history-item").nth(1)).toContainText("Closed");

  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("status-history-item")).toHaveCount(2);

  await page.getByTestId("comment-body").fill("Phase 3 notification test");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Phase 3 notification test");

  await signOut(page);
  await signIn(page, "bob@example.test");
  await page.getByTestId("notification-open").click();
  const notification = page.getByTestId("notification-item").filter({ hasText: "Phase 3 notification test" });
  await expect(notification).toBeVisible();
  await notification.click();
  await expect(page.getByRole("heading", { name: issueTitle })).toBeVisible();
  await page.getByTestId("notification-open").click();
  const readNotification = page.getByTestId("notification-item").filter({ hasText: "Phase 3 notification test" });
  await expectRead(readNotification);

  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await openProject(page, "Issue Tracker開発");
  const ownComment = "Bob self-comment does not notify";
  await openIssue(page, issueTitle);
  await page.getByTestId("comment-body").fill(ownComment);
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText(ownComment);

  await signOut(page);
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");
  const unassignedTitle = `unassigned-${Date.now()}`;
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill(unassignedTitle);
  await page.getByTestId("issue-description").fill("no assignee notification");
  const projectUrl = page.url();
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, unassignedTitle);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, unassignedTitle);
  await page.getByTestId("comment-body").fill("unassigned comment does not notify");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("unassigned comment does not notify");

  await signOut(page);
  await signIn(page, "bob@example.test");
  await page.getByTestId("notification-open").click();
  await expect(page.getByTestId("notification-item")).toHaveCount(1);
  await expect(page.getByTestId("notification-list")).not.toContainText(ownComment);
  await expect(page.getByTestId("notification-list")).not.toContainText("unassigned comment does not notify");

  await signOut(page);
  await signIn(page, "alice@example.test");
  await page.getByTestId("notification-open").click();
  await expect(page.getByTestId("notification-item")).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await openProject(page, "Issue Tracker開発");
  await openIssueFilters(page);
  await choose(page, "filter-status", "Open");
  await choose(page, "filter-assignee", "Bob");
  await choose(page, "filter-label", labelName);
  await page.getByTestId("filter-apply").click();
  await expect(page.getByTestId("issue-item")).toHaveCount(1);
  await expect(page.getByTestId("issue-item").first()).toContainText(issueTitle);
  await expect(page.getByTestId("issue-list")).not.toContainText("認証フローのエラー表示を確認する");
  await expect(page.getByTestId("issue-list")).not.toContainText("サンプルIssue 003");

  await page.getByTestId("filter-clear").click();
  await choose(page, "filter-unassigned", "担当者なし");
  await page.getByTestId("filter-apply").click();
  await expect(page.getByTestId("issue-item").filter({ hasText: "サンプルIssue 005" })).toBeVisible();
  await expect(page.getByTestId("issue-item").filter({ hasText: issueTitle })).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await openProject(page, "Issue Tracker開発");
  await openLabelManagement(page);
  await page.getByTestId("label-item").filter({ hasText: labelName }).getByTestId("label-delete").click();
  await expect(page.getByTestId("label-list")).not.toContainText(labelName);
  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await openProject(page, "Issue Tracker開発");
  await openIssue(page, issueTitle);
  await expect(page.getByTestId("issue-detail")).not.toContainText(labelName);
});
