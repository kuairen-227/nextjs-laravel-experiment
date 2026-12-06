import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, newPage, register, createProject, createIssue, apiAs, uid } from "./helpers.mjs";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function signup(name) {
  const page = await newPage(browser);
  const email = `${name.toLowerCase()}-${uid()}@example.test`;
  await register(page, { name, email });
  await page.getByTestId("project-list").waitFor();
  const me = (await apiAs(page, "GET", "/api/auth/me")).body.user;
  return { page, email, id: me.id };
}

test("P3: ラベル作成・付与解除・重複・他プロジェクト・削除", async () => {
  const { page } = await signup("Lab");
  await createProject(page, `P3ラベル ${uid()}`);
  const pid = page.url().split("/").pop();
  await createIssue(page, "ラベル対象");
  const issueUrl = page.url();

  await page.goto(`/projects/${pid}`);
  await page.getByTestId("label-management-open").click();
  await page.getByTestId("label-name").fill("バグ");
  await page.getByTestId("label-color").selectOption("#d73a4a");
  await page.getByTestId("label-create").click();
  await page.getByTestId("label-item").first().waitFor();
  await page.getByTestId("label-name").fill("  バグ ");
  await page.getByTestId("label-create").click();
  assert.match(await page.getByTestId("form-error").innerText(), /既に存在/);
  await page.getByTestId("label-name").fill("ＡＢＣ abc".slice(4));
  await page.getByTestId("label-create").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="label-item"]').length === 2);
  await page.getByTestId("label-name").fill("ABC");
  await page.getByTestId("label-create").click();
  assert.match(await page.getByTestId("form-error").innerText(), /既に存在/); // 大文字小文字違い
  const bad = await apiAs(page, "POST", `/api/projects/${pid}/labels`, { name: "x", color: "#123456" });
  assert.equal(bad.status, 422);
  assert.equal((await apiAs(page, "POST", `/api/projects/${pid}/labels`, { name: "x".repeat(51), color: "#d73a4a" })).status, 422);

  // 付与・解除（即時反映）
  await page.goto(issueUrl);
  await page.getByTestId("issue-labels").getByLabel("バグ").check();
  await page.getByRole("status").filter({ hasText: "付与しました" }).waitFor();
  await page.goto(`/projects/${pid}`);
  assert.match(await page.getByTestId("issue-item").first().innerText(), /バグ/);
  await page.goto(issueUrl);
  await page.getByTestId("issue-labels").getByLabel("バグ").uncheck();
  await page.getByRole("status").filter({ hasText: "解除しました" }).waitFor();
  await page.getByTestId("issue-labels").getByLabel("バグ").check();
  await page.getByRole("status").filter({ hasText: "付与しました" }).waitFor();

  // 他プロジェクトのラベルは付与不可
  await createProject(page, `P3別 ${uid()}`);
  const pid2 = page.url().split("/").pop();
  const other = (await apiAs(page, "POST", `/api/projects/${pid2}/labels`, { name: "他", color: "#0e8a16" })).body.labels[0];
  const issueId = issueUrl.split("/").pop();
  const r = await apiAs(page, "PUT", `/api/projects/${pid}/issues/${issueId}/labels`, { labelIds: [other.id] });
  assert.equal(r.status, 422);

  // ラベル削除 → 付与関係も消える
  await page.goto(`/projects/${pid}/labels`);
  await page.locator('[data-testid="label-item"]', { hasText: "バグ" }).getByTestId("label-delete").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="label-item"]').length === 1);
  const iss = await apiAs(page, "GET", `/api/projects/${pid}/issues/${issueId}`);
  assert.equal(iss.body.issue.labels.length, 0);
  await page.context().close();
});

