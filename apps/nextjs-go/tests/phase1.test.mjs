import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, newPage, register, login, logout, createProject, createIssue, apiAs, uid, PASSWORD, BASE } from "./helpers.mjs";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

test("P1: 登録・重複拒否・ログアウト・ログイン・誤認証", async () => {
  const page = await newPage(browser);
  const email = `p1-${uid()}@example.test`;
  await register(page, { name: "テスト太郎", email });
  await page.getByTestId("project-list").waitFor();
  await page.getByTestId("empty-state").waitFor();
  await logout(page);

  // 重複（大文字小文字違い）
  await register(page, { name: "別人", email: email.toUpperCase() });
  await page.getByTestId("form-error").waitFor();

  await login(page, email, "wrong-password-1");
  const err = await page.getByTestId("form-error").innerText();
  assert.match(err, /正しくありません/);
  await login(page, email);
  await page.getByTestId("project-list").waitFor();
  await page.context().close();
});

test("P1: 入力検証（空・空白のみ・長さ）", async () => {
  const page = await newPage(browser);
  await register(page, { name: " ", email: "bad", password: "short" });
  assert.match(await page.getByTestId("form-error").innerText(), /名前/);
  await register(page, { name: "あ".repeat(51), email: `p1-${uid()}@example.test` });
  assert.match(await page.getByTestId("form-error").innerText(), /50/);
  await register(page, { name: "OK", email: `p1-${uid()}@example.test` });
  await page.getByTestId("project-list").waitFor();
  await page.getByTestId("project-create").click();
  await page.getByTestId("project-name").fill("   ");
  await page.getByTestId("project-save").click();
  await page.getByTestId("form-error").waitFor();
  await page.context().close();
});

test("P1: プロジェクト・Issue CRUDと境界", async () => {
  const page = await newPage(browser);
  const email = `p1-${uid()}@example.test`;
  await register(page, { name: "Owner", email });
  await page.getByTestId("project-list").waitFor();
  const pname = `P1プロジェクト ${uid()}`;
  await createProject(page, pname, "説明です");
  assert.equal(await page.getByRole("heading", { name: pname }).count(), 1);
  assert.match(await page.getByTestId("project-detail").innerText(), /オーナー/);
  await page.getByTestId("empty-state").waitFor();
  const projectUrl = page.url();

  // タイトル未入力・空白のみ
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill("   ");
  await page.getByTestId("issue-save").click();
  await page.getByTestId("form-error").waitFor();

  await page.goto(projectUrl);
  await createIssue(page, "最初のIssue <b>x</b>", "説明\n2行目");
  assert.equal(await page.getByRole("heading", { name: "最初のIssue <b>x</b>" }).count(), 1);
  const issueUrl = page.url();

  // 編集・状態変更・再オープン
  await page.getByTestId("issue-edit").click();
  await page.getByTestId("issue-title").fill("更新後");
  await page.getByTestId("issue-status").selectOption("Closed");
  await page.getByTestId("issue-save").click();
  await page.getByRole("heading", { name: "更新後" }).waitFor();
  assert.match(await page.getByTestId("issue-detail").innerText(), /Closed/);
  await page.getByTestId("issue-edit").click();
  await page.getByTestId("issue-status").selectOption("Open");
  await page.getByTestId("issue-save").click();
  await page.getByTestId("issue-edit").waitFor();
  assert.match(await page.getByTestId("issue-detail").innerText(), /Open/);

  // 一覧に出る
  await page.goto(projectUrl);
  await page.getByTestId("issue-item").first().waitFor();
  assert.equal(await page.getByTestId("issue-item").count(), 1);

  // 他ユーザーからは見えない
  const other = await newPage(browser);
  await register(other, { name: "Other", email: `p1-${uid()}@example.test` });
  await other.getByTestId("project-list").waitFor();
  await other.goto(issueUrl);
  await other.getByTestId("not-found").waitFor();
  await other.goto(projectUrl);
  await other.getByTestId("not-found").waitFor();
  const r = await apiAs(other, "DELETE", `/api/projects/${new URL(projectUrl).pathname.split("/").pop()}`);
  assert.equal(r.status, 404);
  await other.goto("/projects/does-not-exist");
  await other.getByTestId("not-found").waitFor();
  await other.context().close();

  // Issue削除: 取消 → 確定
  await page.goto(issueUrl);
  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-cancel").click();
  await page.getByTestId("issue-detail").waitFor();
  await page.getByTestId("issue-delete").click();
  await page.getByTestId("issue-delete-confirm").click();
  await page.getByTestId("empty-state").waitFor();

  // プロジェクト編集・削除
  await page.getByTestId("project-edit").click();
  await page.getByTestId("project-name").fill("改名後");
  await page.getByTestId("project-save").click();
  await page.getByRole("heading", { name: "改名後" }).waitFor();
  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-cancel").click();
  await page.getByTestId("project-detail").waitFor();
  await page.getByTestId("project-delete").click();
  await page.getByTestId("project-delete-confirm").click();
  await page.getByTestId("project-list").waitFor();
  await page.goto(projectUrl);
  await page.getByTestId("not-found").waitFor();
  await page.context().close();
});

test("P1: 未ログイン・ログアウト後の戻る操作", async () => {
  const page = await newPage(browser);
  const anon = await apiAs(page, "GET", "/api/projects");
  assert.equal(anon.status, 401);
  const emailForBack = `p1-${uid()}@example.test`;
  await register(page, { name: "Back", email: emailForBack });
  await page.getByTestId("project-list").waitFor();
  await createProject(page, `戻る確認 ${uid()}`);
  const url = page.url();
  await logout(page);
  await page.goBack();
  await page.waitForTimeout(500);
  assert.equal(await page.getByTestId("project-detail").count(), 0);
  // 未ログインで保護ページ → ログイン → 元の画面へ
  await page.goto(url);
  await page.getByTestId("login-submit").waitFor();
  assert.equal(await page.getByTestId("project-detail").count(), 0);
  await page.getByTestId("login-email").fill(emailForBack);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await page.getByTestId("project-detail").waitFor();
  assert.equal(page.url(), url);
  await page.context().close();
});
