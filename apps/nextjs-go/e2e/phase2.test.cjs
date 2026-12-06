// Phase 2 受け入れ条件（共通仕様 8.2 / 13 Phase 2）
const { describe, it } = require("node:test");
const L = require("./lib.cjs");
const { BASE, T, assert } = L;

async function addMember(page, pid, email) {
  await page.goto(`${BASE}/projects/${pid}/members`);
  await T(page, "member-list").waitFor();
  await T(page, "member-email").fill(email);
  await T(page, "member-add").click();
}

const memberIds = async (page) => page.locator("[data-testid=member-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
const issueIds = async (page) => page.locator("[data-testid=issue-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));

describe("Phase 2: 業務機能", { timeout: 600000 }, () => {
  L.setupBrowser();

  it("オーナーはBobとCharlieをメンバーに追加でき、両者がそのプロジェクトを利用できる", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const pid = await L.createProject(a.page, L.uniq("共同PJ"));
    await addMember(a.page, pid, "bob@example.test");
    await a.page.getByTestId("member-item").filter({ hasText: "Bob" }).waitFor();
    await T(a.page, "member-email").fill("  CHARLIE@example.test ");
    await T(a.page, "member-add").click();
    await a.page.getByTestId("member-item").filter({ hasText: "Charlie" }).waitFor();
    assert.deepEqual(await memberIds(a.page), ["alice", "bob", "charlie"]);
    assert.equal(await a.page.locator('[data-testid=member-item][data-id="alice"] [data-testid=member-remove]').count(), 0, "オーナーには削除操作がない");

    for (const who of ["bob", "charlie"]) {
      const m = await L.newPage();
      await L.loginAs(m.page, who);
      assert.equal(await m.page.locator(`[data-testid=project-item][data-id="${pid}"]`).count(), 1);
      assert.match(await m.page.locator(`[data-testid=project-item][data-id="${pid}"]`).textContent(), /メンバー/);
      await L.openProject(m.page, pid);
      await L.createIssue(m.page, { title: `${who}のIssue` });
      await m.close();
    }
    await a.close();
  });

  it("未登録メールと重複追加は拒否され、オーナーはメンバーとして削除できない", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const pid = await L.createProject(a.page, L.uniq("PJ"));
    await addMember(a.page, pid, "ghost@example.test");
    assert.match(await T(a.page, "form-error").textContent(), /登録されていません/);
    await addMember(a.page, pid, "bob@example.test");
    await a.page.getByTestId("member-item").filter({ hasText: "Bob" }).waitFor();
    await T(a.page, "member-email").fill("BOB@example.test");
    await T(a.page, "member-add").click();
    assert.match(await T(a.page, "form-error").textContent(), /既に/);
    await T(a.page, "member-email").fill("alice@example.test");
    await T(a.page, "member-add").click();
    assert.match(await T(a.page, "form-error").textContent(), /既に/);
    assert.deepEqual(await memberIds(a.page), ["alice", "bob"]);
    assert.equal(await T(a.page, "member-remove").count(), 1, "削除できるのはBobのみ");
    await a.close();
  });

  it("一般メンバーはメンバー管理・プロジェクト編集・削除を行えない", async () => {
    const b = await L.newPage();
    await L.loginAs(b.page, "bob");
    // 固定データ: BobはAliceのproject-mainのメンバー
    await L.openProject(b.page, "project-main");
    assert.equal(await T(b.page, "project-edit").count(), 0);
    assert.equal(await T(b.page, "project-delete").count(), 0);
    await b.page.goto(`${BASE}/projects/project-main/members`);
    await T(b.page, "member-list").waitFor();
    assert.equal(await T(b.page, "member-add").count(), 0);
    assert.equal(await T(b.page, "member-email").count(), 0);
    assert.equal(await T(b.page, "member-remove").count(), 0);
    assert.deepEqual(await memberIds(b.page), ["alice", "bob", "charlie"]);
    // 編集画面へ直接アクセスしても変更できない
    await b.page.goto(`${BASE}/projects/project-main/edit`);
    await b.page.getByText("オーナーのみ").waitFor();
    assert.equal(await T(b.page, "project-save").count(), 0);
    assert.equal(await T(b.page, "project-delete").count(), 0);
    await b.close();
  });

  it("Bobは別プロジェクトのIssueにはアクセスできず、複数プロジェクトに参加できる", async () => {
    const b = await L.newPage();
    await L.loginAs(b.page, "bob");
    const ids = await b.page.locator("[data-testid=project-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
    assert.ok(ids.includes("project-main") && ids.includes("project-team-work"), `Bobの参加プロジェクト: ${ids}`);
    assert.ok(!ids.includes("project-other"));
    await b.page.goto(`${BASE}/projects/project-other/issues/other-001`);
    await T(b.page, "not-found").waitFor();
    await b.page.goto(`${BASE}/projects/project-other`);
    await T(b.page, "not-found").waitFor();
    await b.close();
  });

  it("Daveは別プロジェクトの参加者で、Issue Tracker開発にはアクセスできない（URL直打ち・検索を含む）", async () => {
    const d = await L.newPage();
    await L.loginAs(d.page, "dave");
    for (const path of ["/projects/project-main", "/projects/project-main/issues/issue-001", "/projects/project-main/members", "/projects/project-main?q=%E8%AA%8D%E8%A8%BC"]) {
      await d.page.goto(BASE + path);
      await T(d.page, "not-found").waitFor();
      assert.equal(await d.page.getByText("認証フローのログイン画面を作る").count(), 0);
      assert.equal(await T(d.page, "issue-item").count(), 0);
    }
    // 自分のプロジェクト内では自分のIssueだけが検索に出る
    await L.openProject(d.page, "project-other");
    await T(d.page, "issue-search").fill("認証フロー");
    await T(d.page, "issue-search-submit").click();
    await d.page.waitForURL(/q=/);
    await L.waitIssueIds(d.page, ["other-001"]);
    await d.close();
  });

  it("担当者に同一プロジェクトのメンバーを設定でき、選択肢に非メンバーは出ない", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    await L.openProject(a.page, "project-main");
    await a.page.getByTestId("issue-item").first().getByRole("link").click();
    await T(a.page, "issue-edit").click();
    const options = await T(a.page, "issue-assignee").locator("option").allTextContents();
    assert.deepEqual(options.sort(), ["Alice", "Bob", "Charlie", "未割当"].sort());
    assert.ok(!options.includes("Dave"));
    await T(a.page, "issue-assignee").selectOption({ label: "Charlie" });
    await T(a.page, "issue-save").click();
    await a.page.getByTestId("issue-assignee-view").filter({ hasText: "Charlie" }).waitFor();
    await T(a.page, "issue-edit").click();
    await T(a.page, "issue-assignee").selectOption({ label: "未割当" });
    await T(a.page, "issue-save").click();
    await a.page.getByTestId("issue-assignee-view").filter({ hasText: "未割当" }).waitFor();
    await a.close();
  });

  it("メンバーはコメントを投稿でき、他のメンバーが閲覧できる／不正な本文は拒否／HTMLはエスケープされる", async () => {
    const pid = "project-main";
    const b = await L.newPage();
    await L.loginAs(b.page, "bob");
    await b.page.goto(`${BASE}/projects/${pid}/issues/issue-003`);
    await T(b.page, "issue-title-view").waitFor();
    const body = `${L.uniq("コメント")} <b>太字</b><script>window.__x=1</script>`;
    await T(b.page, "comment-body").fill("   ");
    await T(b.page, "comment-submit").click();
    await T(b.page, "form-error").waitFor();
    await T(b.page, "comment-body").fill("あ".repeat(2001));
    await T(b.page, "comment-submit").click();
    assert.match(await T(b.page, "form-error").textContent(), /2000文字以内/);
    await T(b.page, "comment-body").fill(body);
    await T(b.page, "comment-submit").click();
    const item = b.page.getByTestId("comment-item").filter({ hasText: "太字" });
    await item.waitFor();
    assert.equal((await item.getByTestId("comment-text").textContent()).trim(), body.trim());
    assert.equal(await item.locator("b, script").count(), 0, "HTMLは要素として解釈されない");
    assert.equal(await b.page.evaluate(() => window.__x), undefined);
    assert.match(await item.textContent(), /Bob/);

    const c = await L.newPage();
    await L.loginAs(c.page, "charlie");
    await c.page.goto(`${BASE}/projects/${pid}/issues/issue-003`);
    await c.page.getByTestId("comment-item").filter({ hasText: "太字" }).waitFor();
    await b.close();
    await c.close();

    const d = await L.newPage();
    await L.loginAs(d.page, "dave");
    await d.page.goto(`${BASE}/projects/${pid}/issues/issue-003`);
    await T(d.page, "not-found").waitFor();
    assert.equal(await T(d.page, "comment-list").count(), 0);
    assert.equal(await d.page.getByText("太字").count(), 0);
    await d.close();
  });

  it("メンバー削除後も作成Issue・コメントは残り「元メンバー」と表示され、担当中Issueは未割当に戻る", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const pid = await L.createProject(a.page, L.uniq("削除検証PJ"));
    await addMember(a.page, pid, "bob@example.test");
    await a.page.getByTestId("member-item").filter({ hasText: "Bob" }).waitFor();

    const b = await L.newPage();
    await L.loginAs(b.page, "bob");
    await L.openProject(b.page, pid);
    await L.createIssue(b.page, { title: "Bob作成の課題" });
    await b.page.getByTestId("issue-item").filter({ hasText: "Bob作成の課題" }).getByRole("link").click();
    await T(b.page, "comment-body").fill("Bobのコメント");
    await T(b.page, "comment-submit").click();
    await b.page.getByTestId("comment-item").filter({ hasText: "Bobのコメント" }).waitFor();
    const issueUrl = b.page.url();

    // Alice のIssueをBobに割り当てる
    await L.openProject(a.page, pid);
    await L.createIssue(a.page, { title: "Alice作成の課題" });
    await a.page.getByTestId("issue-item").filter({ hasText: "Alice作成の課題" }).getByRole("link").click();
    await T(a.page, "issue-edit").click();
    await T(a.page, "issue-assignee").selectOption({ label: "Bob" });
    await T(a.page, "issue-save").click();
    await a.page.getByTestId("issue-assignee-view").filter({ hasText: "Bob" }).waitFor();
    const aliceIssueUrl = a.page.url();

    // Bob を外す
    await a.page.goto(`${BASE}/projects/${pid}/members`);
    await a.page.locator('[data-testid=member-item][data-id="bob"] [data-testid=member-remove]').click();
    await a.page.locator('[data-testid=member-item][data-id="bob"]').waitFor({ state: "detached" });

    await a.page.goto(aliceIssueUrl);
    await a.page.getByTestId("issue-assignee-view").filter({ hasText: "未割当" }).waitFor();
    await a.page.goto(issueUrl);
    assert.match(await T(a.page, "issue-creator").textContent(), /Bob（元メンバー）/);
    assert.match(await a.page.getByTestId("comment-item").first().textContent(), /Bob（元メンバー）/);
    assert.match(await a.page.getByTestId("comment-item").first().textContent(), /Bobのコメント/);

    // Bob はもうアクセスできない
    await b.page.reload();
    await T(b.page, "not-found").waitFor();
    await a.close();
    await b.close();
  });

  it("タイトル・説明で検索でき、別プロジェクトの同語Issueは混入しない（0件・AND・大小無視・記号）", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    await L.openProject(a.page, "project-main");
    const search = async (q) => {
      await T(a.page, "issue-search").fill(q);
      await T(a.page, "issue-search-submit").click();
      await a.page.waitForURL((u) => (u.searchParams.get("q") ?? "") === q.trim());
    };
    await search("認証フロー");
    await L.waitIssueIds(a.page, ["issue-002", "issue-001"]);
    await search("セッション"); // 説明のみに含まれる
    await L.waitIssueIds(a.page, ["issue-001"]);
    await search("認証フロー エラー");
    await L.waitIssueIds(a.page, ["issue-002"]);
    await search("ISSUE 003");
    await L.waitIssueIds(a.page, ["issue-003"]);
    await search("存在しないキーワードzzz");
    await L.waitIssueIds(a.page, []);
    await T(a.page, "empty-state").waitFor();
    assert.match(await T(a.page, "empty-state").textContent(), /一致するIssueはありません/);
    assert.equal(await T(a.page, "issue-item").count(), 0);
    await search("%");
    await L.waitIssueIds(a.page, []); // 記号は通常の文字として扱う（ワイルドカードにしない）
    await search("");
    await L.waitIssueCount(a.page, 20);
    await a.close();
  });

  it("25件のIssueを20件/ページで表示し、ページ移動しても検索条件とプロジェクトが維持され、並びは決定的", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    await L.openProject(a.page, "project-main");
    let ids = await issueIds(a.page);
    assert.equal(ids.length, 20);
    assert.equal(ids[0], "issue-025", "更新日時の降順");
    assert.equal(await T(a.page, "issue-page-previous").isDisabled(), true);
    await T(a.page, "issue-page-next").click();
    await a.page.waitForURL(/page=2/);
    await L.waitIssueIds(a.page, ["issue-005", "issue-004", "issue-003", "issue-002", "issue-001"]);
    const ids2 = await issueIds(a.page);
    assert.deepEqual(ids2, ["issue-005", "issue-004", "issue-003", "issue-002", "issue-001"]);
    assert.equal(new Set([...ids, ...ids2]).size, 25, "重複・欠落なし");
    assert.equal(await T(a.page, "issue-page-next").isDisabled(), true);
    assert.match(a.page.url(), /project-main/);
    await T(a.page, "issue-page-previous").click();
    await L.waitIssueCount(a.page, 20);

    // 検索 + ページング（"issue" を含むのは 003〜025 の23件）
    await T(a.page, "issue-search").fill("issue");
    await T(a.page, "issue-search-submit").click();
    await a.page.waitForURL(/q=issue/);
    await L.waitIssueCount(a.page, 20);
    await T(a.page, "issue-page-next").click();
    await a.page.waitForURL(/q=issue&page=2/);
    await L.waitIssueCount(a.page, 3);
    assert.equal(await T(a.page, "issue-search").inputValue(), "issue", "検索語がページ移動後も保持される");
    // Issue詳細から戻っても条件は維持される（ブラウザの戻る）
    await a.page.getByTestId("issue-item").first().getByRole("link").click();
    await T(a.page, "issue-title-view").waitFor();
    await a.page.goBack();
    await a.page.waitForURL(/q=issue&page=2/);
    await L.waitIssueCount(a.page, 3);
    await a.close();
  });

  it("空のプロジェクトでは空状態が表示される（Phase 2: メンバー画面・コメント）", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    await L.openProject(a.page, "project-team-work");
    await T(a.page, "empty-state").waitFor();
    assert.match(await T(a.page, "empty-state").textContent(), /Issueを作成/);
    assert.equal(await T(a.page, "issue-pagination").count(), 0);
    await a.close();
  });
});
