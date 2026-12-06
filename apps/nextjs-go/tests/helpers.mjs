// 実装者側の参考テスト用ヘルパー（共通受け入れスイートとは別物）
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export const { chromium } = require("playwright");

export const BASE = process.env.APP_BASE_URL ?? "http://127.0.0.1:8103";
export const PHASE = Number(process.env.PHASE ?? 3);
export const uid = () => Math.random().toString(36).slice(2, 8);
export const PASSWORD = "DemoPass123!";

export async function newPage(browser) {
  const ctx = await browser.newContext({ baseURL: BASE });
  const page = await ctx.newPage();
  await page.goto("/");
  return page;
}

export async function register(page, { name, email, password = PASSWORD }) {
  await page.goto("/");
  await page.getByTestId("login-submit").or(page.getByTestId("register-submit")).waitFor();
  const open = page.getByTestId("register-open");
  if (await open.isVisible()) await open.click();
  await page.getByTestId("register-name").fill(name);
  await page.getByTestId("register-email").fill(email);
  await page.getByTestId("register-password").fill(password);
  await page.getByTestId("register-submit").click();
}

export async function login(page, email, password = PASSWORD) {
  await page.goto("/");
  await page.getByTestId("login-submit").or(page.getByTestId("register-submit")).waitFor();
  const open = page.getByTestId("login-open");
  if (await open.isVisible()) await open.click();
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
}

export async function logout(page) {
  await page.getByTestId("logout-button").click();
  await page.getByTestId("login-submit").waitFor();
}

export async function createProject(page, name, description = "") {
  await page.goto("/");
  await page.getByTestId("project-create").click();
  await page.getByTestId("project-name").fill(name);
  await page.getByTestId("project-description").fill(description);
  await page.getByTestId("project-save").click();
  await page.getByTestId("project-detail").waitFor();
}

export async function createIssue(page, title, description = "", opts = {}) {
  await page.getByTestId("issue-create").click();
  await page.getByTestId("issue-title").fill(title);
  await page.getByTestId("issue-description").fill(description);
  if (opts.status) await page.getByTestId("issue-status").selectOption(opts.status);
  if (opts.assignee) await page.getByTestId("issue-assignee").selectOption({ label: opts.assignee });
  await page.getByTestId("issue-save").click();
  await page.getByTestId("issue-detail").waitFor();
}

/** API（cookie付き）直接呼び出し。 */
export async function apiAs(page, method, path, body) {
  return page.evaluate(
    async ([method, path, body]) => {
      const r = await fetch(path, {
        method,
        headers: { "X-Requested-With": "issue-tracker", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      let j = null;
      try { j = await r.json(); } catch {}
      return { status: r.status, body: j };
    },
    [method, path, body],
  );
}
