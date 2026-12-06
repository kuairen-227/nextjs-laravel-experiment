import { test, expect } from "@playwright/test";
import { choose, openRegistration, openProject, openIssue, password, signIn, signOut } from "./support.js";

test("Phase 1: registration, project and issue workflow, and project isolation", async ({ page }) => {
  const suffix = Date.now();
  const email = `e2e-${suffix}@example.test`;
  const projectName = `E2Eプロジェクト-${suffix}`;
  const issueTitle = `E2E Issue-${suffix}`;

  await openRegistration(page);
  await page.getByTestId("register-name").fill("E2E User");
  await page.getByTestId("register-email").fill(email);
  await page.getByTestId("register-password").fill(password);
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("project-list")).toBeVisible();
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await page.getByTestId("project-create").click();
  await page.getByTestId("project-name").fill(projectName);
  await page.getByTestId("project-description").fill("Phase 1 acceptance");
  await page.getByTestId("project-save").click();
  await openProject(page, projectName);
  const projectUrl = page.url();

  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-save").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
  await page.getByTestId("issue-title").fill(issueTitle);
  await page.getByTestId("issue-description").fill("Create, update, reopen, and delete");
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();
  await page.goto(projectUrl);
  await openIssue(page, issueTitle);
  const issueUrl = page.url();

  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Closed");
  await page.getByTestId("issue-save").click();
  await page.goto(issueUrl);
  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();

  await signOut(page);
  await signIn(page, "dave@example.test");
  await page.goto(issueUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();

  await signOut(page);
  await signIn(page, email);
  await page.goto(projectUrl);
  await openIssue(page, issueTitle);
  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-cancel").click();
  await page.goto(projectUrl);
  await expect(page.getByTestId("issue-item").filter({ hasText: issueTitle })).toBeVisible();
  await openIssue(page, issueTitle);
  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-confirm").click();
  await page.goto(projectUrl);
  await expect(page.getByTestId("issue-item").filter({ hasText: issueTitle })).toHaveCount(0);

  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-cancel").click();
  await page.goto("/");
  await expect(page.getByTestId("project-list")).toContainText(projectName);
  await openProject(page, projectName);
  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-confirm").click();
  await page.goto("/");
  await expect(page.getByTestId("project-item").filter({ hasText: projectName })).toHaveCount(0);
});

test("Phase 1: duplicate email registration is rejected", async ({ page }) => {
  await openRegistration(page);
  await page.getByTestId("register-name").fill("Duplicate User");
  await page.getByTestId("register-email").fill("alice@example.test");
  await page.getByTestId("register-password").fill(password);
  await page.getByTestId("register-submit").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
});
