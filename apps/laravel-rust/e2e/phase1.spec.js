const { test, expect } = require('playwright/test')
const { resetFixture, login, logout, register, createProject, createIssue } = require('./helpers')

test.beforeEach(() => resetFixture(1))

test.describe('Phase 1: アカウント', () => {
  test('新規登録すると自動ログインされ、空のプロジェクト一覧が表示される', async ({ page }) => {
    await register(page, 'Eve', 'eve@example.test', 'Password123!')
    await expect(page).toHaveURL(/\/projects$/)
    await expect(page.getByTestId('current-user')).toHaveText('Eve')
    await expect(page.getByTestId('empty-state')).toBeVisible()
    await expect(page.getByTestId('project-create')).toBeVisible()
  })

  test('同じメールアドレス（大文字小文字違い・前後空白付き）は重複登録できない', async ({ page }) => {
    await register(page, 'Alice2', '  ALICE@example.test ', 'Password123!')
    await expect(page.getByTestId('form-error')).toContainText('既に登録')
    await expect(page.getByTestId('logout-button')).toHaveCount(0)
  })

  test('登録の入力検証（名前空白・形式不正・短いパスワード）', async ({ page }) => {
    await register(page, '   ', 'not-an-email', 'short')
    const err = page.getByTestId('form-error')
    await expect(err).toContainText('名前を入力してください')
    await expect(err).toContainText('メールアドレスの形式')
    await expect(err).toContainText('パスワードは8〜128文字')
    await register(page, 'x'.repeat(51), 'a@example.test', 'Password123!')
    await expect(page.getByTestId('form-error')).toContainText('50文字以内')
  })

  test('正しい認証情報でログイン・ログアウトできる', async ({ page }) => {
    await login(page, 'alice')
    await expect(page.getByTestId('current-user')).toHaveText('Alice')
    await logout(page)
    await page.goto('/projects')
    await expect(page.getByTestId('login-submit')).toBeVisible()
  })

  test('誤った認証情報ではログインできず、メールの登録有無を明かさない', async ({ page }) => {
    await page.goto('/login')
    await page.getByTestId('login-email').fill('alice@example.test')
    await page.getByTestId('login-password').fill('wrong-password')
    await page.getByTestId('login-submit').click()
    const known = await page.getByTestId('form-error').innerText()
    await page.getByTestId('login-email').fill('nobody@example.test')
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('form-error')).toHaveText(known)
    await expect(page.getByTestId('logout-button')).toHaveCount(0)
  })

  test('未ログインで保護ページを開くとログインへ誘導され、ログイン後に元の画面へ戻る', async ({ page }) => {
    await page.goto('/projects/project-main/issues/issue-001')
    await expect(page.getByTestId('login-submit')).toBeVisible()
    await expect(page.getByText('認証画面を作る')).toHaveCount(0)
    await page.getByTestId('login-email').fill('alice@example.test')
    await page.getByTestId('login-password').fill('DemoPass123!')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/projects\/project-main\/issues\/issue-001$/)
    await expect(page.getByRole('heading', { name: '認証画面を作る' })).toBeVisible()
  })

  test('ログアウト後にブラウザーの戻る操作をしても保護情報は表示されない', async ({ page }) => {
    await login(page, 'alice')
    await page.getByTestId('project-list').getByRole('link', { name: 'Issue Tracker開発' }).click()
    await expect(page.getByTestId('issue-list')).toBeVisible()
    await logout(page)
    await page.goBack()
    await page.waitForLoadState('load')
    await expect(page.getByText('認証画面を作る')).toHaveCount(0)
    await expect(page.getByText('Issue Tracker開発')).toHaveCount(0)
    await expect(page.getByTestId('login-submit')).toBeVisible()
    await page.goBack()
    await expect(page.getByText('Issue Tracker開発')).toHaveCount(0)
  })
})

