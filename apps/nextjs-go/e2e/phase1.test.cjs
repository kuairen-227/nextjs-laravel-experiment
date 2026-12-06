// Phase 1 受け入れ条件（共通仕様 8.1 / 13 Phase 1）
const { describe, it } = require("node:test");
const L = require("./lib.cjs");
const { BASE, T, assert } = L;

describe("Phase 1: 基本機能", { timeout: 300000 }, () => {
  L.setupBrowser();

  it("新しいメールアドレスで登録でき、自動ログインされる／重複メールは拒否される", async () => {
    const { page, close } = await L.newPage();
    const { email } = await L.freshUser(page, "Eve");
    assert.equal((await T(page, "current-user").textContent()).trim(), "Eve");
    await L.logout(page);
    // 大文字小文字違いの同一メールは拒否
    await L.register(page, { name: "Eve2", email: email.toUpperCase(), password: "password123" });
    await T(page, "form-error").waitFor();
    assert.match(await T(page, "form-error").textContent(), /既に登録/);
    assert.match(page.url(), /\/register/);
    await close();
  });

  it("登録の入力検証（空・空白のみ・短いパスワード・不正メール）は拒否される", async () => {
    const { page, close } = await L.newPage();
    await page.goto(BASE + "/register");
    await T(page, "register-submit").click();
    await T(page, "form-error").waitFor();
    await T(page, "register-name").fill("   ");
    await T(page, "register-email").fill("bad");
    await T(page, "register-password").fill("short");
    await T(page, "register-submit").click();
    const msg = await T(page, "form-error").textContent();
    assert.match(msg, /名前/);
    assert.match(msg, /メールアドレス/);
    assert.match(msg, /パスワード/);
    assert.match(page.url(), /\/register/);
    await close();
  });

  it("正しい認証情報でログイン／ログアウトでき、誤った情報では共通エラー", async () => {
    const { page, close } = await L.newPage();
    await L.login(page, "alice@example.test", "wrong-password");
    await T(page, "form-error").waitFor();
    const wrongPw = (await T(page, "form-error").textContent()).trim();
    await L.login(page, "nobody@example.test", "wrong-password");
    await T(page, "form-error").waitFor();
    const unknown = (await T(page, "form-error").textContent()).trim();
    assert.equal(wrongPw, unknown, "メールアドレスの登録有無を明かさない");
    await L.loginAs(page, "alice");
    await L.logout(page);
    await close();
  });

  it("ログアウト後に戻る操作をしても保護情報は表示されない", async () => {
    const { page, close } = await L.newPage();
    await L.loginAs(page, "alice");
    await page.goto(BASE + "/projects/project-main");
    await T(page, "project-title").waitFor();
    await L.logout(page);
    await page.goBack();
    await page.waitForURL(/\/login/);
    assert.equal(await T(page, "project-title").count(), 0);
    assert.equal(await T(page, "project-list").count(), 0);
    assert.equal(await page.getByText("Issue Tracker開発").count(), 0);
    await close();
  });

  it("未ログインで保護ページを開くとログイン画面へ誘導され、ログイン後に元の画面へ戻る", async () => {
    const { page, close } = await L.newPage();
    await page.goto(BASE + "/projects/project-main");
    await page.waitForURL(/\/login\?next=/);
    assert.equal(await T(page, "project-title").count(), 0);
    await page.getByLabel("メールアドレス").fill("alice@example.test");
    await page.getByLabel("パスワード").fill(L.PASSWORD);
    await T(page, "login-submit").click();
    await T(page, "project-title").waitFor();
    assert.match(page.url(), /\/projects\/project-main$/);
    await close();
  });

  it("プロジェクトを作成するとオーナーとして表示される／空一覧には空状態と次の操作が出る", async () => {
    const { page, close } = await L.newPage();
    await L.freshUser(page);
    await T(page, "empty-state").waitFor();
    assert.match(await T(page, "empty-state").textContent(), /プロジェクトを作成/);
    const name = L.uniq("PJ");
    const id = await L.createProject(page, name, "説明です");
    const item = page.locator(`[data-testid=project-item][data-id="${id}"]`);
    assert.match(await item.textContent(), /オーナー/);
    assert.equal(await T(page, "empty-state").count(), 0);
    await item.getByRole("link", { name }).click();
    await T(page, "project-title").waitFor();
    assert.equal((await T(page, "project-owner").textContent()).trim(), "テスト太郎");
    // Issueが無いプロジェクトの空状態
    await T(page, "empty-state").waitFor();
    assert.match(await T(page, "empty-state").textContent(), /Issueを作成/);
    await close();
  });

  it("プロジェクト名の検証（空・空白のみ）は拒否され、データは増えない", async () => {
    const { page, close } = await L.newPage();
    await L.freshUser(page);
    await T(page, "project-create").click();
    await T(page, "project-name").fill("   　 ");
    await T(page, "project-save").click();
    await T(page, "form-error").waitFor();
    await T(page, "project-name").fill("");
    await T(page, "project-save").click();
    await T(page, "form-error").waitFor();
    assert.equal(await T(page, "project-item").count(), 0);
    await close();
  });

  it("プロジェクト情報を編集できる", async () => {
    const { page, close } = await L.newPage();
    await L.freshUser(page);
    const id = await L.createProject(page, L.uniq("PJ"));
    await L.openProject(page, id);
    await T(page, "project-edit").click();
    await T(page, "project-name").fill("改名したプロジェクト");
    await T(page, "project-description").fill("新しい説明");
    await T(page, "project-save").click();
    await T(page, "project-title").waitFor();
    assert.equal((await T(page, "project-title").textContent()).trim(), "改名したプロジェクト");
    assert.match(await T(page, "project-desc").textContent(), /新しい説明/);
    // 空名での更新は拒否され、保存済みの名前は変わらない
    await T(page, "project-edit").click();
    await T(page, "project-name").fill("  ");
    await T(page, "project-save").click();
    await T(page, "form-error").waitFor();
    await page.goto(`${BASE}/projects/${id}`);
    assert.equal((await T(page, "project-title").textContent()).trim(), "改名したプロジェクト");
    await close();
  });

  it("プロジェクト削除は確認が必要で、取消では削除されず、確定で子データごと消える", async () => {
    const { page, close } = await L.newPage();
    await L.freshUser(page);
    const id = await L.createProject(page, "削除対象PJ");
    await L.openProject(page, id);
    await L.createIssue(page, { title: "子Issue" });
    await T(page, "project-delete").click();
    await T(page, "project-delete-cancel").click();
    assert.equal(await T(page, "project-delete-confirm").count(), 0);
    await page.reload();
    await T(page, "issue-list").waitFor();
    // 編集画面からも削除でき、確定で一覧から消える
    await T(page, "project-edit").click();
    await T(page, "project-delete").click();
    await T(page, "project-delete-confirm").click();
    await page.waitForURL(/\/projects$/);
    await T(page, "empty-state").waitFor();
    await page.goto(`${BASE}/projects/${id}`);
    await T(page, "not-found").waitFor();
    await close();
  });

  it("Issueの作成・一覧・詳細・編集・状態変更・再オープン・削除ができる", async () => {
    const { page, close } = await L.newPage();
    await L.freshUser(page);
    const pid = await L.createProject(page, L.uniq("PJ"));
    await L.openProject(page, pid);

    const item = await L.createIssue(page, { title: "最初のIssue", description: "詳細な説明\n2行目" });
    assert.match(await item.textContent(), /Open/);
    await item.getByRole("link", { name: "最初のIssue" }).click();
    await T(page, "issue-title-view").waitFor();
    assert.match(await T(page, "issue-description-view").textContent(), /詳細な説明/);
    assert.match(await T(page, "issue-creator").textContent(), /テスト太郎/);
    assert.match(await T(page, "issue-updated-at").textContent(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);

    // 編集 + Closed
    await T(page, "issue-edit").click();
    await T(page, "issue-title").fill("タイトル変更");
    await T(page, "issue-status").selectOption("Closed");
    await T(page, "issue-save").click();
    await T(page, "issue-title-view").waitFor();
    assert.equal((await T(page, "issue-title-view").textContent()).trim(), "タイトル変更");
    assert.equal((await T(page, "issue-status-view").textContent()).trim(), "Closed");
    // 再オープン
    await T(page, "issue-edit").click();
    await T(page, "issue-status").selectOption("Open");
    await T(page, "issue-save").click();
    await page.getByTestId("issue-status-view").filter({ hasText: "Open" }).waitFor();

    // 削除: 取消 → 確定
    await T(page, "issue-delete").click();
    await T(page, "issue-delete-cancel").click();
    await T(page, "issue-title-view").waitFor();
    await T(page, "issue-delete").click();
    await T(page, "issue-delete-confirm").click();
    await T(page, "project-title").waitFor();
    await T(page, "empty-state").waitFor();
    assert.equal(await T(page, "issue-item").count(), 0);
    await close();
  });

  it("タイトル未入力・空白のみ・上限超過のIssueは拒否され、保存済みデータは変わらない", async () => {
    const { page, close } = await L.newPage();
    await L.freshUser(page);
    const pid = await L.createProject(page, L.uniq("PJ"));
    await L.openProject(page, pid);
    await T(page, "issue-create").click();
    await T(page, "issue-title").fill("");
    await T(page, "issue-save").click();
    await T(page, "form-error").waitFor();
    await T(page, "issue-title").fill("　  ");
    await T(page, "issue-save").click();
    await T(page, "form-error").waitFor();
    await T(page, "issue-title").fill("あ".repeat(201));
    await T(page, "issue-save").click();
    assert.match(await T(page, "form-error").textContent(), /200文字以内/);
    assert.equal(await T(page, "issue-item").count(), 0);

    await T(page, "issue-title").fill("正常なIssue");
    await T(page, "issue-save").click();
    const item = page.getByTestId("issue-item").filter({ hasText: "正常なIssue" });
    await item.waitFor();
    await item.getByRole("link").click();
    await T(page, "issue-edit").click();
    await T(page, "issue-title").fill("   ");
    await T(page, "issue-save").click();
    await T(page, "form-error").waitFor();
    await page.reload();
    assert.equal((await T(page, "issue-title-view").textContent()).trim(), "正常なIssue");
    await close();
  });

  it("他ユーザーのプロジェクト・Issueは見えず、存在しない対象と同じ「見つかりません」になる", async () => {
    const { page, close } = await L.newPage();
    await L.loginAs(page, "alice");
    assert.equal(await page.locator('[data-testid=project-item][data-id="project-main"]').count(), 1);
    assert.equal(await page.locator('[data-testid=project-item][data-id="project-other"]').count(), 0);
    assert.equal(await page.getByText("別プロジェクト").count(), 0);

    const texts = [];
    for (const path of ["/projects/project-other", "/projects/project-other/issues/other-001", "/projects/project-main/issues/other-001", "/projects/project-other/edit", "/projects/no-such-project", "/projects/project-main/issues/no-such-issue"]) {
      await page.goto(BASE + path);
      await T(page, "not-found").waitFor();
      const body = await page.locator("main").innerText();
      assert.doesNotMatch(body, /認証フロー|別プロジェクト|Error|stack|at \w+\.\w+/);
      texts.push(body);
    }
    assert.equal(new Set(texts).size, 1, "存在しない対象と権限のない対象は同じ表示");
    // 存在しない画面
    await page.goto(BASE + "/no/such/page");
    await T(page, "not-found").waitFor();
    await close();
  });

  it("別ユーザー(Dave)は自分のプロジェクトだけを見られ、Aliceのプロジェクトは見えない", async () => {
    const { page, close } = await L.newPage();
    await L.loginAs(page, "dave");
    assert.equal(await page.locator('[data-testid=project-item][data-id="project-other"]').count(), 1);
    assert.equal(await page.locator('[data-testid=project-item][data-id="project-main"]').count(), 0);
    await page.goto(BASE + "/projects/project-main");
    await T(page, "not-found").waitFor();
    await close();
  });
});
