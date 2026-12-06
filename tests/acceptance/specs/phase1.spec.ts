import { test, expect } from "@playwright/test";
import {
  choose,
  createIssue,
  createProject,
  expectEditSaved,
  expectFormError,
  expectIssueSaved,
  openIssue,
  openProject,
  openRegistration,
  password,
  registerUser,
  signIn,
  signOut,
} from "./support.js";

// 各テストは独立しており、新規作成したデータ（タイムスタンプ付き）だけを使う。
// 共通仕様 8.1 の項目との対応をテスト名の接頭辞（P1-n）で示す。

test("P1-1 登録: 登録後は自動ログインされ、空の一覧に空状態が表示される", async ({ page }) => {
  const email = `p1-register-${Date.now()}@example.test`;
  await registerUser(page, "E2E User", email);
  await expect(page.getByTestId("project-list")).toBeVisible();
  await expect(page.getByTestId("empty-state")).toBeVisible();
});

test("P1-2 登録: 不正な入力（形式・長さ・空白のみ・重複）は拒否される", async ({ page }) => {
  const suffix = Date.now();
  const email = `  P1-Dup-${suffix}@example.test  `;
  await registerUser(page, "E2E User", email);
  await signOut(page);

  // 前後空白・大文字小文字を無視して重複とみなす。
  await openRegistration(page);
  await page.getByTestId("register-name").fill("Duplicate User");
  await page.getByTestId("register-email").fill(`  ${email.trim().toUpperCase()}  `);
  await page.getByTestId("register-password").fill(password);
  await page.getByTestId("register-submit").click();
  await expectFormError(page);

  // 各ケースで全項目を入れ直す（失敗後に入力が消える実装でも、意図した項目の検証になるように）。
  const cases: Array<{ label: string; name: string; email: string; password: string }> = [
    { label: "空白だけの名前", name: "   ", email: `p1-ws-${suffix}@example.test`, password },
    { label: "メール形式の誤り", name: "E2E User", email: "not-an-email", password },
    { label: "短すぎるパスワード", name: "E2E User", email: `p1-short-${suffix}@example.test`, password: "short" },
  ];
  for (const c of cases) {
    await openRegistration(page);
    await page.getByTestId("register-name").fill(c.name);
    await page.getByTestId("register-email").fill(c.email);
    await page.getByTestId("register-password").fill(c.password);
    await page.getByTestId("register-submit").click();
    await expectFormError(page);
    await expect(page.getByTestId("project-list"), c.label).toHaveCount(0);
  }
});

test("P1-3 ログイン: 成功・失敗・正規化したメールでのログイン・ログアウト", async ({ page }) => {
  await page.goto("/");
  if (!(await page.getByTestId("login-email").isVisible().catch(() => false))) {
    await page.getByTestId("login-open").click();
  }
  await page.getByTestId("login-email").fill("alice@example.test");
  await page.getByTestId("login-password").fill("wrong-password");
  await page.getByTestId("login-submit").click();
  await expectFormError(page);
  await expect(page.getByTestId("project-list")).toHaveCount(0);

  const email = `p1-login-${Date.now()}@example.test`;
  await registerUser(page, "E2E User", email);
  await signOut(page);
  await signIn(page, email.toUpperCase());
  await expect(page.getByTestId("project-list")).toBeVisible();
  await signOut(page);
});

test("P1-4 参加プロジェクト一覧: seedユーザーは自分のプロジェクトだけを見る", async ({ page }) => {
  await signIn(page, "alice@example.test");
  await expect(page.getByTestId("project-list")).toContainText("Issue Tracker開発");
  await expect(page.getByTestId("project-list")).not.toContainText("別プロジェクト");
  await openProject(page, "Issue Tracker開発");
  await expect(page.getByTestId("issue-item").filter({ hasText: "認証画面を作る" })).toBeVisible();
  await expect(page.getByTestId("issue-item").filter({ hasText: "READMEを更新する" })).toBeVisible();

  await signOut(page);
  await signIn(page, "dave@example.test");
  await expect(page.getByTestId("project-list")).toContainText("別プロジェクト");
  await expect(page.getByTestId("project-list")).not.toContainText("Issue Tracker開発");
});

