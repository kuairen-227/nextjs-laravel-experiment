import { expect, type Locator, type Page } from "@playwright/test";

export const password = "DemoPass123!";

export async function openRegistration(page: Page) {
  await page.goto("/");
  const name = page.getByTestId("register-name");
  if (await name.isVisible().catch(() => false)) return;

  const entry = page.getByTestId("register-open");
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(name).toBeVisible();
}

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  const emailField = page.getByTestId("login-email");
  if (!(await emailField.isVisible().catch(() => false))) {
    const entry = page.getByTestId("login-open");
    await expect(entry).toBeVisible();
    await entry.click();
  }
  await expect(emailField).toBeVisible();
  await emailField.fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("project-list")).toBeVisible();
}

export async function signOut(page: Page) {
  await page.getByTestId("logout-button").click();
  const loginForm = page.getByTestId("login-email");
  const loginEntry = page.getByTestId("login-open");
  await expect(loginForm.or(loginEntry).first()).toBeVisible();
}

export async function openProject(page: Page, name: string) {
  const item = page.getByTestId("project-item").filter({ hasText: name });
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

export async function openIssueSearch(page: Page) {
  const search = page.getByTestId("issue-search");
  const entry = page.getByTestId("issue-search-open");
  await expect(search.or(entry).first()).toBeVisible();
  if (!(await search.isVisible().catch(() => false))) await entry.click();
  await expect(search).toBeVisible();
}

export async function openIssueFilters(page: Page) {
  const filters = page.getByTestId("filter-status");
  const entry = page.getByTestId("filter-open");
  // 描画待ち: 入口か絞り込み項目のどちらかが現れてから判定する（再描画中の即時判定による競合を避ける）。
  await expect(filters.or(entry).first()).toBeVisible();
  if (!(await filters.isVisible().catch(() => false))) await entry.click();
  await expect(filters).toBeVisible();
}

export async function openLabelManagement(page: Page) {
  const labelName = page.getByTestId("label-name");
  const entry = page.getByTestId("label-management-open");
  // 描画待ち: 入口か管理フォームのどちらかが現れてから判定する（即時判定による競合を避ける）。
  await expect(labelName.or(entry).first()).toBeVisible();
  if (!(await labelName.isVisible().catch(() => false))) await entry.click();
  await expect(labelName).toBeVisible();
}

export async function openMembers(page: Page) {
  const entry = page.getByTestId("project-members-open");
  const list = page.getByTestId("member-list");
  // 描画待ち: 入口かメンバー一覧のどちらかが現れてから判定する（即時判定による競合を避ける）。
  await expect(list.or(entry).first()).toBeVisible();
  if (!(await list.isVisible().catch(() => false))) await entry.click();
  await expect(list).toBeVisible();
}

export async function openIssue(page: Page, title: string) {
  const item = page.getByTestId("issue-item").filter({ hasText: title });
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.getByTestId("issue-detail")).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

export async function choose(page: Page, testId: string, label: string) {
  const control = page.getByTestId(testId);
  const tag = await control.evaluate((element) => element.tagName.toLowerCase());
  if (tag === "select") {
    await control.selectOption({ label });
    return;
  }
  const type = await control.getAttribute("type");
  if (tag === "input" && type === "checkbox") {
    await control.check();
    return;
  }

  await control.click();
  const choice = page.getByRole("option", { name: label }).or(
    page.getByRole("checkbox", { name: label }),
  ).or(
    page.getByRole("button", { name: label }),
  ).first();
  await expect(choice).toBeVisible();
  await choice.click();
}

export async function expectIssueSaved(page: Page, title: string) {
  const result = page.getByTestId("issue-detail").or(page.getByTestId("issue-list")).filter({ hasText: title });
  await expect(result.first()).toBeVisible();
}

export async function expectUnavailable(page: Page, testId: string) {
  const control = page.getByTestId(testId);
  if (await control.isVisible().catch(() => false)) {
    await expect(control).toBeDisabled();
  } else {
    await expect(control).toBeHidden();
  }
}

export async function expectFormError(page: Page) {
  await expect(page.getByTestId("form-error")).toBeVisible();
}

export async function expectSaved(page: Page, testId: string, text: string) {
  await expect(page.getByTestId(testId)).toContainText(text);
}

// ---------------------------------------------------------------------------
// 以降は、受け入れテストを独立させるための共通操作。
// 各テストは新規作成したプロジェクト（名前にタイムスタンプ）を使い、シードの共有状態に依存しない。
// ---------------------------------------------------------------------------

export const PALETTE = ["#d73a4a", "#e99695", "#fbca04", "#0e8a16", "#1d76db", "#5319e7", "#6a737d", "#c5def5"];

/** 登録フォームから新規ユーザーを作る（登録後は自動ログインされる）。 */
export async function registerUser(page: Page, name: string, email: string) {
  await openRegistration(page);
  await page.getByTestId("register-name").fill(name);
  await page.getByTestId("register-email").fill(email);
  await page.getByTestId("register-password").fill(password);
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("project-list")).toBeVisible();
}