test("P3: 状態履歴（新しい順・同状態は増えない）", async () => {
  const { page } = await signup("Hist");
  await createProject(page, `P3履歴 ${uid()}`);
  const pid = page.url().split("/").pop();
  await createIssue(page, "履歴対象");
  const iid = page.url().split("/").pop();
  assert.equal(await page.getByTestId("status-history-item").count(), 0);
  const patch = (b) => apiAs(page, "PATCH", `/api/projects/${pid}/issues/${iid}`, b);
  await patch({ status: "Open" }); // 同状態
  await patch({ title: "履歴対象2" }); // 状態以外
  await patch({ status: "Closed" });
  await patch({ status: "Closed" });
  await patch({ status: "Open" });
  await page.reload();
  await page.getByTestId("status-history-item").first().waitFor();
  const items = await page.getByTestId("status-history-item").allInnerTexts();
  assert.equal(items.length, 2);
  assert.match(items[0], /Closed → Open/);
  assert.match(items[1], /Open → Closed/);
  assert.match(items[0], /Hist/);
  assert.match(items[0], /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
  await page.context().close();
});

test("P3: コメント通知（担当者のみ・自己コメント/担当なしは通知なし・既読・遷移・プライバシー）", async () => {
  const owner = await signup("Owner");
  const bob = await signup("Bob");
  const eve = await signup("Eve");
  await createProject(owner.page, `P3通知 ${uid()}`);
  const pid = owner.page.url().split("/").pop();
  assert.equal((await apiAs(owner.page, "POST", `/api/projects/${pid}/members`, { email: bob.email })).status, 201);
  const mk = async (title, assigneeId) => (await apiAs(owner.page, "POST", `/api/projects/${pid}/issues`, { title, assigneeId })).body.issue.id;
  const assigned = await mk("担当あり", bob.id);
  const unassigned = await mk("担当なし", null);
  const ownAssigned = await mk("オーナー担当", owner.id);
  const comment = (page, iid, body) => apiAs(page, "POST", `/api/projects/${pid}/issues/${iid}/comments`, { body });

  await comment(owner.page, unassigned, "誰にも通知しない");
  await comment(owner.page, ownAssigned, "自己コメント");
  let list = (await apiAs(bob.page, "GET", "/api/notifications")).body.notifications;
  assert.equal(list.length, 0);
  await comment(owner.page, assigned, "1件目");
  await comment(owner.page, assigned, "2件目");
  await comment(bob.page, assigned, "Bob自身のコメントは通知なし");
  list = (await apiAs(bob.page, "GET", "/api/notifications")).body.notifications;
  assert.equal(list.length, 2);
  assert.equal((await apiAs(owner.page, "GET", "/api/notifications")).body.notifications.length, 0);
  assert.equal((await apiAs(eve.page, "GET", "/api/notifications")).body.notifications.length, 0);

  // 担当変更後も過去通知の受信者は変わらない
  await apiAs(owner.page, "PATCH", `/api/projects/${pid}/issues/${assigned}`, { assigneeId: owner.id });
  assert.equal((await apiAs(bob.page, "GET", "/api/notifications")).body.notifications.length, 2);
  assert.equal((await apiAs(owner.page, "GET", "/api/notifications")).body.notifications.length, 0);

  // 他人の通知は既読にもできない
  assert.equal((await apiAs(eve.page, "POST", `/api/notifications/${list[0].id}/read`)).status, 404);

  // UI: 通知一覧 → 開く → Issueへ遷移・既読
  await bob.page.goto("/");
  await bob.page.getByTestId("notification-open").click();
  await bob.page.getByTestId("notification-item").first().waitFor();
  assert.equal(await bob.page.getByTestId("notification-item").count(), 2);
  assert.equal(await bob.page.getByTestId("notification-item").first().getAttribute("data-read"), "false");
  await bob.page.getByTestId("notification-item").first().click();
  await bob.page.getByTestId("issue-detail").waitFor();
  assert.match(bob.page.url(), new RegExp(`/projects/${pid}/issues/${assigned}$`));
  await bob.page.getByTestId("notification-open").click();
  await bob.page.getByTestId("notification-item").first().waitFor();
  const reads = await bob.page.getByTestId("notification-item").evaluateAll((els) => els.map((e) => e.dataset.read));
  assert.deepEqual(reads.sort(), ["false", "true"]);
  await eve.page.goto("/notifications");
  await eve.page.getByTestId("empty-state").waitFor();
  // 通知後にメンバーを外されても、本人の履歴は残るがIssue情報は出ない
  await apiAs(owner.page, "DELETE", `/api/projects/${pid}/members/${bob.id}`);
  const after = (await apiAs(bob.page, "GET", "/api/notifications")).body.notifications;
  assert.equal(after.length, 2);
  assert.equal(after[0].issueTitle, null);
  for (const u of [owner, bob, eve]) await u.page.context().close();
});

test("P3: 複合検索（AND・担当者なし・クリア）", async () => {
  const owner = await signup("Mix");
  const bob = await signup("Bobby");
  await createProject(owner.page, `P3検索 ${uid()}`);
  const pid = owner.page.url().split("/").pop();
  await apiAs(owner.page, "POST", `/api/projects/${pid}/members`, { email: bob.email });
  const lab = (await apiAs(owner.page, "POST", `/api/projects/${pid}/labels`, { name: "重要", color: "#d73a4a" })).body.labels[0];
  const mk = async (title, extra = {}, labels = []) => {
    const id = (await apiAs(owner.page, "POST", `/api/projects/${pid}/issues`, { title, ...extra })).body.issue.id;
    if (labels.length) await apiAs(owner.page, "PUT", `/api/projects/${pid}/issues/${id}/labels`, { labelIds: labels });
    return id;
  };
  await mk("認証 A", { assigneeId: bob.id }, [lab.id]);
  await mk("認証 B", { assigneeId: bob.id, status: "Closed" }, [lab.id]);
  await mk("認証 C", {}, [lab.id]);
  await mk("認証 D");
  await mk("別件 E", { assigneeId: bob.id }, [lab.id]);
  const total = async (qs) => (await apiAs(owner.page, "GET", `/api/projects/${pid}/issues?${qs}`)).body.total;
  assert.equal(await total(""), 5);
  assert.equal(await total("q=認証"), 4);
  assert.equal(await total(`q=認証&label=${lab.id}`), 3);
  assert.equal(await total(`q=認証&label=${lab.id}&status=Open`), 2);
  assert.equal(await total(`q=認証&label=${lab.id}&status=Open&assignee=${bob.id}`), 1);
  assert.equal(await total("unassigned=1"), 2);
  assert.equal(await total("q=認証&unassigned=1&status=Open"), 2);
  assert.equal(await total(`label=${lab.id}&unassigned=1`), 1);

  // UI
  await owner.page.goto(`/projects/${pid}`);
  await owner.page.getByTestId("filter-open").click();
  await owner.page.getByTestId("filter-keyword").fill("認証");
  await owner.page.getByTestId("filter-status").selectOption("Open");
  await owner.page.getByTestId("filter-label").selectOption({ label: "重要" });
  await owner.page.getByTestId("filter-assignee").selectOption({ label: "Bobby" });
  await owner.page.getByTestId("filter-apply").click();
  await owner.page.waitForFunction(() => document.querySelectorAll('[data-testid="issue-item"]').length === 1);
  assert.match(await owner.page.getByTestId("issue-item").innerText(), /認証 A/);
  await owner.page.getByTestId("filter-clear").click();
  await owner.page.waitForFunction(() => document.querySelectorAll('[data-testid="issue-item"]').length === 5);
  assert.equal(await owner.page.getByTestId("filter-keyword").inputValue(), "");
  await owner.page.getByTestId("filter-unassigned").check();
  await owner.page.getByTestId("filter-apply").click();
  await owner.page.waitForFunction(() => document.querySelectorAll('[data-testid="issue-item"]').length === 2);
  for (const u of [owner, bob]) await u.page.context().close();
});