test.describe('Phase 1: プロジェクト', () => {
  test('参加プロジェクトだけが一覧に出て、オーナーが表示される', async ({ page }) => {
    await login(page, 'alice')
    const items = page.getByTestId('project-item')
    await expect(items).toHaveCount(1)
    await expect(items.first()).toHaveAttribute('data-id', 'project-main')
    await expect(items.first()).toContainText('Issue Tracker開発')
    await expect(items.first()).toContainText('オーナー')
    await expect(items.first()).toContainText('Alice')
    await expect(page.getByText('別プロジェクト')).toHaveCount(0)
  })

  test('作成するとAliceがオーナーとして表示される', async ({ page }) => {
    await login(page, 'alice')
    await createProject(page, '新規プロジェクト', '説明です')
    await expect(page.getByText('オーナー: Alice')).toBeVisible()
    await expect(page.getByText('説明です')).toBeVisible()
    await expect(page.getByTestId('empty-state')).toBeVisible()
    await page.goto('/projects')
    await expect(page.getByTestId('project-item')).toHaveCount(2)
  })

  test('プロジェクト名・説明の入力検証（空白のみ・長さ上限）', async ({ page }) => {
    await login(page, 'alice')
    await page.goto('/projects/new')
    await page.getByTestId('project-name').fill('   ')
    await page.getByTestId('project-save').click()
    await expect(page.getByTestId('form-error')).toContainText('プロジェクト名を入力してください')
    await page.getByTestId('project-name').fill('a'.repeat(101))
    await page.getByTestId('project-save').click()
    await expect(page.getByTestId('form-error')).toContainText('100文字以内')
    await page.getByTestId('project-name').fill('OK')
    await page.getByTestId('project-description').fill('d'.repeat(1001))
    await page.getByTestId('project-save').click()
    await expect(page.getByTestId('form-error')).toContainText('1000文字以内')
    await page.goto('/projects')
    await expect(page.getByTestId('project-item')).toHaveCount(1)
  })

  test('同名のプロジェクトを作成できる', async ({ page }) => {
    await login(page, 'alice')
    await createProject(page, 'Issue Tracker開発')
    await page.goto('/projects')
    await expect(page.getByTestId('project-item')).toHaveCount(2)
  })

  test('プロジェクトを編集できる', async ({ page }) => {
    await login(page, 'alice')
    await page.goto('/projects/project-main')
    await page.getByTestId('project-edit').click()
    await page.getByTestId('project-name').fill('改名したプロジェクト')
    await page.getByTestId('project-description').fill('新しい説明')
    await page.getByTestId('project-save').click()
    await expect(page.getByRole('heading', { name: '改名したプロジェクト' })).toBeVisible()
    await expect(page.getByText('新しい説明')).toBeVisible()
  })

  test('プロジェクト編集の不正入力は保存されない', async ({ page }) => {
    await login(page, 'alice')
    await page.goto('/projects/project-main/edit')
    await page.getByTestId('project-name').fill('')
    await page.getByTestId('project-save').click()
    await expect(page.getByTestId('form-error')).toBeVisible()
    await page.goto('/projects/project-main')
    await expect(page.getByRole('heading', { name: 'Issue Tracker開発' })).toBeVisible()
  })

  test('削除確認で取消すと削除されず、確定するとIssueごと削除される', async ({ page }) => {
    await login(page, 'alice')
    await page.goto('/projects/project-main')
    await page.getByTestId('project-delete').click()
    await page.getByTestId('project-delete-cancel').click()
    await page.goto('/projects')
    await expect(page.getByTestId('project-item')).toHaveCount(1)

    await page.goto('/projects/project-main')
    await page.getByTestId('project-delete').click()
    await page.getByTestId('project-delete-confirm').click()
    await expect(page).toHaveURL(/\/projects$/)
    await expect(page.getByTestId('empty-state')).toBeVisible()
    await page.goto('/projects/project-main/issues/issue-001')
    await expect(page.getByTestId('not-found')).toBeVisible()
  })
})

