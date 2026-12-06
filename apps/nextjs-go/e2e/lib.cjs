// Playwright(ライブラリ)+ Chromium による画面操作テストの共通ヘルパー。
// Playwright 本体はグローバルに導入済みのものを使う（NODE_PATH 経由）。
const { chromium } = require("playwright");
const { before, after } = require("node:test");
const assert = require("node:assert/strict");

const BASE = process.env.BASE_URL || "http://localhost:8301";
const PASSWORD = "DemoPass123!";
const T = (page, id) => page.getByTestId(id);

let browser;
function setupBrowser() {
  before(async () => {
    browser = await chromium.launch();
  });
  after(async () => {
    await browser?.close();
  });
}

/** 新しいブラウザコンテキスト（Cookieは独立）でページを開く。 */
async function newPage() {
  const context = await browser.newContext({ locale: "ja-JP", timezoneId: "UTC" });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  page.on("pageerror", (e) => {
    throw e;
  });
  return { page, context, close: () => context.close() };
}

let seq = 0;
const uniq = (p = "x") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function login(page, email, password = PASSWORD) {
  await page.goto(BASE + "/login");
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill(password);
  await T(page, "login-submit").click();
}

async function loginAs(page, who) {
  await login(page, `${who}@example.test`);
  await T(page, "project-list").waitFor();
}

async function register(page, { name, email, password }) {
  await page.goto(BASE + "/register");
  await T(page, "register-name").fill(name);
  await T(page, "register-email").fill(email);
  await T(page, "register-password").fill(password);
  await T(page, "register-submit").click();
}

async function logout(page) {
  await T(page, "logout-button").click();
  await page.waitForURL(/\/login/);
}

/** 新規ユーザーを登録して自動ログイン状態にする。 */
async function freshUser(page, name = "テスト太郎") {
  const email = `${uniq("user")}@example.test`;
  await register(page, { name, email, password: "password123" });
  await page.waitForURL(/\/projects$/);
  await T(page, "project-create").waitFor();
  return { email, name };
}

async function createProject(page, name, description = "") {
  await page.goto(BASE + "/projects");
  await T(page, "project-create").click();
  await T(page, "project-name").fill(name);
  if (description) await T(page, "project-description").fill(description);
  await T(page, "project-save").click();
  const item = page.getByTestId("project-item").filter({ hasText: name }).first();
  await item.waitFor();
  return item.getAttribute("data-id");
}

async function openProject(page, pid) {
  await page.goto(`${BASE}/projects/${pid}`);
  await T(page, "project-title").waitFor();
}

async function createIssue(page, { title, description = "", status } = {}) {
  await T(page, "issue-create").click();
  await T(page, "issue-title").fill(title);
  if (description) await T(page, "issue-description").fill(description);
  if (status) await T(page, "issue-status").selectOption(status);
  await T(page, "issue-save").click();
  const item = page.getByTestId("issue-item").filter({ hasText: title }).first();
  await item.waitFor();
  return item;
}

/** Issue一覧の表示が指定のID列になるまで待つ（再取得中の中間状態を読まないため）。 */
async function waitIssueIds(page, ids) {
  await page.waitForFunction(
    (want) => JSON.stringify([...document.querySelectorAll("[data-testid=issue-item]")].map((e) => e.getAttribute("data-id"))) === JSON.stringify(want),
    ids,
  );
}
async function waitIssueCount(page, n) {
  await page.waitForFunction((want) => document.querySelectorAll("[data-testid=issue-item]").length === want, n);
}

module.exports = { waitIssueIds, waitIssueCount, BASE, PASSWORD, T, assert, setupBrowser, newPage, uniq, login, loginAs, register, logout, freshUser, createProject, openProject, createIssue };
