const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const h = require('./helpers.cjs')

const run = h.PHASE >= 3 ? describe : describe.skip
const text = async (loc) => (await loc.innerText()).trim()
const count = (page, id) => page.evaluate((id) => document.querySelectorAll(`[data-testid=${id}]`).length, id)
const waitCount = (page, id, n) => page.waitForFunction(([id, n]) => document.querySelectorAll(`[data-testid=${id}]`).length === n, [id, n])

async function addLabel(page, projectId, name, color) {
  await page.goto(`/projects/${projectId}/labels`)
  await page.getByTestId('label-name').fill(name)
  if (color) await page.getByTestId('label-color').selectOption({ label: color })
  await page.getByTestId('label-create').click()
}

run('Phase 3 acceptance', () => {
  let browser
  before(async () => { h.resetDb(3); browser = await h.launch() })
  after(async () => { await browser.close() })
  const fresh = () => h.newPage(browser)

  it('creates labels (unique per project ignoring case), attaches/detaches them, and deleting a label clears attachments', async () => {
    const { context, page } = await fresh()
    await h.loginAs(page, 'alice')
    await addLabel(page, 'project-main', '  Bug ', '赤')
    await page.locator('[data-testid=label-item]').first().waitFor()
    assert.equal(await count(page, 'label-item'), 1)
    // duplicate (different case) and blank names are rejected
    for (const bad of ['bug', 'BUG', '   ']) {
      await page.getByTestId('label-name').fill(bad)
      await page.getByTestId('label-create').click()
      await page.getByTestId('form-error').waitFor()
      assert.equal(await count(page, 'label-item'), 1)
    }
    await page.getByTestId('label-name').fill('UI')
    await page.getByTestId('label-create').click()
    await waitCount(page, 'label-item', 2)

    await page.goto('/projects/project-main/issues/issue-001')
    await page.getByTestId('issue-label-select').selectOption({ label: 'Bug' })
    await page.getByTestId('issue-label-add').click()
    await page.locator('[data-testid=issue-label]').first().waitFor()
    assert.match(await text(page.getByTestId('issue-labels')), /Bug/)
    await page.getByTestId('issue-label-select').selectOption({ label: 'UI' })
    await page.getByTestId('issue-label-add').click()
    await waitCount(page, 'issue-label', 2)
    await page.getByRole('button', { name: 'ラベル「UI」を解除' }).click()
    await waitCount(page, 'issue-label', 1)

    // labels show in the list as well
    await page.goto('/projects/project-main?q=' + encodeURIComponent('ログイン画面'))
    assert.match(await text(page.getByTestId('issue-item').filter({ hasText: '認証フローのログイン画面を作る' })), /Bug/)

    // delete the Bug label: attachment disappears
    await page.goto('/projects/project-main/labels')
    await page.getByRole('button', { name: 'ラベル「Bug」を削除' }).click()
    await waitCount(page, 'label-item', 1)
    await page.goto('/projects/project-main/issues/issue-001')
    assert.equal(await count(page, 'issue-label'), 0)
    await context.close()
  })

  it('labels of another project cannot be attached', async () => {
    const d = await fresh()
    await h.loginAs(d.page, 'dave')
    await addLabel(d.page, 'project-other', 'Foreign', '青')
    const foreignId = await d.page.getByTestId('label-item').first().getAttribute('data-id')
    const a = await fresh()
    await h.loginAs(a.page, 'alice')
    await a.page.goto('/projects/project-main/issues/issue-002')
    await h.tryRequest(a.page, 'POST', '/projects/project-main/issues/issue-002/labels', { label: foreignId })
    await a.page.goto('/projects/project-main/issues/issue-002')
    assert.equal(await count(a.page, 'issue-label'), 0)
    // Dave cannot use Alice's project either
    await d.page.goto('/projects')
    const status = await h.tryRequest(d.page, 'POST', '/projects/project-main/labels', { name: 'x' })
    assert.ok([404].includes(status) || status === 200)
    await a.page.goto('/projects/project-main/labels')
    assert.equal(await a.page.getByTestId('label-item').filter({ hasText: 'x' }).count(), 0)
    const res = await d.page.goto('/projects/project-main/labels')
    assert.equal(res.status(), 404)
    for (const x of [a, d]) await x.context.close()
  })

  it('records status history newest first with who/when; same-status edits add nothing', async () => {
    h.resetDb(3)
    const { context, page } = await fresh()
    await h.loginAs(page, 'alice')
    await page.goto('/projects/project-main/issues/issue-003')
    assert.equal(await count(page, 'status-history-item'), 0, 'no retroactive history for seeded data')
    const setStatus = async (st, title) => {
      await page.getByTestId('issue-edit').click()
      if (title) await page.getByTestId('issue-title').fill(title)
      await page.getByTestId('issue-status').selectOption(st)
      await page.getByTestId('issue-save').click()
      await page.getByTestId('issue-detail-title').waitFor()
    }
    await setStatus('Open', 'サンプルIssue 003（改）') // same status
    assert.equal(await count(page, 'status-history-item'), 0)
    await setStatus('Closed')
    await waitCount(page, 'status-history-item', 1)
    await setStatus('Closed') // same again
    assert.equal(await count(page, 'status-history-item'), 1)
    await setStatus('Open')
    await waitCount(page, 'status-history-item', 2)
    const items = await page.getByTestId('status-history-item').allInnerTexts()
    assert.match(items[0], /Closed\s*→\s*Open/)
    assert.match(items[1], /Open\s*→\s*Closed/)
    assert.match(items[0], /Alice/)
    assert.match(items[0], /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/)
    // Bob changes it: shows Bob
    const b = await fresh()
    await h.loginAs(b.page, 'bob')
    await b.page.goto('/projects/project-main/issues/issue-003')
    await b.page.getByTestId('issue-edit').click()
    await b.page.getByTestId('issue-status').selectOption('Closed')
    await b.page.getByTestId('issue-save').click()
    await b.page.getByTestId('issue-detail-title').waitFor()
    assert.match((await b.page.getByTestId('status-history-item').first().innerText()), /Open\s*→\s*Closed.*Bob/s)
    await b.context.close()
    await context.close()
  })

  it('notifies the assignee once per comment; none for self comments or unassigned issues; open → read', async () => {
    h.resetDb(3)
    const bob = await fresh()
    await h.loginAs(bob.page, 'bob')
    const comment = async (page, issue, body) => {
      await page.goto(`/projects/project-main/issues/${issue}`)
      const before = await count(page, 'comment-item')
      await page.getByTestId('comment-body').fill(body)
      await page.getByTestId('comment-submit').click()
      await waitCount(page, 'comment-item', before + 1)
    }
    await comment(bob.page, 'issue-001', 'self comment')      // assignee Bob, author Bob
    await comment(bob.page, 'issue-005', 'unassigned comment') // no assignee
    await comment(bob.page, 'issue-002', 'first for Charlie')  // assignee Charlie
    await comment(bob.page, 'issue-002', 'second for Charlie')

    await bob.page.goto('/notifications')
    assert.equal(await count(bob.page, 'notification-item'), 0, 'Bob has no notification')
    assert.ok(await bob.page.getByTestId('empty-state').isVisible())

    const charlie = await fresh()
    await h.loginAs(charlie.page, 'charlie')
    await charlie.page.goto('/notifications')
    assert.equal(await count(charlie.page, 'notification-item'), 2)
    const first = charlie.page.getByTestId('notification-item').first()
    assert.match(await text(first), /Bob/)
    assert.match(await text(first), /認証フローのエラー表示を確認する/)
    assert.equal(await first.getAttribute('data-read'), 'false')
    const ids = await charlie.page.getByTestId('notification-item').evaluateAll((els) => els.map((e) => e.dataset.id))

    // mark one read in place
    await charlie.page.getByTestId('notification-item').nth(1).getByTestId('notification-read').click()
    await charlie.page.waitForFunction(() => document.querySelectorAll('[data-testid=notification-item][data-read=true]').length === 1)
    // open the other → navigates to the issue and becomes read
    await charlie.page.getByTestId('notification-item').first().getByRole('link').click()
    await charlie.page.waitForURL(/\/projects\/project-main\/issues\/issue-002$/)
    await charlie.page.getByTestId('issue-detail-title').waitFor()
    await charlie.page.goto('/notifications')
    assert.equal(await charlie.page.locator('[data-testid=notification-item][data-read=true]').count(), 2)
    assert.equal(await count(charlie.page, 'notification-read'), 0)

    // privacy: Bob cannot open or read Charlie's notification; Dave sees none
    for (const id of ids) {
      assert.equal((await bob.page.goto(`/notifications/${id}/open`)).status(), 404)
    }
    const dave = await fresh()
    await h.loginAs(dave.page, 'dave')
    await dave.page.goto('/notifications')
    assert.equal(await count(dave.page, 'notification-item'), 0)
    assert.ok(!(await dave.page.locator('body').innerText()).includes('認証フロー'))
    for (const x of [bob, charlie, dave]) await x.context.close()
  })

  it('combines keyword, status, assignee, label and 担当者なし filters with AND, keeping them across pages', async () => {
    h.resetDb(3)
    const { context, page } = await fresh()
    await h.loginAs(page, 'alice')
    await addLabel(page, 'project-main', 'urgent', '赤')
    await page.locator('[data-testid=label-item]').first().waitFor()
    for (const id of ['issue-001', 'issue-004', 'issue-005']) {
      await page.goto(`/projects/project-main/issues/${id}`)
      await page.getByTestId('issue-label-select').selectOption({ label: 'urgent' })
      await page.getByTestId('issue-label-add').click()
      await page.locator('[data-testid=issue-label]').first().waitFor()
    }
    await page.goto('/projects/project-main')
    const ids = async () => (await page.getByTestId('issue-item').evaluateAll((els) => els.map((e) => e.dataset.id))).sort()
    const apply = async (expected) => {
      await page.getByTestId('filter-apply').click()
      await page.waitForFunction((exp) => JSON.stringify([...document.querySelectorAll('[data-testid=issue-item]')].map((e) => e.dataset.id).sort()) === JSON.stringify(exp), expected)
      assert.deepEqual(await ids(), expected)
    }
    // label only: 001 (Open, bob), 004 (Closed, charlie), 005 (Open, none)
    await page.getByTestId('filter-label').selectOption({ label: 'urgent' })
    await apply(['issue-001', 'issue-004', 'issue-005'])
    // + status Open
    await page.getByTestId('filter-status').selectOption('Open')
    await apply(['issue-001', 'issue-005'])
    // + unassigned
    await page.getByTestId('filter-unassigned').check()
    await apply(['issue-005'])
    // unassigned only (clear label/status): 005, 010, 015, 020, 025
    await page.getByTestId('filter-label').selectOption('')
    await page.getByTestId('filter-status').selectOption('')
    await apply(['issue-005', 'issue-010', 'issue-015', 'issue-020', 'issue-025'])
    // assignee Charlie + Closed
    await page.getByTestId('filter-unassigned').uncheck()
    await page.getByTestId('filter-assignee').selectOption({ label: 'Charlie' })
    await page.getByTestId('filter-status').selectOption('Closed')
    await apply(['issue-004', 'issue-008', 'issue-012', 'issue-016', 'issue-024'])
    // + keyword
    await page.getByTestId('issue-search').fill('Issue 008')
    await apply(['issue-008'])
    // no match → empty state
    await page.getByTestId('issue-search').fill('zzzz')
    await page.getByTestId('filter-apply').click()
    await page.getByTestId('empty-state').waitFor()
    // clear everything
    await page.getByTestId('filter-clear').click()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=issue-item]').length === 20)
    assert.equal(await page.getByTestId('filter-status').inputValue(), '')
    assert.equal(await page.getByTestId('issue-search').inputValue(), '')

    // filters survive pagination: Open issues = 19 → one page; use status + keyword 'サンプル' (23) → 2 pages
    await page.getByTestId('issue-search').fill('サンプル')
    await page.getByTestId('filter-apply').click()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=issue-item]').length === 20)
    await page.getByTestId('issue-page-next').click()
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=issue-item]').length === 3)
    assert.match(page.url(), /q=/)
    await context.close()
  })

  it('keeps Phase 1/2 behaviour: deleting an issue/project removes its dependents; non-members stay locked out', async () => {
    h.resetDb(3)
    const a = await fresh()
    await h.loginAs(a.page, 'alice')
    await a.page.goto('/projects/project-main/issues/issue-002')
    await a.page.getByTestId('comment-body').fill('消えるコメント')
    await a.page.getByTestId('comment-submit').click()
    await a.page.getByTestId('comment-item').first().waitFor()
    const c = await fresh()
    await h.loginAs(c.page, 'charlie')
    await c.page.goto('/notifications')
    assert.equal(await count(c.page, 'notification-item'), 1)
    // delete the issue → notification disappears
    await a.page.getByTestId('issue-delete').click()
    await a.page.getByTestId('issue-delete-confirm').click()
    await a.page.waitForURL(/\/projects\/project-main$/)
    await c.page.goto('/notifications')
    assert.equal(await count(c.page, 'notification-item'), 0)
    // dave cannot see labels/notifications of project-main
    const d = await fresh()
    await h.loginAs(d.page, 'dave')
    assert.equal((await d.page.goto('/projects/project-main/labels')).status(), 404)
    assert.equal((await d.page.goto('/projects/project-main/issues/issue-001')).status(), 404)
    for (const x of [a, c, d]) await x.context.close()
  })
})
