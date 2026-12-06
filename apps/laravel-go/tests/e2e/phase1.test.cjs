const { describe, it, before, after } = require('node:test')
const assert = require('node:assert/strict')
const h = require('./helpers.cjs')

const run = h.PHASE >= 1 ? describe : describe.skip

async function visible(locator) { return locator.first().isVisible() }

run('Phase 1 acceptance', () => {
  let browser
  before(async () => { h.resetDb(1); browser = await h.launch() })
  after(async () => { await browser.close() })

  async function fresh() { return h.newPage(browser) }

  it('registers a new user, auto-logs in, and rejects duplicate emails (case-insensitive)', async () => {
    const { context, page } = await fresh()
    await page.goto('/register')
    await page.getByTestId('register-name').fill('Eve')
    await page.getByTestId('register-email').fill('  Eve@Example.test ')
    await page.getByTestId('register-password').fill('Password123')
    await page.getByTestId('register-submit').click()
    await page.waitForURL(/\/projects$/)
    assert.ok(await visible(page.getByTestId('logout-button')))
    assert.ok(await visible(page.getByTestId('empty-state')), 'empty project list shows empty state')
    await h.logout(page)

    await page.goto('/register')
    await page.getByTestId('register-name').fill('Eve2')
    await page.getByTestId('register-email').fill('EVE@example.test')
    await page.getByTestId('register-password').fill('Password123')
    await page.getByTestId('register-submit').click()
    await page.getByTestId('form-error').waitFor()
    assert.match(page.url(), /\/register/)
    await context.close()
  })

  it('rejects invalid registration input (blank/whitespace name, short password, bad email)', async () => {
    const { context, page } = await fresh()
    await page.goto('/register')
    await page.getByTestId('register-name').fill('   ')
    await page.getByTestId('register-email').fill('not-an-email')
    await page.getByTestId('register-password').fill('short')
    await page.getByTestId('register-submit').click()
    const err = page.getByTestId('form-error')
    await err.waitFor()
    const text = await err.innerText()
    assert.match(text, /名前/)
    assert.match(text, /メールアドレス/)
    assert.match(text, /パスワード/)
    assert.equal(await page.getByTestId('form-error').count(), 1)
    await context.close()
  })

  it('logs in, rejects bad credentials with a generic error, and logs out', async () => {
    const { context, page } = await fresh()
    await h.login(page, 'alice@example.test', 'wrong-password')
    const e1 = await page.getByTestId('form-error').innerText()
    await h.login(page, 'nobody@example.test', 'wrong-password')
    const e2 = await page.getByTestId('form-error').innerText()
    assert.equal(e1, e2, 'same message for unknown email and wrong password')
    await h.loginAs(page, 'alice')
    assert.ok(await visible(page.getByTestId('project-list')))
    await h.logout(page)
    await context.close()
  })

  it('does not show protected data after logout, including via the Back button', async () => {
    const { context, page } = await fresh()
    await h.loginAs(page, 'alice')
    await page.getByTestId('project-item').first().getByRole('link').click()
    await page.getByTestId('issue-list').waitFor()
    await h.logout(page)
    await page.goBack()
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(500)
    const body = await page.locator('body').innerText()
    assert.ok(!body.includes('認証画面を作る'), 'issue titles must not reappear')
    assert.ok(!body.includes('Issue Tracker開発'), 'project names must not reappear')
    await page.goBack().catch(() => {})
    await page.waitForTimeout(300)
    const body2 = await page.locator('body').innerText()
    assert.ok(!body2.includes('認証画面を作る'))
    await context.close()
  })

  it('redirects guests to login and returns to the original page afterwards', async () => {
    const { context, page } = await fresh()
    await page.goto('/projects/project-main')
    await page.waitForURL(/\/login/)
    assert.equal(await page.getByTestId('issue-list').count(), 0)
    await page.getByTestId('login-email').fill('alice@example.test')
    await page.getByTestId('login-password').fill(h.PASSWORD)
    await page.getByTestId('login-submit').click()
    await page.waitForURL(/\/projects\/project-main$/)
    await page.getByTestId('issue-list').waitFor()
    await context.close()
  })

  it('project CRUD: create shows owner, edit, validation, delete cancel/confirm', async () => {
    const { context, page } = await fresh()
    await h.loginAs(page, 'alice')
    await h.createProject(page, '  新しいプロジェクト  ', '説明です')
    await page.getByTestId('project-owner').waitFor()
    assert.equal((await page.getByTestId('project-owner').innerText()).trim(), 'Alice')
    assert.ok(await visible(page.getByTestId('empty-state')), 'empty issue list shows empty state')
    assert.match(await page.locator('body').innerText(), /オーナー/)

    // validation: whitespace-only name
    await page.getByTestId('project-edit').click()
    await page.getByTestId('project-name').fill('   ')
    await page.getByTestId('project-save').click()
    await page.getByTestId('form-error').waitFor()

    // edit
    await page.getByTestId('project-name').fill('改名したプロジェクト')
    await page.getByTestId('project-description').fill('新しい説明')
    await page.getByTestId('project-save').click()
    await page.getByTestId('project-title').waitFor()
    assert.equal((await page.getByTestId('project-title').innerText()).trim(), '改名したプロジェクト')

    // delete: cancel keeps it
    await page.getByTestId('project-edit').click()
    await page.getByTestId('project-delete').click()
    await page.getByTestId('project-delete-cancel').click()
    await page.getByTestId('project-save').waitFor()
    await page.goto('/projects')
    assert.equal(await page.getByTestId('project-item').filter({ hasText: '改名したプロジェクト' }).count(), 1)

    // delete: confirm removes it
    await page.getByTestId('project-item').filter({ hasText: '改名したプロジェクト' }).getByRole('link').click()
    await page.getByTestId('project-edit').click()
    await page.getByTestId('project-delete').click()
    await page.getByTestId('project-delete-confirm').click()
    await page.waitForURL(/\/projects$/)
    assert.equal(await page.getByTestId('project-item').filter({ hasText: '改名したプロジェクト' }).count(), 0)
    await context.close()
  })

  it('issue CRUD with Open/Closed, reopen, validation and ordering by update time', async () => {
    const { context, page } = await fresh()
    await h.loginAs(page, 'alice')
    await page.getByTestId('project-item').filter({ hasText: 'Issue Tracker開発' }).getByRole('link').click()
    await page.getByTestId('issue-list').waitFor()
    assert.equal(await page.getByTestId('issue-item').count(), 2)

    // invalid: whitespace title
    await page.getByTestId('issue-create').click()
    await page.getByTestId('issue-title').fill('   ')
    await page.getByTestId('issue-save').click()
    await page.getByTestId('form-error').waitFor()
    await page.goto('/projects/project-main')
    assert.equal(await page.getByTestId('issue-item').count(), 2, 'invalid input must not create data')

    await h.createIssue(page, '新規Issue', '<b>本文</b>のテスト')
    await page.getByTestId('issue-detail-title').waitFor()
    assert.equal((await page.getByTestId('issue-detail-title').innerText()).trim(), '新規Issue')
    assert.equal((await page.getByTestId('issue-detail-status').innerText()).trim(), 'Open')
    assert.equal((await page.getByTestId('issue-detail-creator').innerText()).trim(), 'Alice')
    assert.match(await page.getByTestId('issue-detail-description').innerText(), /<b>本文<\/b>のテスト/, 'description is shown as text, not HTML')
    assert.match(await page.getByTestId('issue-detail-created').innerText(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)

    // Close, then reopen
    await page.getByTestId('issue-edit').click()
    await page.getByTestId('issue-status').selectOption('Closed')
    await page.getByTestId('issue-save').click()
    await page.getByTestId('issue-detail-title').waitFor()
    assert.equal((await page.getByTestId('issue-detail-status').innerText()).trim(), 'Closed')
    await page.getByTestId('issue-edit').click()
    await page.getByTestId('issue-status').selectOption('Open')
    await page.getByTestId('issue-save').click()
    await page.getByTestId('issue-detail-title').waitFor()
    assert.equal((await page.getByTestId('issue-detail-status').innerText()).trim(), 'Open')

    // Edited issue moves to the top (updated_at desc)
    await page.goto('/projects/project-main')
    assert.match(await page.getByTestId('issue-item').first().innerText(), /新規Issue/)
    await page.getByTestId('issue-item').filter({ hasText: 'READMEを更新する' }).getByRole('link').click()
    await page.getByTestId('issue-edit').click()
    await page.getByTestId('issue-title').fill('READMEを更新する（改）')
    await page.getByTestId('issue-save').click()
    await page.getByTestId('issue-detail-title').waitFor()
    await page.goto('/projects/project-main')
    assert.match(await page.getByTestId('issue-item').first().innerText(), /READMEを更新する（改）/)

    // delete: cancel then confirm
    await page.getByTestId('issue-item').filter({ hasText: '新規Issue' }).getByRole('link').click()
    await page.getByTestId('issue-delete').click()
    await page.getByTestId('issue-delete-cancel').click()
    await page.getByTestId('issue-delete').waitFor()
    await page.getByTestId('issue-delete').click()
    await page.getByTestId('issue-delete-confirm').click()
    await page.waitForURL(/\/projects\/project-main$/)
    assert.equal(await page.getByTestId('issue-item').filter({ hasText: '新規Issue' }).count(), 0)
    await context.close()
  })

  it('isolates projects between users and gives the same not-found for missing and forbidden targets', async () => {
    const { context, page } = await fresh()
    await h.loginAs(page, 'dave')
    assert.equal(await page.getByTestId('project-item').count(), 1)
    assert.equal(await page.getByTestId('project-item').filter({ hasText: 'Issue Tracker開発' }).count(), 0)

    const texts = []
    for (const url of ['/projects/project-main', '/projects/project-main/issues/issue-001', '/projects/project-main/issues/issue-001/edit', '/projects/project-main/edit', '/projects/does-not-exist', '/projects/project-other/issues/issue-001', '/projects/project-other/issues/nope', '/no/such/page']) {
      const res = await page.goto(url)
      assert.equal(res.status(), 404, url)
      await page.getByTestId('not-found').waitFor()
      const body = await page.locator('body').innerText()
      assert.ok(!body.includes('認証画面を作る'), 'no leakage: ' + url)
      assert.ok(!/panic|goroutine|stack|\.go:\d+/i.test(body), 'no stack trace: ' + url)
      texts.push(body)
    }
    assert.equal(new Set(texts).size, 1, 'identical not-found rendering')

    await page.goto('/projects')
    assert.equal(await h.tryRequest(page, 'DELETE', '/projects/project-main/issues/issue-001'), 404)
    assert.equal(await h.tryRequest(page, 'PUT', '/projects/project-main/issues/issue-001', { title: 'hacked', status: 'Closed' }), 404)
    assert.equal(await h.tryRequest(page, 'POST', '/projects/project-main/issues', { title: 'hacked' }), 404)
    assert.equal(await h.tryRequest(page, 'PUT', '/projects/project-main', { name: 'hacked' }), 404)
    assert.equal(await h.tryRequest(page, 'DELETE', '/projects/project-main'), 404)
    await context.close()

    // Alice's data is intact
    const a = await fresh()
    await h.loginAs(a.page, 'alice')
    await a.page.goto('/projects/project-main')
    assert.equal(await a.page.getByTestId('issue-item').count(), 2)
    assert.match(await a.page.locator('body').innerText(), /認証画面を作る/)
    await a.context.close()
  })

  it('rejects state-changing requests without a CSRF token', async () => {
    const { context, page } = await fresh()
    await h.loginAs(page, 'alice')
    const status = await page.evaluate(async () => (await fetch('/projects/project-main/issues/issue-001', { method: 'DELETE', headers: { Accept: 'application/json' } })).status)
    assert.equal(status, 419)
    await page.goto('/projects/project-main')
    assert.equal(await page.getByTestId('issue-item').count(), 2)
    await context.close()
  })
})
