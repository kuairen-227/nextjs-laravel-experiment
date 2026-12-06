import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, newPage, register, login, logout, createProject, createIssue, apiAs, uid, PASSWORD } from "./helpers.mjs";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function member(page, email) {
  await page.getByTestId("project-members-open").click();
  await page.getByTestId("member-email").fill(email);
  await page.getByTestId("member-add").click();
}

test("P2: メンバー管理・権限・担当者・コメント・元メンバー", async () => {
  const id = uid();
  const aliceEmail = `a-${id}@example.test`, bobEmail = `b-${id}@example.test`, carolEmail = `c-${id}@example.test`;
  const alice = await newPage(browser);
  const bob = await newPage(browser);
  const carol = await newPage(browser);
  await register(bob, { name: "Bob", email: bobEmail });
  await bob.getByTestId("project-list").waitFor();
  await register(carol, { name: "Carol", email: carolEmail });
  await carol.getByTestId("project-list").waitFor();
  await register(alice, { name: "Alice", email: aliceEmail });
  await alice.getByTestId("project-list").waitFor();
  await createProject(alice, `P2 ${id}`);
  const projectUrl = alice.url();

  // メンバー追加: 未登録・重複・オーナー削除不可
  await member(alice, `nobody-${id}@example.test`);
  assert.match(await alice.getByTestId("form-error").innerText(), /登録されていない/);
  await alice.getByTestId("member-email").fill(bobEmail.toUpperCase());
  await alice.getByTestId("member-add").click();
  await alice.getByTestId("member-item").nth(1).waitFor();
  assert.equal(await alice.getByTestId("member-item").count(), 2);
  await alice.getByTestId("member-email").fill(bobEmail);
  await alice.getByTestId("member-add").click();
  assert.match(await alice.getByTestId("form-error").innerText(), /既に/);
  assert.equal(await alice.getByTestId("member-remove").count(), 1); // オーナー行には削除ボタンなし

  // Bobは参加プロジェクトを利用でき、管理はできない
  await bob.goto("/");
  await bob.getByTestId("project-item").first().click();
  await bob.getByTestId("project-detail").waitFor();
  assert.equal(await bob.getByTestId("project-members-open").count(), 0);
  assert.equal(await bob.getByTestId("project-edit").count(), 0);
  assert.equal(await bob.getByTestId("project-delete").count(), 0);
  const pid = new URL(bob.url()).pathname.split("/").pop();
  assert.equal((await apiAs(bob, "POST", `/api/projects/${pid}/members`, { email: carolEmail })).status, 403);
  assert.equal((await apiAs(bob, "PATCH", `/api/projects/${pid}`, { name: "x" })).status, 403);
  assert.equal((await apiAs(bob, "DELETE", `/api/projects/${pid}`)).status, 403);

  // Carol（非メンバー）は何も見えない
  assert.equal((await apiAs(carol, "GET", `/api/projects/${pid}/issues`)).status, 404);
  assert.equal((await apiAs(carol, "GET", `/api/projects/${pid}/members`)).status, 404);

  // BobがIssue作成（担当者=Bob）、非メンバーは担当者にできない
  await createIssue(bob, "認証フローを直す", "説明", { assignee: "Bob" });
  assert.match(await bob.getByTestId("issue-detail").innerText(), /担当者: Bob/);
  const issueUrl = bob.url();
  const issueId = issueUrl.split("/").pop();
  const carolId = (await apiAs(carol, "GET", "/api/auth/me")).body.user.id;
  const bad = await apiAs(bob, "PATCH", `/api/projects/${pid}/issues/${issueId}`, { assigneeId: carolId });
  assert.equal(bad.status, 422);

  // コメント（Alice閲覧）
  await bob.getByTestId("comment-body").fill("Bobのコメント");
  await bob.getByTestId("comment-submit").click();
  await bob.getByTestId("comment-item").waitFor();
  await alice.goto(issueUrl);
  await alice.getByTestId("comment-item").waitFor();
  assert.match(await alice.getByTestId("comment-list").innerText(), /Bobのコメント/);
  // コメント投稿でIssue更新日時は変わらない
  const before = (await apiAs(alice, "GET", `/api/projects/${pid}/issues/${issueId}`)).body.issue.updatedAt;
  await bob.getByTestId("comment-body").fill("2件目");
  await bob.getByTestId("comment-submit").click();
  await bob.getByTestId("comment-item").nth(1).waitFor();
  const after2 = (await apiAs(alice, "GET", `/api/projects/${pid}/issues/${issueId}`)).body.issue.updatedAt;
  assert.equal(before, after2);

  // メンバー削除 → 作成物保持・「元メンバー」・未割当
  await alice.goto(projectUrl);
  await alice.getByTestId("project-members-open").click();
  await alice.locator('[data-testid="member-item"]', { hasText: "Bob" }).getByTestId("member-remove").click();
  await alice.waitForFunction(() => document.querySelectorAll('[data-testid="member-item"]').length === 1);
  await alice.goto(issueUrl);
  const text = await alice.getByTestId("issue-detail").innerText();
  assert.match(text, /作成者: 元メンバー/);
  assert.match(text, /担当者: 未割当/);
  await alice.getByTestId("comment-item").first().waitFor();
  assert.match(await alice.getByTestId("comment-list").innerText(), /元メンバー/);
  assert.equal((await apiAs(bob, "GET", `/api/projects/${pid}/issues`)).status, 404);
  for (const p of [alice, bob, carol]) await p.context().close();
});

