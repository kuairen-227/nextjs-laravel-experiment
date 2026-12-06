import { expect, type Page } from "@playwright/test";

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
  if (!(await search.isVisible().catch(() => false))) {
    await page.getByTestId("issue-search-open").click();
  }
  await expect(search).toBeVisible();
}

export async function openIssueFilters(page: Page) {
  const filters = page.getByTestId("filter-status");
  if (!(await filters.isVisible().catch(() => false))) {
    await page.getByTestId("filter-open").click();
  }
  await expect(filters).toBeVisible();
}

export async function openLabelManagement(page: Page) {
  const labelName = page.getByTestId("label-name");
  if (!(await labelName.isVisible().catch(() => false))) {
    await page.getByTestId("label-management-open").click();
  }
  await expect(labelName).toBeVisible();
}

export async function openMembers(page: Page) {
  const entry = page.getByTestId("project-members-open");
  if (await entry.isVisible().catch(() => false)) await entry.click();
  await expect(page.getByTestId("member-list")).toBeVisible();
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
