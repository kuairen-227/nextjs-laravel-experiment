import { test, expect, type Page } from "@playwright/test";
import {
  PALETTE,
  addMember,
  choose,
  createIssue,
  createProject,
  expectEditSaved,
  expectFormError,
  expectRead,
  openIssue,
  openIssueFilters,
  openIssueViaSearch,
  openLabelManagement,
  openMembers,
  openNotifications,
  openProject,
  registerUser,
  signIn,
  signOut,
} from "./support.js";

// 各テストは独立している。シードのIssueは読み取りと、テスト内で作って消すラベルの付与だけに使う。
// 共通仕様 8.3 の項目との対応をテスト名の接頭辞（P3-n）で示す。

const SEED_ISSUE = "認証フローのログイン画面を作る"; // 作成者Bob・担当者Bob・Open

async function createLabel(page: Page, name: string) {
  await page.getByTestId("label-name").fill(name);
  await page.getByTestId("label-color").selectOption(PALETTE[4]);
  await page.getByTestId("label-create").click();
  await expect(page.getByTestId("label-item").filter({ hasText: name })).toHaveCount(1);
}

/**
 * ラベル操作部品を操作できる状態にする。契約は部品の位置（詳細画面に常にある／編集操作の先にある）を
 * 限定しないため、表示されていなければ issue-edit から進む。
 */
async function revealLabelControl(page: Page) {
  const control = page.getByTestId("issue-labels");
  const edit = page.getByTestId("issue-edit");
  await expect(control.or(edit).first()).toBeVisible();
  if (!(await control.isVisible().catch(() => false))) await edit.click();
  await expect(control).toBeVisible();
}

async function setLabelState(page: Page, label: string, enabled: boolean) {
  await revealLabelControl(page);
  const control = page.getByTestId("issue-labels");
  const tag = await control.evaluate((element) => element.tagName.toLowerCase());
  if (tag === "select") {
    const selected = await control.locator("option:checked").allTextContents();
    const isSelected = selected.some((value) => value.trim() === label);
    if (enabled && !isSelected) await control.selectOption({ label });
    if (!enabled && isSelected) await control.selectOption([]);
    return;
  }
  // チェックボックス群などの場合は、ラベル名のチェックボックスを目的の状態にする。
  const checkbox = page.getByRole("checkbox", { name: label });
  if ((await checkbox.count()) > 0) {
    if (enabled) await checkbox.check();
    else await checkbox.uncheck();
    return;
  }
  await choose(page, "issue-labels", label);
}

/**
 * Issueへのラベル付与状態を画面で確認する。契約は付与状態を画面で確認できることだけを要求し、
 * 表示位置（issue-detail内か、ラベル操作部品の選択状態か）は実装に任せる。
 * ラベル操作部品が表示されていれば、その選択状態で判定し、なければ issue-detail の表示で判定する。
 */
async function expectLabelState(page: Page, label: string, enabled: boolean) {
  const detail = page.getByTestId("issue-detail");
  await expect(detail).toBeVisible();
  const control = page.getByTestId("issue-labels");
  if (await control.isVisible().catch(() => false)) {
    const tag = await control.evaluate((element) => element.tagName.toLowerCase());
    if (tag === "select") {
      const selected = control.locator("option:checked").filter({ hasText: label });
      await expect(selected).toHaveCount(enabled ? 1 : 0);
      return;
    }
    const checkbox = page.getByRole("checkbox", { name: label });
    if (enabled) await expect(checkbox).toBeChecked();
    else {
      await expect
        .poll(async () => (await checkbox.count()) === 0 || !(await checkbox.first().isChecked()))
        .toBe(true);
    }
    return;
  }
  if (enabled) await expect(detail).toContainText(label);
  else await expect(detail).not.toContainText(label);
}

async function saveIfFormIsOpen(page: Page) {
  const save = page.getByTestId("issue-save");
  if (await save.isVisible().catch(() => false)) {
    await save.click();
    await expectEditSaved(page);
  }
}

async function changeStatus(page: Page, status: "Open" | "Closed") {
  await page.getByTestId("issue-edit").click();
  await choose(page, "issue-status", status);
  await page.getByTestId("issue-save").click();
  await expectEditSaved(page);
}