test("P2: 検索・ページネーション・並び・境界", async () => {
  const page = await newPage(browser);
  await register(page, { name: "Pager", email: `pg-${uid()}@example.test` });
  await page.getByTestId("project-list").waitFor();
  await createProject(page, `P2検索 ${uid()}`);
  const pid = page.url().split("/").pop();
  // APIで25件作成（認証フロー を含むもの3件、記号 % を含むもの1件）
  for (let n = 1; n <= 25; n++) {
    const title = n <= 3 ? `認証フロー ${n}` : n === 4 ? "100% 完了_確認" : `項目 ${String(n).padStart(3, "0")}`;
    const r = await apiAs(page, "POST", `/api/projects/${pid}/issues`, { title, description: n === 5 ? "Login Screen" : "" });
    assert.equal(r.status, 201);
  }
  await page.goto(`/projects/${pid}`);
  await page.getByTestId("issue-item").first().waitFor();
  assert.equal(await page.getByTestId("issue-item").count(), 20);
  await page.getByTestId("issue-page-next").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="issue-item"]').length === 5);
  const ids2 = await page.getByTestId("issue-item").evaluateAll((els) => els.map((e) => e.dataset.id));
  await page.getByTestId("issue-page-previous").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="issue-item"]').length === 20);
  const ids1 = await page.getByTestId("issue-item").evaluateAll((els) => els.map((e) => e.dataset.id));
  assert.equal(new Set([...ids1, ...ids2]).size, 25);

  // 検索: ページ維持
  await page.getByTestId("issue-search-open").click();
  await page.getByTestId("issue-search").fill("認証フロー");
  await page.getByTestId("issue-search-submit").click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="issue-item"]').length === 3);
  // 大文字小文字・説明・複数語AND・記号
  const q = async (term) => (await apiAs(page, "GET", `/api/projects/${pid}/issues?q=${encodeURIComponent(term)}`)).body.total;
  assert.equal(await q("login screen"), 1);
  assert.equal(await q("認証 フロー"), 3);
  assert.equal(await q("認証 login"), 0);
  assert.equal(await q("100%"), 1);
  assert.equal(await q("%"), 1);
  assert.equal(await q("_"), 1);
  assert.equal(await q(""), 25);
  assert.equal(await q("存在しない語"), 0);
  // 0件
  await page.getByTestId("issue-search").fill("存在しない語");
  await page.getByTestId("issue-search-submit").click();
  await page.getByTestId("empty-state").waitFor();
  // 他プロジェクトへ混入しない
  await createProject(page, `別 ${uid()}`);
  await createIssue(page, "認証フロー 別プロジェクト");
  assert.equal(await q("認証フロー"), 3);
  await page.context().close();
});
