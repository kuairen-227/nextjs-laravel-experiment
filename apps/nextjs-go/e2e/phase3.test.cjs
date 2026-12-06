// Phase 3 受け入れ条件（共通仕様 8.3 / 13 Phase 3）
const { describe, it } = require("node:test");
const L = require("./lib.cjs");
const { BASE, T, assert } = L;

const COLORS = { 赤: "#d73a4a", 青: "#1d76db" };

async function createLabel(page, pid, name, colorLabel) {
  await page.goto(`${BASE}/projects/${pid}/labels`);
  await T(page, "label-name").fill(name);
  if (colorLabel) await T(page, "label-color").selectOption(COLORS[colorLabel]);
  await T(page, "label-create").click();
}

async function openIssueByTitle(page, pid, title) {
  await L.openProject(page, pid);
  await page.getByTestId("issue-item").filter({ hasText: title }).first().getByRole("link").click();
  await T(page, "issue-title-view").waitFor();
}

async function attachLabel(page, name) {
  await T(page, "issue-label-select").selectOption({ label: name });
  await T(page, "issue-label-add").click();
  await T(page, "issue-labels").getByText(name).waitFor();
}

async function postComment(page, body) {
  await T(page, "comment-body").fill(body);
  await T(page, "comment-submit").click();
  await page.getByTestId("comment-item").filter({ hasText: body }).waitFor();
}