test("P3-1 ラベル: 固定パレット・作成・同名の拒否・付与と解除・削除で付与も消える", async ({ page }) => {
  const labelName = `e2e-label-${Date.now()}`;
  await signIn(page, "alice@example.test");
  await openProject(page, "Issue Tracker開発");
  await openLabelManagement(page);

  // 共通固定パレット（確定した8色）が、この順序でネイティブselectに並ぶ。
  const color = page.getByTestId("label-color");
  await expect(color).toHaveJSProperty("tagName", "SELECT");
  const values = await color.locator("option").evaluateAll((options) =>
    options.map((option) => (option as HTMLOptionElement).value.toLowerCase()).filter((value) => value !== ""),
  );
  expect(values).toEqual(PALETTE);

  await createLabel(page, labelName);

  await page.getByTestId("label-name").fill(labelName);
  await color.selectOption(PALETTE[0]);
  await page.getByTestId("label-create").click();
  await expectFormError(page);
  await expect(page.getByTestId("label-item").filter({ hasText: labelName })).toHaveCount(1);

  await page.goto("/");
  await openProject(page, "Issue Tracker開発");
  await openIssueViaSearch(page, SEED_ISSUE);
  await setLabelState(page, labelName, true);
  await saveIfFormIsOpen(page);
  await expectLabelState(page, labelName, true);

  await setLabelState(page, labelName, false);
  await saveIfFormIsOpen(page);
  await expectLabelState(page, labelName, false);

  await setLabelState(page, labelName, true);
  await saveIfFormIsOpen(page);
  await expectLabelState(page, labelName, true);

  // ラベルを削除すると、Issueへの付与も消える。削除に確認操作は要求しない。
  await page.goto("/");
  await openProject(page, "Issue Tracker開発");
  await openLabelManagement(page);
  await page.getByTestId("label-item").filter({ hasText: labelName }).getByTestId("label-delete").click();
  await expect(page.getByTestId("label-item").filter({ hasText: labelName })).toHaveCount(0);
  await page.goto("/");
  await openProject(page, "Issue Tracker開発");
  await openIssueViaSearch(page, SEED_ISSUE);
  await expectLabelState(page, labelName, false);
});

test("P3-2 状態履歴: 変更ごとに新しい順で記録され、同じ状態への更新では増えない", async ({ page }) => {
  const suffix = Date.now();
  const title = `E2E履歴-${suffix}`;
  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, `E2E履歴-${suffix}`);
  await createIssue(page, projectUrl, title);
  await openIssue(page, title);
  const history = page.getByTestId("status-history-item");
  await expect(history).toHaveCount(0);

  await changeStatus(page, "Closed");
  await expect(history).toHaveCount(1);
  // 各履歴は「変更前 → 変更後」の順で状態を表示する。
  await expect(history.first()).toHaveText(/Open[\s\S]*Closed/);
  await expect(history.first()).toContainText("Alice");
  await expect(page.getByTestId("status-history")).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);

  await changeStatus(page, "Open");
  await expect(history).toHaveCount(2);
  // 新しい順: 先頭が「Closed → Open」、次が「Open → Closed」。
  await expect(history.nth(0)).toHaveText(/Closed[\s\S]*Open/);
  await expect(history.nth(1)).toHaveText(/Open[\s\S]*Closed/);

  // 同じ状態への更新は履歴を作らない。
  await changeStatus(page, "Open");
  await expect(history).toHaveCount(2);
});

test("P3-3 通知: 担当者へコメントごとに1件。自己コメント・担当者なしでは作られず、本人だけが見られ、開くと既読になる", async ({ page }) => {
  const suffix = Date.now();
  const assigneeEmail = `p3-notify-${suffix}@example.test`;
  const title = `E2E通知-${suffix}`;
  const unassignedTitle = `E2E未割当-${suffix}`;
  const items = page.getByTestId("notification-item");

  // 通知の件数が他のテストの影響を受けないよう、担当者には新規ユーザーを使う。
  await registerUser(page, "Notify User", assigneeEmail);
  await signOut(page);

  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, `E2E通知-${suffix}`);
  await openMembers(page);
  await addMember(page, assigneeEmail);
  await expect(page.getByTestId("member-item").filter({ hasText: "Notify User" })).toBeVisible();
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await createIssue(page, projectUrl, title, { assignee: "Notify User" });
  await openIssue(page, title);
  await page.getByTestId("comment-body").fill("Phase 3 notification test");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("Phase 3 notification test");
  await signOut(page);

  // 担当者: 通知は1件。開くとIssueへ移動し、通知一覧で既読になっている。
  await signIn(page, assigneeEmail);
  await openNotifications(page);
  await expect(items).toHaveCount(1);
  await items.first().click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await openNotifications(page);
  await expect(items).toHaveCount(1);
  await expectRead(items.first());

  // 担当者自身のコメントでは通知が増えない。
  await items.first().click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByTestId("comment-body").fill("self comment does not notify");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("self comment does not notify");
  await signOut(page);

  // 担当者なしのIssueへのコメントでは通知が作られない。
  await signIn(page, "alice@example.test");
  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await createIssue(page, projectUrl, unassignedTitle);
  await openIssue(page, unassignedTitle);
  await page.getByTestId("comment-body").fill("unassigned comment does not notify");
  await page.getByTestId("comment-submit").click();
  await expect(page.getByTestId("comment-list")).toContainText("unassigned comment does not notify");
  await signOut(page);

  await signIn(page, assigneeEmail);
  await openNotifications(page);
  await expect(items).toHaveCount(1);

  // 関係のないユーザーには、他人の通知もIssue情報も見えない。
  await signOut(page);
  await signIn(page, "dave@example.test");
  await openNotifications(page);
  await expect(items).toHaveCount(0);
});

