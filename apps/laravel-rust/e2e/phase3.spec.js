const { test, expect } = require('playwright/test')
const { resetFixture, login } = require('./helpers')

test.beforeEach(() => resetFixture(3))

async function addLabel(page, project, name, colorLabel, { expectListed = true } = {}) {
  await page.goto(`/projects/${project}/labels`)
  await page.getByTestId('label-name').fill(name)
  if (colorLabel) await page.getByTestId('label-color').selectOption({ label: colorLabel })
  await page.getByTestId('label-create').click()
  // wait until the label is really listed (the POST must finish before navigating away)
  if (expectListed) await expect(page.getByTestId('label-list')).toContainText(name.trim())
}

async function setLabels(page, project, issue, names) {
  await page.goto(`/projects/${project}/issues/${issue}/edit`)
  const group = page.getByTestId('issue-labels')
  for (const cb of await group.getByRole('checkbox').all()) await cb.uncheck()
  for (const n of names) await group.getByRole('checkbox', { name: n }).check()
  await page.getByTestId('issue-save').click()
  await expect(page.getByTestId('issue-assignee-name')).toBeVisible()
}

const issueIds = (page) => page.getByTestId('issue-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')).sort())

test.describe('Phase 3: ラベル', () => {
  test('ラベルを作成・一覧でき、同名（大文字小文字違い）・空・長すぎる名前は拒否される', async ({ page }) => {
    await login(page, 'alice')
    await addLabel(page, 'project-main', 'Bug', '赤')
    await expect(page.getByTestId('label-list')).toContainText('Bug')
    await addLabel(page, 'project-main', ' bUG ', '青', { expectListed: false })
    await expect(page.getByTestId('form-error')).toContainText('既に存在')
    await page.getByTestId('label-name').fill('   ')
    await page.getByTestId('label-create').click()
    await expect(page.getByTestId('form-error')).toContainText('ラベル名を入力してください')
    await page.getByTestId('label-name').fill('あ'.repeat(51))
    await page.getByTestId('label-create').click()
    await expect(page.getByTestId('form-error')).toContainText('50文字以内')
    await expect(page.getByTestId('label-item')).toHaveCount(1)
    // the same name is fine in another project
    await addLabel(page, 'project-team-work', 'Bug', '緑')
    await expect(page.getByTestId('label-item')).toHaveCount(1)
    // palette is fixed
    const colors = await page.getByTestId('label-color').locator('option').allTextContents()
    expect(colors).toEqual(['赤', '桃', '黄', '緑', '青', '紫', '灰', '水色'])
    const values = await page.getByTestId('label-color').locator('option').evaluateAll((els) => els.map((e) => e.value))
    expect(values).toEqual(['#d73a4a', '#e99695', '#fbca04', '#0e8a16', '#1d76db', '#5319e7', '#6a737d', '#c5def5'])
  })

  test('Issueにラベルを付与・解除でき、詳細と一覧に表示される。他プロジェクトのラベルは選べない', async ({ page }) => {
    await login(page, 'alice')
    await addLabel(page, 'project-main', 'バグ', '赤')
    await addLabel(page, 'project-main', '機能', '青')
    await addLabel(page, 'project-team-work', '他所', '緑')

    await setLabels(page, 'project-main', 'issue-025', ['バグ', '機能'])
    await expect(page.getByTestId('issue-labels')).toContainText('バグ')
    await expect(page.getByTestId('issue-labels')).toContainText('機能')
    await page.goto('/projects/project-main')
    await expect(page.locator('[data-testid=issue-item][data-id=issue-025]')).toContainText('バグ')

    // another project's label is not offered
    await page.goto('/projects/project-main/issues/issue-025/edit')
    await expect(page.getByTestId('issue-labels')).not.toContainText('他所')

    await setLabels(page, 'project-main', 'issue-025', ['機能'])
    await expect(page.getByTestId('issue-labels')).not.toContainText('バグ')
    await expect(page.getByTestId('issue-labels')).toContainText('機能')
    await setLabels(page, 'project-main', 'issue-025', [])
    await expect(page.getByTestId('issue-labels')).toContainText('ラベルなし')
  })

  test('作成フォームでもラベルを付けられる', async ({ page }) => {
    await login(page, 'alice')
    await addLabel(page, 'project-main', 'バグ', '赤')
    await page.goto('/projects/project-main/issues/new')
    await page.getByTestId('issue-title').fill('ラベル付きIssue')
    await page.getByTestId('issue-labels').getByRole('checkbox', { name: 'バグ' }).check()
    await page.getByTestId('issue-save').click()
    await expect(page.getByTestId('issue-labels')).toContainText('バグ')
  })

  test('ラベルを削除するとIssueとの付与関係も消える', async ({ page }) => {
    await login(page, 'alice')
    await addLabel(page, 'project-main', 'バグ', '赤')
    await setLabels(page, 'project-main', 'issue-025', ['バグ'])
    await page.goto('/projects/project-main/labels')
    await page.getByTestId('label-delete').click()
    await expect(page.getByTestId('label-item')).toHaveCount(0)
    await page.goto('/projects/project-main/issues/issue-025')
    await expect(page.getByTestId('issue-labels')).toContainText('ラベルなし')
    await page.goto('/projects/project-main')
    await expect(page.locator('[data-testid=issue-item][data-id=issue-025]')).not.toContainText('バグ')
    await expect(page.getByTestId('filter-label').locator('option')).toHaveCount(1) // "すべて" only
  })

  test('非参加者はラベル管理を開けない', async ({ page }) => {
    await login(page, 'dave')
    await page.goto('/projects/project-main/labels')
    await expect(page.getByTestId('not-found')).toBeVisible()
    await expect(page.getByTestId('label-list')).toHaveCount(0)
  })
})