describe("Phase 3: 計画的拡張", { timeout: 900000 }, () => {
  L.setupBrowser();

  it("ラベルを作成し、Issueへ付与・解除でき、重複・不正な名前は拒否される", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const pid = await L.createProject(a.page, L.uniq("ラベルPJ"));
    await L.openProject(a.page, pid);
    await L.createIssue(a.page, { title: "ラベル付与対象" });

    const name = L.uniq("バグ");
    await createLabel(a.page, pid, name, "赤");
    const item = a.page.getByTestId("label-item").filter({ hasText: name });
    await item.waitFor();
    // 同名（大文字小文字違い含む）・空・空白・51文字は拒否され、一覧は増えない
    await createLabel(a.page, pid, name.toUpperCase());
    assert.match(await T(a.page, "form-error").textContent(), /既に存在/);
    await T(a.page, "label-name").fill("   ");
    await T(a.page, "label-create").click();
    await T(a.page, "form-error").waitFor();
    await T(a.page, "label-name").fill("あ".repeat(51));
    await T(a.page, "label-create").click();
    assert.match(await T(a.page, "form-error").textContent(), /50文字以内/);
    assert.equal(await T(a.page, "label-item").count(), 1);

    // 付与・解除
    await openIssueByTitle(a.page, pid, "ラベル付与対象");
    await attachLabel(a.page, name);
    assert.match(await T(a.page, "issue-labels").textContent(), new RegExp(name));
    // 一覧にも表示される
    await L.openProject(a.page, pid);
    assert.match(await a.page.getByTestId("issue-item").first().textContent(), new RegExp(name));
    await a.page.getByTestId("issue-item").first().getByRole("link").click();
    await a.page.getByRole("button", { name: `ラベル「${name}」を解除` }).click();
    await a.page.waitForFunction((n) => !document.querySelector("[data-testid=issue-labels]").textContent.includes(n), name);
    await a.close();
  });

  it("ラベル削除でIssueとの付与関係も消え、他プロジェクトのラベルはIssueに付与できない", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const p1 = await L.createProject(a.page, L.uniq("PJ1"));
    const p2 = await L.createProject(a.page, L.uniq("PJ2"));
    const l1 = L.uniq("一つ目");
    const l2 = L.uniq("二つ目");
    await createLabel(a.page, p1, l1);
    await a.page.getByTestId("label-item").filter({ hasText: l1 }).waitFor();
    await createLabel(a.page, p2, l2);
    await a.page.getByTestId("label-item").filter({ hasText: l2 }).waitFor();
    await L.openProject(a.page, p1);
    await L.createIssue(a.page, { title: "対象Issue" });
    await openIssueByTitle(a.page, p1, "対象Issue");
    const options = await T(a.page, "issue-label-select").locator("option").allTextContents();
    assert.ok(options.includes(l1));
    assert.ok(!options.includes(l2), "他プロジェクトのラベルは選択肢に出ない");
    await attachLabel(a.page, l1);

    await a.page.goto(`${BASE}/projects/${p1}/labels`);
    await a.page.getByTestId("label-item").filter({ hasText: l1 }).getByTestId("label-delete").click();
    await T(a.page, "empty-state").waitFor();
    await openIssueByTitle(a.page, p1, "対象Issue");
    assert.doesNotMatch(await T(a.page, "issue-labels").textContent(), new RegExp(l1));
    // 他プロジェクトのラベルは参照できず（付与不可）、別プロジェクトの画面にも漏れない
    await a.page.goto(`${BASE}/projects/${p2}/labels`);
    await a.page.getByTestId("label-item").filter({ hasText: l2 }).waitFor();
    await a.close();
  });

  it("状態変更の履歴（変更前後・変更者・日時）が新しい順に出て、同状態への更新では増えない", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const pid = await L.createProject(a.page, L.uniq("履歴PJ"));
    await L.openProject(a.page, pid);
    await L.createIssue(a.page, { title: "履歴対象" });
    await openIssueByTitle(a.page, pid, "履歴対象");
    assert.match(await T(a.page, "status-history").textContent(), /変更履歴はありません/);

    const edit = async (patch) => {
      await T(a.page, "issue-edit").click();
      if (patch.title) await T(a.page, "issue-title").fill(patch.title);
      if (patch.status) await T(a.page, "issue-status").selectOption(patch.status);
      await T(a.page, "issue-save").click();
      await T(a.page, "issue-title-view").waitFor();
    };
    await edit({ status: "Closed" });
    await a.page.getByTestId("status-history-item").first().waitFor();
    await edit({ status: "Closed", title: "履歴対象（同状態で改題）" }); // 状態は同じ
    await edit({ status: "Open" });
    await a.page.waitForFunction(() => document.querySelectorAll("[data-testid=status-history-item]").length === 2);
    const items = a.page.getByTestId("status-history-item");
    assert.equal(await items.count(), 2);
    assert.match(await items.nth(0).textContent(), /Closed → Open/, "新しい順");
    assert.match(await items.nth(1).textContent(), /Open → Closed/);
    assert.match(await items.nth(0).textContent(), /テスト|Alice/);
    assert.match(await items.nth(0).textContent(), /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    await a.close();
  });

  it("固定データのIssueには過去の状態履歴が遡って作られていない", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    await a.page.goto(`${BASE}/projects/project-main/issues/issue-004`); // 固定データでClosed
    await T(a.page, "issue-title-view").waitFor();
    assert.equal((await T(a.page, "issue-status-view").textContent()).trim(), "Closed");
    await a.page.getByText("状態の変更履歴はありません").waitFor();
    assert.equal(await T(a.page, "status-history-item").count(), 0);
    await a.close();
  });

  it("コメントで担当者に通知が作られる（自己コメント・担当者なしは作られない）／既読化／本人以外には見えない", async () => {
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const pid = await L.createProject(a.page, L.uniq("通知PJ"));
    await a.page.goto(`${BASE}/projects/${pid}/members`);
    await T(a.page, "member-email").fill("bob@example.test");
    await T(a.page, "member-add").click();
    await a.page.getByTestId("member-item").filter({ hasText: "Bob" }).waitFor();
    await L.openProject(a.page, pid);
    await L.createIssue(a.page, { title: "担当ありIssue" });
    await L.createIssue(a.page, { title: "担当なしIssue" });
    await openIssueByTitle(a.page, pid, "担当ありIssue");
    await T(a.page, "issue-edit").click();
    await T(a.page, "issue-assignee").selectOption({ label: "Bob" });
    await T(a.page, "issue-save").click();
    await a.page.getByTestId("issue-assignee-view").filter({ hasText: "Bob" }).waitFor();
    const assignedUrl = a.page.url();

    // 担当者なしIssueへのコメント → 通知なし
    await openIssueByTitle(a.page, pid, "担当なしIssue");
    await postComment(a.page, "担当なしへのコメント");

    const b = await L.newPage();
    await L.loginAs(b.page, "bob");
    // Bob自身のコメント → 通知なし
    await b.page.goto(assignedUrl);
    await postComment(b.page, "Bob自身のコメント");
    await b.page.goto(BASE + "/notifications");
    await T(b.page, "empty-state").waitFor();
    assert.equal(await T(b.page, "notification-item").count(), 0);

    // Alice のコメント2件 → Bob に2件
    await a.page.goto(assignedUrl);
    await postComment(a.page, "Aliceのコメント1");
    await postComment(a.page, "Aliceのコメント2");
    await b.page.goto(BASE + "/notifications");
    await T(b.page, "notification-list").waitFor();
    assert.equal(await T(b.page, "notification-item").count(), 2);
    assert.match(await b.page.getByTestId("notification-item").first().textContent(), /担当ありIssue/);
    assert.equal(await b.page.locator("[data-testid=notification-item][data-read=false]").count(), 2);

    // 既読にする（その場）
    await b.page.getByTestId("notification-item").first().getByTestId("notification-read").click();
    await b.page.waitForFunction(() => document.querySelectorAll("[data-testid=notification-item][data-read=true]").length === 1);
    // 通知を開くと対象Issueへ移動し、既読になる
    await b.page.locator("[data-testid=notification-item][data-read=false]").getByTestId("notification-open").click();
    await b.page.waitForURL(new RegExp(`/projects/${pid}/issues/`));
    await T(b.page, "issue-title-view").waitFor();
    assert.equal((await T(b.page, "issue-title-view").textContent()).trim(), "担当ありIssue");
    await b.page.goto(BASE + "/notifications");
    await b.page.waitForFunction(() => document.querySelectorAll("[data-testid=notification-item][data-read=true]").length === 2);

    // 受信者以外（Alice・Dave）には見えない
    await a.page.goto(BASE + "/notifications");
    await T(a.page, "empty-state").waitFor();
    const d = await L.newPage();
    await L.loginAs(d.page, "dave");
    await d.page.goto(BASE + "/notifications");
    await T(d.page, "empty-state").waitFor();
    assert.equal(await d.page.getByText("担当ありIssue").count(), 0);

    // Bobがプロジェクトから外れると、通知の履歴は残るがIssue・プロジェクトの情報は出ない
    await a.page.goto(`${BASE}/projects/${pid}/members`);
    await a.page.locator('[data-testid=member-item][data-id="bob"] [data-testid=member-remove]').click();
    await a.page.locator('[data-testid=member-item][data-id="bob"]').waitFor({ state: "detached" });
    await b.page.goto(BASE + "/notifications");
    await T(b.page, "notification-list").waitFor();
    assert.equal(await T(b.page, "notification-item").count(), 2);
    const text = await b.page.locator("main").innerText();
    assert.doesNotMatch(text, /担当ありIssue|Aliceのコメント|通知PJ/);
    assert.equal(await T(b.page, "notification-open").count(), 0);
    await a.close();
    await b.close();
    await d.close();
  });

  it("キーワード・状態・担当者・ラベルを単独／組み合わせ（AND）で検索でき、「担当者なし」も検索できる", async () => {
    const pid = "project-main";
    const a = await L.newPage();
    await L.loginAs(a.page, "alice");
    const lname = L.uniq("検索ラベル");
    await createLabel(a.page, pid, lname, "青");
    await a.page.getByTestId("label-item").filter({ hasText: lname }).waitFor();
    // 固定データ: 002=Open/charlie, 004=Closed/charlie, 005=Open/未割当
    for (const n of ["002", "004", "005"]) {
      await a.page.goto(`${BASE}/projects/${pid}/issues/issue-${n}`);
      await T(a.page, "issue-title-view").waitFor();
      await attachLabel(a.page, lname);
    }
    await L.openProject(a.page, pid);
    const lblOpt = { label: lname };
    const apply = async () => {
      await T(a.page, "filter-apply").click();
    };
    const reset = async () => {
      await T(a.page, "filter-clear").click();
      await a.page.waitForURL((u) => ![...u.searchParams.keys()].length);
      await L.waitIssueCount(a.page, 20);
    };

    await T(a.page, "filter-label").selectOption(lblOpt);
    await apply();
    await L.waitIssueIds(a.page, ["issue-005", "issue-004", "issue-002"]);
    // ラベル + 状態
    await T(a.page, "filter-status").selectOption("Closed");
    await apply();
    await L.waitIssueIds(a.page, ["issue-004"]);
    // ラベル + 担当者
    await T(a.page, "filter-status").selectOption("");
    await T(a.page, "filter-assignee").selectOption({ label: "Charlie" });
    await apply();
    await L.waitIssueIds(a.page, ["issue-004", "issue-002"]);
    // ラベル + 担当者なし（担当者選択は無効になる）
    await T(a.page, "filter-unassigned").check();
    assert.equal(await T(a.page, "filter-assignee").isDisabled(), true);
    await apply();
    await L.waitIssueIds(a.page, ["issue-005"]);
    // URLに条件が保たれ、再読み込み後も入力状態が復元される
    await a.page.reload();
    await L.waitIssueIds(a.page, ["issue-005"]);
    assert.equal(await T(a.page, "filter-unassigned").isChecked(), true);
    assert.equal(await T(a.page, "filter-label").inputValue() !== "", true);

    // 条件のクリア
    await reset();
    // キーワード + 状態 + 担当者
    await T(a.page, "issue-search").fill("認証フロー");
    await T(a.page, "filter-status").selectOption("Open");
    await T(a.page, "filter-assignee").selectOption({ label: "Charlie" });
    await apply();
    await L.waitIssueIds(a.page, ["issue-002"]);
    await reset();
    // 担当者なし単独（固定データでは 005, 010, 015, 020, 025）
    await T(a.page, "filter-unassigned").check();
    await apply();
    await L.waitIssueIds(a.page, ["issue-025", "issue-020", "issue-015", "issue-010", "issue-005"]);
    // 一致なしは空状態
    await T(a.page, "filter-status").selectOption("Closed");
    await T(a.page, "filter-label").selectOption(lblOpt);
    await T(a.page, "filter-unassigned").uncheck();
    await T(a.page, "filter-assignee").selectOption({ label: "Bob" });
    await apply();
    await L.waitIssueIds(a.page, []);
    await T(a.page, "empty-state").waitFor();
    await reset();
    await a.close();
  });

  it("非メンバーはラベル・履歴・検索を通じてプロジェクト情報を得られない", async () => {
    const d = await L.newPage();
    await L.loginAs(d.page, "dave");
    for (const path of ["/projects/project-main/labels", "/projects/project-main/issues/issue-001", "/projects/project-main?status=Open", "/projects/project-main?unassigned=1"]) {
      await d.page.goto(BASE + path);
      await T(d.page, "not-found").waitFor();
      assert.equal(await T(d.page, "issue-item").count(), 0);
      assert.equal(await T(d.page, "label-item").count(), 0);
      assert.equal(await T(d.page, "status-history").count(), 0);
    }
    await d.close();
  });
});