test("P3-4 複合検索: キーワード・状態・担当者・ラベルをAND結合し、担当者なしで絞り込める", async ({ page }) => {
  const suffix = Date.now();
  const token = `filter-token-${suffix}`;
  const labelName = `e2e-filter-${suffix}`;
  const titles = {
    match: `${token} match`,
    wrongAssignee: `${token} wrong-assignee`,
    wrongStatus: `${token} wrong-status`,
    wrongLabel: `${token} wrong-label`,
    wrongKeyword: `other-keyword-${suffix}`,
    unassigned: `${token} unassigned`,
  };

  await signIn(page, "alice@example.test");
  const projectUrl = await createProject(page, `E2E複合検索-${suffix}`);
  await openMembers(page);
  await addMember(page, "bob@example.test");
  await expect(page.getByTestId("member-item").filter({ hasText: "Bob" })).toBeVisible();
  await addMember(page, "charlie@example.test");
  await expect(page.getByTestId("member-item").filter({ hasText: "Charlie" })).toBeVisible();

  await page.goto(projectUrl);
  await expect(page.getByTestId("project-detail")).toBeVisible();
  await openLabelManagement(page);
  await createLabel(page, labelName);

  await page.goto(projectUrl);
  await createIssue(page, projectUrl, titles.match, { assignee: "Bob", status: "Open" });
  await createIssue(page, projectUrl, titles.wrongAssignee, { assignee: "Charlie", status: "Open" });
  await createIssue(page, projectUrl, titles.wrongStatus, { assignee: "Bob", status: "Closed" });
  await createIssue(page, projectUrl, titles.wrongLabel, { assignee: "Bob", status: "Open" });
  await createIssue(page, projectUrl, titles.wrongKeyword, { assignee: "Bob", status: "Open" });
  await createIssue(page, projectUrl, titles.unassigned, { status: "Open" });

  // 4件に同じラベルを付け、各検索条件を1つだけ満たさない対照Issueを作る。
  for (const title of [titles.match, titles.wrongAssignee, titles.wrongStatus, titles.wrongKeyword]) {
    await page.goto(projectUrl);
    await openIssue(page, title);
    await setLabelState(page, labelName, true);
    await saveIfFormIsOpen(page);
    await expectLabelState(page, labelName, true);
  }

  const items = page.getByTestId("issue-item");
  await page.goto(projectUrl);
  await openIssueFilters(page);
  await page.getByTestId("filter-keyword").fill(token);
  await choose(page, "filter-status", "Open");
  await choose(page, "filter-assignee", "Bob");
  await choose(page, "filter-label", labelName);
  await page.getByTestId("filter-apply").click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText(titles.match);

  // 担当者なし検索では、このProject唯一の未割当Issueだけが表示される。
  await openIssueFilters(page);
  await page.getByTestId("filter-clear").click();
  await openIssueFilters(page);
  await choose(page, "filter-unassigned", "担当者なし");
  await page.getByTestId("filter-apply").click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText(titles.unassigned);

  // 作成したラベルを削除し、テストデータを後片付けする。
  await page.goto(projectUrl);
  await openLabelManagement(page);
  await page.getByTestId("label-item").filter({ hasText: labelName }).getByTestId("label-delete").click();
  await expect(page.getByTestId("label-item").filter({ hasText: labelName })).toHaveCount(0);
});