test.describe('Phase 3: 状態変更履歴', () => {
  test('状態変更ごとに変更前後・変更者・日時が新しい順に残り、同じ状態では増えない', async ({ page, browser }) => {
    await login(page, 'alice')
    await page.goto('/projects/project-main/issues/issue-001')
    await expect(page.getByTestId('status-history')).toContainText('履歴はありません')
    await expect(page.getByTestId('status-history-item')).toHaveCount(0)

    const setStatus = async (p, status, title) => {
      await p.goto('/projects/project-main/issues/issue-001/edit')
      if (title) await p.getByTestId('issue-title').fill(title)
      await p.getByTestId('issue-status').selectOption(status)
      await p.getByTestId('issue-save').click()
      await expect(p.getByTestId('status-history')).toBeVisible()
    }
    await setStatus(page, 'Open', '同じ状態でタイトルだけ変更')
    await expect(page.getByTestId('status-history-item')).toHaveCount(0)
    await setStatus(page, 'Closed')
    await expect(page.getByTestId('status-history-item')).toHaveCount(1)

    const ctx = await browser.newContext()
    const bob = await ctx.newPage()
    await login(bob, 'bob')
    await setStatus(bob, 'Open')
    await ctx.close()

    await page.reload()
    const items = page.getByTestId('status-history-item')
    await expect(items).toHaveCount(2)
    await expect(items.nth(0)).toContainText('Closed')
    await expect(items.nth(0)).toContainText('Open')
    await expect(items.nth(0)).toContainText('Bob') // newest first: Bob re-opened it
    await expect(items.nth(1)).toContainText('Alice')
    await expect(items.nth(0)).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/)
    // the first entry is Open -> Closed
    await expect(items.nth(1).locator('.badge').first()).toHaveText('Open')
    await expect(items.nth(1).locator('.badge').nth(1)).toHaveText('Closed')
  })
})

