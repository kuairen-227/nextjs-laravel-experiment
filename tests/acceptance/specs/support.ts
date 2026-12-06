import { expect, type Page } from "@playwright/test";

export const password = "DemoPass123!";

export async function openRegistration(page: Page) {
  await page.goto("/");
  const name = page.getByTestId("register-name");
  if (await name.isVisible().catch(() => false)) return;

  const entry = page.getByRole("link", { name: /登録/ }).or(
    page.getByRole("button", { name: /登録/ }),
  ).first();
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(name).toBeVisible();
}

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  const emailField = page.getByTestId("login-email");
  if (!(await emailField.isVisible().catch(() => false))) {
    const entry = page.getByRole("link", { name: /ログイン/ }).or(
      page.getByRole("button", { name: /ログイン/ }),
    ).first();
    await expect(entry).toBeVisible();
    await entry.click();
  }
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("project-list")).toBeVisible();
}

export async function signOut(page: Page) {
  await page.getByTestId("logout-button").click();
  await expect(page.getByTestId("login-email")).toBeVisible();
}

export async function openProject(page: Page, name: string) {
  const item = page.getByTestId("project-item").filter({ hasText: name });
  await expect(item).toBeVisible();
  await item.click();
}

export async function openIssue(page: Page, title: string) {
  const item = page.getByTestId("issue-item").filter({ hasText: title });
  await expect(item).toBeVisible();
  await item.click();
}

export async function choose(page: Page, testId: string, label: string) {
  const control = page.getByTestId(testId);
  const tag = await control.evaluate((element) => element.tagName.toLowerCase());
  if (tag === "select") {
    await control.selectOption({ label });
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
