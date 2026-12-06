import { test, expect } from "@playwright/test";
import { choose, openRegistration, openProject, openIssue, expectIssueSaved, password, signIn, signOut } from "./support.js";

test("Phase 1: seeded login, project and issue CRUD, and project isolation", async ({ page }) => {
  await signIn(page, "alice@example.test");
  await expect(page.getByTestId("project-list")).toContainText("Issue Tracker開発");

  const suffix = Date.now();
  const projectName = `E2Eプロジェクト-${suffix}`;
  const issueTitle = `E2E Issue-${suffix}`;

  await page.getByTestId("project-create").click();
  await page.getByTestId("project-name").fill(projectName);
  await page.getByTestId("project-description").fill("Phase 1 acceptance");
  await page.getByTestId("project-save").click();
  const projectSaved = page.getByTestId("project-list").or(page.getByTestId("project-detail")).filter({ hasText: projectName });
  await expect(projectSaved.first()).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("project-list")).toContainText(projectName);
  await openProject(page, projectName);
  const projectUrl = page.url();

  await page.getByTestId("project-edit").click();
  await page.getByTestId("project-name").fill(`${projectName}-edited`);
  await page.getByTestId("project-save").click();
  const projectUpdated = page.getByTestId("project-list").or(page.getByTestId("project-detail")).filter({ hasText: `${projectName}-edited` });
  await expect(projectUpdated.first()).toBeVisible();
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toContainText(`${projectName}-edited`);

  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
  await page.getByTestId("issue-title").fill(issueTitle);
  await page.getByTestId("issue-description").fill("Create, update, reopen, and delete");
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, issueTitle);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, issueTitle);
  const issueUrl = page.url();

  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Closed");
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, issueTitle);
  await page.goto(issueUrl);
  await expect(page.getByTestId("issue-detail")).toContainText("Closed");
  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, issueTitle);
  await page.goto(issueUrl);
  await expect(page.getByTestId("issue-detail")).toContainText("Open");

  await signOut(page);
  await page.goBack();
  await expect(page.getByTestId("issue-detail")).toHaveCount(0);
  await expect(page.getByTestId("login-email").or(page.getByTestId("login-open")).first()).toBeVisible();

  await page.goto(issueUrl);
  await expect(page.getByTestId("login-email").or(page.getByTestId("login-open")).first()).toBeVisible();
  const loginEmail = page.getByTestId("login-email");
  if (!(await loginEmail.isVisible().catch(() => false))) await page.getByTestId("login-open").click();
  await page.getByTestId("login-email").fill("alice@example.test");
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("issue-detail")).toBeVisible();
  await expect(page.getByRole("heading", { name: issueTitle })).toBeVisible();

  await signOut(page);
  await signIn(page, "dave@example.test");
  await page.goto(issueUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();

  await signOut(page);
  await signIn(page, "alice@example.test");
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openIssue(page, issueTitle);
  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-cancel").click();
  await expect(page.getByTestId("issue-detail")).toBeVisible();
  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-confirm").click();
  await expect(page.getByTestId("issue-list")).toBeVisible();
  await expect(page.getByTestId("issue-item").filter({ hasText: issueTitle })).toHaveCount(0);

  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-cancel").click();
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-confirm").click();
  await expect(page.getByTestId("project-list")).toBeVisible();
  await expect(page.getByTestId("project-item").filter({ hasText: projectName })).toHaveCount(0);
});

test("Phase 1: login failures, normalized email, and invalid required values", async ({ page }) => {
  await page.goto("/");
  const loginEntry = page.getByTestId("login-open");
  if (!(await page.getByTestId("login-email").isVisible().catch(() => false))) await loginEntry.click();
  await page.getByTestId("login-email").fill("alice@example.test");
  await page.getByTestId("login-password").fill("wrong-password");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
  await expect(page.getByTestId("project-list")).toHaveCount(0);

  const suffix = Date.now();
  const email = `  E2E-${suffix}@example.test  `;
  await openRegistration(page);
  await page.getByTestId("register-name").fill("E2E User");
  await page.getByTestId("register-email").fill(email);
  await page.getByTestId("register-password").fill(password);
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("project-list")).toBeVisible();
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await signOut(page);
  await signIn(page, email.trim().toUpperCase());
  await expect(page.getByTestId("project-list")).toBeVisible();

  await signOut(page);
  await openRegistration(page);
  const duplicateEmail = page.getByTestId("register-email");
  await duplicateEmail.fill(`  ${email.trim().toUpperCase()}  `);
  await page.getByTestId("register-name").fill("Duplicate User");
  await page.getByTestId("register-password").fill(password);
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("form-error")).toBeVisible();

  await duplicateEmail.fill(`whitespace-${suffix}@example.test`);
  await page.getByTestId("register-name").fill("   ");
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
});