test.describe('Phase 3: 通知', () => {
  const comment = async (page, issue, text) => {
    await page.goto(`/projects/project-main/issues/${issue}`)
    await page.getByTestId('comment-body').fill(text)
    await page.getByTestId('comment-submit').click()
    await expect(page.getByTestId('comment-list')).toContainText(text)
  }

  test('コメントで担当者に通知が1件ずつ作られ、通知から対象Issueへ移動すると既読になる', async ({ page, browser }) => {
    await login(page, 'alice')
    await comment(page, 'issue-001', '一件目') // assignee: Bob
    await comment(page, 'issue-001', '二件目')

    const ctx = await browser.newContext()
    const bob = await ctx.newPage()
    await login(bob, 'bob')
    await bob.getByRole('link', { name: '通知' }).click()
    const items = bob.getByTestId('notification-item')
    await expect(items).toHaveCount(2)
    await expect(items.first()).toContainText('Alice')
    await expect(items.first()).toContainText('認証フローのログイン画面を作る')
    await expect(items.first()).toHaveAttribute('data-read', 'false')
    await expect(items.first()).toContainText('未読')

    // mark one as read without leaving
    await items.nth(1).getByTestId('notification-read').click()
    await expect(items.nth(1)).toHaveAttribute('data-read', 'true')
    await expect(items.nth(0)).toHaveAttribute('data-read', 'false')

    // open the other: lands on the issue, and it is read afterwards
    await items.first().getByRole('link').click()
    await expect(bob).toHaveURL(/\/projects\/project-main\/issues\/issue-001$/)
    await expect(bob.getByRole('heading', { name: '認証フローのログイン画面を作る' })).toBeVisible()
    await bob.goto('/notifications')
    await expect(bob.locator('[data-testid=notification-item][data-read=true]')).toHaveCount(2)
    await ctx.close()
  })

  test('担当者なし・自分自身へのコメントでは通知されず、他の人の通知は見えない', async ({ page, browser }) => {
    await login(page, 'alice')
    await comment(page, 'issue-005', '担当者なし') // unassigned
    await comment(page, 'issue-002', 'Charlieへ') // assignee: Charlie

    const ctx = await browser.newContext()
    const bob = await ctx.newPage()
    await login(bob, 'bob')
    await comment(bob, 'issue-001', '自分の担当に自分でコメント')
    await bob.goto('/notifications')
    await expect(bob.getByTestId('empty-state')).toBeVisible()
    await expect(bob.getByTestId('notification-item')).toHaveCount(0)
    await ctx.close()

    const ctx2 = await browser.newContext()
    const charlie = await ctx2.newPage()
    await login(charlie, 'charlie')
    await charlie.goto('/notifications')
    await expect(charlie.getByTestId('notification-item')).toHaveCount(1)
    await expect(charlie.getByTestId('notification-list')).toContainText('認証フローのエラー表示を確認する')
    await ctx2.close()

    const ctx3 = await browser.newContext()
    const dave = await ctx3.newPage()
    await login(dave, 'dave')
    await dave.goto('/notifications')
    await expect(dave.getByTestId('empty-state')).toBeVisible()
    await expect(dave.getByText('認証フロー')).toHaveCount(0)
    await ctx3.close()
  })
})