test.describe('Phase 1: Issue', () => {
  test('シードのIssueが一覧に表示される', async ({ page }) => {
    await login(page, 'alice')
    await page.goto('/projects/project-main')
    const items = page.getByTestId('issue-item')
    await expect(items).toHaveCount(2)
    await expect(page.getByTestId('issue-list')).toContainText('認証画面を作る')
    await expect(page.locator('[data-testid=issue-item][data-id=issue-002]')).toContainText('Closed')
  })

  test('Issueを作成し、一覧・詳細で確認し、編集・削除できる', async ({ page }) => {
    await login(page, 'alice')
    await createIssue(page, 'project-main', '新しいIssue', '詳細な説明\n2行目')
    await expect(page.getByText('詳細な説明')).toBeVisible()
    await expect(page.getByText('Alice').first()).toBeVisible()
    await expect(page.getByText('Open').first()).toBeVisible()
    await page.goto('/projects/project-main')
    await expect(page.getByTestId('issue-item')).toHaveCount(3)
    await page.getByTestId('issue-list').getByRole('link', { name: '新しいIssue' }).click()

    await page.getByTestId('issue-edit').click()
    await page.getByTestId('issue-title').fill('編集後タイトル')
    await page.getByTestId('issue-description').fill('編集後の説明')
    await page.getByTestId('issue-save').click()
    await expect(page.getByRole('heading', { name: '編集後タイトル' })).toBeVisible()
    await expect(page.getByText('編集後の説明')).toBeVisible()

    await page.getByTestId('issue-delete').click()
    await page.getByTestId('issue-delete-cancel').click()
    await expect(page.getByRole('heading', { name: '編集後タイトル' })).toBeVisible()
    await page.getByTestId('issue-delete').click()
    await page.getByTestId('issue-delete-confirm').click()
    await expect(page.getByTestId('issue-item')).toHaveCount(2)
    await expect(page.getByText('編集後タイトル')).toHaveCount(0)
  })

  test('Open/Closedを設定でき、ClosedからOpenへ再オープンできる', async ({ page }) => {
    await login(page, 'alice')
    await createIssue(page, 'project-main', 'Closedで作る', '', 'Closed')
    await expect(page.locator('dd .badge')).toHaveText('Closed')
    await page.getByTestId('issue-edit').click()
    await page.getByTestId('issue-status').selectOption('Open')
    await page.getByTestId('issue-save').click()
    await expect(page.locator('dd .badge')).toHaveText('Open')
    await page.getByTestId('issue-edit').click()
    await page.getByTestId('issue-status').selectOption('Closed')
    await page.getByTestId('issue-save').click()
    await expect(page.locator('dd .badge')).toHaveText('Closed')
  })

  test('不正な入力（空・空白のみ・長すぎる）は拒否され、保存済みデータは変わらない', async ({ page }) => {
    await login(page, 'alice')
    await page.goto('/projects/project-main/issues/new')
    await page.getByTestId('issue-title').fill('   ')
    await page.getByTestId('issue-save').click()
    await expect(page.getByTestId('form-error')).toContainText('タイトルを入力してください')
    await page.getByTestId('issue-title').fill('t'.repeat(201))
    await page.getByTestId('issue-save').click()
    await expect(page.getByTestId('form-error')).toContainText('200文字以内')
    await page.getByTestId('issue-title').fill('ok')
    await page.getByTestId('issue-description').fill('d'.repeat(5001))
    await page.getByTestId('issue-save').click()
    await expect(page.getByTestId('form-error')).toContainText('5000文字以内')
    await page.goto('/projects/project-main')
    await expect(page.getByTestId('issue-item')).toHaveCount(2)

    await page.goto('/projects/project-main/issues/issue-001/edit')
    await page.getByTestId('issue-title').fill('')
    await page.getByTestId('issue-save').click()
    await expect(page.getByTestId('form-error')).toBeVisible()
    await page.goto('/projects/project-main/issues/issue-001')
    await expect(page.getByRole('heading', { name: '認証画面を作る' })).toBeVisible()
  })

  test('説明に含まれるHTMLは文字として表示される（XSS対策）', async ({ page }) => {
    await login(page, 'alice')
    let dialog = false
    page.on('dialog', async (d) => {
      dialog = true
      await d.dismiss()
    })
    await createIssue(page, 'project-main', '<img src=x onerror=alert(1)>', '<script>alert(2)</script>')
    await expect(page.getByText('<script>alert(2)</script>')).toBeVisible()
    expect(dialog).toBe(false)
  })

  test('空のIssue一覧には空状態と次の操作が表示される', async ({ page }) => {
    await login(page, 'alice')
    await createProject(page, '空のプロジェクト')
    await expect(page.getByTestId('empty-state')).toBeVisible()
    await expect(page.getByTestId('issue-create')).toBeVisible()
  })
})

test.describe('Phase 1: 境界・存在しない対象', () => {
  test('他ユーザーのプロジェクト・Issueは見えず、存在しない場合と同じ表示になる', async ({ page }) => {
    await login(page, 'dave')
    await expect(page.getByTestId('project-item')).toHaveCount(1)
    await expect(page.getByText('Issue Tracker開発')).toHaveCount(0)

    await page.goto('/projects/project-main')
    await expect(page.getByTestId('not-found')).toBeVisible()
    await expect(page.getByText('認証画面を作る')).toHaveCount(0)
    const foreign = await page.getByTestId('not-found').textContent()

    await page.goto('/projects/project-main/issues/issue-001')
    await expect(page.getByTestId('not-found')).toBeVisible()
    await page.goto('/projects/project-main/issues/issue-001/edit')
    await expect(page.getByTestId('not-found')).toBeVisible()
    await page.goto('/projects/project-main/issues/new')
    await expect(page.getByTestId('not-found')).toBeVisible()

    await page.goto('/projects/does-not-exist')
    expect(await page.getByTestId('not-found').textContent()).toBe(foreign)
    await page.goto('/projects/project-other/issues/nope')
    await expect(page.getByTestId('not-found')).toBeVisible()
    await page.goto('/no/such/page')
    await expect(page.getByTestId('not-found')).toBeVisible()
  })

  test('自分のプロジェクトのURLで他プロジェクトのIssueIDを指定しても操作できない', async ({ page }) => {
    await login(page, 'dave')
    await page.goto('/projects/project-other/issues/issue-001')
    await expect(page.getByTestId('not-found')).toBeVisible()
  })
})