test("P1-5 プロジェクト: 作成・編集・削除（取消と確定）・関連Issueの削除", async ({ page }) => {
  const name = `E2Eプロジェクト-${Date.now()}`;
  const editedName = `${name}-edited`;
  const childTitle = `プロジェクト削除時の子Issue-${Date.now()}`;
  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, name);
  await createIssue(page, projectUrl, childTitle);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await page.getByTestId("project-edit").click();
  await page.getByTestId("project-name").fill(editedName);
  await page.getByTestId("project-save").click();
  const updated = page.getByTestId("project-list").or(page.getByTestId("project-detail")).filter({ hasText: editedName });
  await expect(updated.first()).toBeVisible();

  // 名前変更後は、変更前に取得したURLを使わず一覧から開き直す。
  await page.goto("/");
  await openProject(page, editedName);
  const updatedProjectUrl = page.url();
  await openIssue(page, childTitle);
  const updatedIssueUrl = page.url();
  await page.goto(updatedProjectUrl);

  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-cancel").click();
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await page.goto("/");
  await openProject(page, editedName);

  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-confirm").click();
  await expect(page.getByTestId("project-list")).toBeVisible();
  await expect(page.getByTestId("project-item").filter({ hasText: editedName })).toHaveCount(0);

  // 削除済みのProjectと、そのProjectに属していたIssueのどちらも開けない。
  await page.goto(updatedProjectUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
  await page.goto(updatedIssueUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
});

test("P1-6 Issue: 作成・必須検証・一覧/詳細・状態の変更と再オープン・削除（取消と確定）", async ({ page }) => {
  const suffix = Date.now();
  const title = `E2E Issue-${suffix}`;
  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, `E2E Issue用-${suffix}`);

  // 必須のタイトル。空・空白だけは拒否し、データを作らない。
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-save").click();
  await expectFormError(page);
  await page.getByTestId("issue-title").fill("   ");
  await page.getByTestId("issue-save").click();
  await expectFormError(page);

  await page.getByTestId("issue-title").fill(title);
  await page.getByTestId("issue-description").fill("Create, update, reopen, and delete");
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();
  await expectIssueSaved(page, title);
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await expect(page.getByTestId("issue-item")).toHaveCount(1);
  await openIssue(page, title);
  const issueUrl = page.url();

  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Closed");
  await page.getByTestId("issue-save").click();
  await expectEditSaved(page);
  await expect(page.getByTestId("issue-detail")).toContainText("Closed");

  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", "Open");
  await page.getByTestId("issue-save").click();
  await expectEditSaved(page);
  await expect(page.getByTestId("issue-detail")).not.toContainText("Closed");

  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-cancel").click();
  await expect(page.getByTestId("issue-detail")).toBeVisible();
  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-confirm").click();
  await expect(page.getByTestId("issue-item").filter({ hasText: title })).toHaveCount(0);
  await expect(page.getByTestId("empty-state")).toBeVisible();

  // 削除済みのIssueは、存在しない対象として扱われる。
  await page.goto(issueUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
});

test("P1-7 保護: ログアウト後の戻る操作・未ログインでのアクセス・元の画面への復帰・他ユーザーの対象", async ({ page }) => {
  const suffix = Date.now();
  const title = `E2E保護Issue-${suffix}`;
  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, `E2E保護-${suffix}`);
  await createIssue(page, projectUrl, title);
  await openIssue(page, title);
  const issueUrl = page.url();

  await signOut(page);
  await page.goBack();
  await expect(page.getByTestId("issue-detail")).toHaveCount(0);
  await expect(page.getByTestId("login-email").or(page.getByTestId("login-open")).first()).toBeVisible();

  // 未ログインで保護ページを開くとログインへ誘導され、ログイン後に元の画面へ戻る。
  await page.goto(issueUrl);
  await expect(page.getByTestId("issue-detail")).toHaveCount(0);
  if (!(await page.getByTestId("login-email").isVisible().catch(() => false))) {
    await page.getByTestId("login-open").click();
  }
  await page.getByTestId("login-email").fill("alice@example.test");
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("issue-detail")).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  // 参加していないユーザーには、プロジェクトもIssueも「見つかりません」。
  await signOut(page);
  await signIn(page, "dave@example.test");
  await page.goto(issueUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
  await page.goto(projectUrl);
  await expect(page.getByTestId("not-found")).toBeVisible();
});