test.describe('Phase 3: 複合検索', () => {
  test('状態・担当者・担当者なし・ラベル・キーワードをAND結合で絞り込める', async ({ page }) => {
    await login(page, 'alice')
    await addLabel(page, 'project-main', 'バグ', '赤')
    await setLabels(page, 'project-main', 'issue-001', ['バグ'])
    await setLabels(page, 'project-main', 'issue-002', ['バグ'])
    await setLabels(page, 'project-main', 'issue-020', ['バグ'])
    await page.goto('/projects/project-main')

    const apply = async () => {
      await page.getByTestId('filter-apply').click()
      await page.waitForLoadState('networkidle')
    }

    await page.getByTestId('filter-status').selectOption('Closed')
    await apply()
    await expect.poll(() => issueIds(page)).toEqual(['issue-004', 'issue-008', 'issue-012', 'issue-016', 'issue-020', 'issue-024'])

    await page.getByTestId('filter-assignee').selectOption({ label: 'Charlie' })
    await apply()
    await expect.poll(() => issueIds(page)).toEqual(['issue-004', 'issue-008', 'issue-012', 'issue-016', 'issue-024'])

    await page.getByTestId('filter-assignee').selectOption({ label: 'Bob' })
    await apply()
    await expect(page.getByTestId('empty-state')).toBeVisible() // Bob has no Closed issue
    await expect(page.getByTestId('issue-item')).toHaveCount(0)

    await page.getByTestId('filter-clear').click()
    await expect(page.getByTestId('issue-item')).toHaveCount(20)
    await expect(page.getByTestId('filter-status')).toHaveValue('')

    await page.getByTestId('filter-unassigned').check()
    await apply()
    await expect.poll(() => issueIds(page)).toEqual(['issue-005', 'issue-010', 'issue-015', 'issue-020', 'issue-025'])
    await page.getByTestId('filter-status').selectOption('Closed')
    await apply()
    await expect.poll(() => issueIds(page)).toEqual(['issue-020'])
    await page.getByTestId('filter-clear').click()
    await expect(page.getByTestId('filter-unassigned')).not.toBeChecked()

    await page.getByTestId('filter-label').selectOption({ label: 'バグ' })
    await apply()
    await expect.poll(() => issueIds(page)).toEqual(['issue-001', 'issue-002', 'issue-020'])
    await page.getByTestId('filter-assignee').selectOption({ label: 'Charlie' })
    await apply()
    await expect.poll(() => issueIds(page)).toEqual(['issue-002'])
    await page.getByTestId('issue-search').fill('エラー表示')
    await page.getByTestId('issue-search-submit').click()
    await page.waitForLoadState('networkidle')
    await expect.poll(() => issueIds(page)).toEqual(['issue-002'])
    await page.getByTestId('issue-search').fill('ログイン画面')
    await page.getByTestId('issue-search-submit').click()
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('empty-state')).toBeVisible()
  })

  test('絞り込み条件はページ移動でも保たれ、リロードしても復元される', async ({ page }) => {
    await login(page, 'alice')
    await page.goto('/projects/project-main/issues/new')
    // add 5 more Bob-assigned open issues so that the filter spans two pages
    for (let i = 0; i < 12; i++) {
      await page.goto('/projects/project-main/issues/new')
      await page.getByTestId('issue-title').fill(`追加 ${i}`)
      await page.getByTestId('issue-assignee').selectOption({ label: 'Bob' })
      await page.getByTestId('issue-save').click()
      await expect(page.getByTestId('issue-assignee-name')).toHaveText('Bob')
    }
    await page.goto('/projects/project-main')
    await page.getByTestId('filter-assignee').selectOption({ label: 'Bob' })
    await page.getByTestId('filter-status').selectOption('Open')
    await page.getByTestId('filter-apply').click()
    await expect(page.getByTestId('issue-pagination')).toContainText('全22件')
    await expect(page.getByTestId('issue-item')).toHaveCount(20)
    await page.getByTestId('issue-page-next').click()
    await expect(page.getByTestId('issue-item')).toHaveCount(2)
    await expect(page).toHaveURL(/assignee=bob/)
    await expect(page).toHaveURL(/status=Open/)
    await expect(page).toHaveURL(/page=2/)
    await page.reload()
    await expect(page.getByTestId('issue-item')).toHaveCount(2)
    await expect(page.getByTestId('filter-assignee')).toHaveValue('bob')
    await expect(page.getByTestId('filter-status')).toHaveValue('Open')
  })

  test('Dave（別プロジェクト）の絞り込みは自分のプロジェクトだけを対象にする', async ({ page }) => {
    await login(page, 'dave')
    await page.goto('/projects/project-other')
    await page.getByTestId('filter-unassigned').check()
    await page.getByTestId('filter-apply').click()
    await expect(page.getByTestId('issue-item')).toHaveCount(1)
    await expect(page.getByTestId('issue-item')).toHaveAttribute('data-id', 'other-001')
    await expect(page.getByTestId('filter-assignee').locator('option')).toHaveCount(2) // すべて + Dave
  })
})