/** ログイン中のユーザーが新規プロジェクトを作り、詳細画面を開いてそのURLを返す。 */
export async function createProject(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await expect(page.getByTestId("project-list")).toBeVisible();
  await page.getByTestId("project-create").click();
  await page.getByTestId("project-name").fill(name);
  await page.getByTestId("project-description").fill("acceptance");
  await page.getByTestId("project-save").click();
  const saved = page.getByTestId("project-list").or(page.getByTestId("project-detail")).filter({ hasText: name });
  await expect(saved.first()).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("project-list")).toContainText(name);
  await openProject(page, name);
  return page.url();
}

/** プロジェクト詳細からIssueを作り、保存を画面で確認してからプロジェクト詳細へ戻る。 */
export async function createIssue(
  page: Page,
  projectUrl: string,
  title: string,
  options: { description?: string; assignee?: string; status?: "Open" | "Closed" } = {},
) {
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill(title);
  await page.getByTestId("issue-description").fill(options.description ?? "acceptance");
  if (options.assignee) await choose(page, "issue-assignee", options.assignee);
  if (options.status) await choose(page, "issue-status", options.status);
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, title);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
}

/** Issue編集の保存完了を待つ。フォームが閉じ、詳細が表示された状態を完了とみなす。 */
export async function expectEditSaved(page: Page) {
  await expect(page.getByTestId("issue-save")).toBeHidden();
  await expect(page.getByTestId("issue-detail")).toBeVisible();
}

/** 件数の多いプロジェクトでは一覧の1ページ目にないIssueがあるため、検索経由で開く。 */
export async function openIssueViaSearch(page: Page, title: string) {
  await openIssueSearch(page);
  await page.getByTestId("issue-search").fill(title);
  await page.getByTestId("issue-search-submit").click();
  await openIssue(page, title);
}

export async function addMember(page: Page, email: string) {
  await page.getByTestId("member-email").fill(email);
  await page.getByTestId("member-add").click();
}

export async function removeMember(page: Page, name: string) {
  await page.getByTestId("member-item").filter({ hasText: name }).getByTestId("member-remove").click();
}

/** 担当者の選択肢に、指定した表示名が含まれないこと。 */
export async function expectNoAssigneeOption(page: Page, label: string) {
  const assignee = page.getByTestId("issue-assignee");
  const tag = await assignee.evaluate((element) => element.tagName.toLowerCase());
  if (tag === "select") {
    await expect(assignee.locator("option").filter({ hasText: label })).toHaveCount(0);
  } else {
    await expect(page.getByRole("option", { name: label })).toHaveCount(0);
  }
}

/** 担当者が未割当であること。selectの value が空、または選択中の表示が「未割当」。 */
export async function expectUnassigned(page: Page) {
  const assignee = page.getByTestId("issue-assignee");
  const tag = await assignee.evaluate((element) => element.tagName.toLowerCase());
  if (tag === "select") {
    const value = await assignee.inputValue();
    if (value === "") return;
    await expect(assignee.locator("option:checked")).toContainText("未割当");
  } else {
    await expect(assignee).toContainText("未割当");
  }
}

export async function openNotifications(page: Page) {
  await page.getByTestId("notification-open").click();
  await expect(page.getByTestId("notification-list").or(page.getByTestId("empty-state")).first()).toBeVisible();
}

/** 通知が既読状態であること。既読の表示、aria-label、data-read、または read クラスのいずれか。 */
export async function expectRead(notification: Locator) {
  await expect
    .poll(async () =>
      notification.evaluate((element) => {
        const text = element.textContent ?? "";
        const label = element.getAttribute("aria-label") ?? "";
        const state = element.getAttribute("data-read");
        return /既読/.test(text) || /既読/.test(label) || state === "true" || element.classList.contains("read");
      }),
    )
    .toBe(true);
}

export async function itemIds(page: Page, testId: string): Promise<string[]> {
  return page
    .getByTestId(testId)
    .evaluateAll((items) => items.map((item) => item.getAttribute("data-id") ?? ""));
}
