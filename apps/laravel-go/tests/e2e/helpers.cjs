// Shared helpers for the Playwright acceptance tests (run with `node --test`).
const { chromium } = require('playwright')
const { execFileSync } = require('node:child_process')
const path = require('node:path')

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8101'
const PHASE = Number(process.env.PHASE || 3)
const ROOT = path.resolve(__dirname, '../..')
const PASSWORD = 'DemoPass123!'

// Reset the DB and load the common fixture for the given phase.
function resetDb(phase) {
  execFileSync('./tmp/server', ['artisan', 'migrate:fresh'], { cwd: ROOT, stdio: 'ignore' })
  execFileSync('./tmp/server', ['artisan', 'app:seed', `--phase=${phase}`], { cwd: ROOT, stdio: 'ignore' })
}

async function launch() {
  return chromium.launch()
}

async function newPage(browser) {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: 'ja-JP' })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  // Inertia renders after the page chunk loads; wait for the app to mount after every navigation.
  const goto = page.goto.bind(page)
  page.goto = async (...args) => {
    const res = await goto(...args)
    await page.waitForSelector('#app > *', { state: 'attached' })
    return res
  }
  return { context, page }
}

async function login(page, email, password = PASSWORD) {
  await page.goto('/login')
  await page.getByTestId('login-email').fill(email)
  await page.getByTestId('login-password').fill(password)
  await page.getByTestId('login-submit').click()
}

async function loginAs(page, name) {
  await login(page, `${name}@example.test`)
  await page.waitForURL(/\/projects/)
}

async function logout(page) {
  await page.getByTestId('logout-button').click()
  await page.waitForURL(/\/login/)
}

async function createProject(page, name, description = '') {
  await page.goto('/projects')
  await page.getByTestId('project-create').click()
  await page.getByTestId('project-name').fill(name)
  await page.getByTestId('project-description').fill(description)
  await page.getByTestId('project-save').click()
}

async function createIssue(page, title, description = '', status) {
  await page.getByTestId('issue-create').click()
  await page.getByTestId('issue-title').fill(title)
  await page.getByTestId('issue-description').fill(description)
  if (status) await page.getByTestId('issue-status').selectOption(status)
  await page.getByTestId('issue-save').click()
}

// Same-origin mutation attempt using the page's own session (for authorization checks).
async function tryRequest(page, method, url, body) {
  return page.evaluate(
    async ({ method, url, body }) => {
      const token = JSON.parse(document.getElementById('app')?.dataset.page || document.querySelector('script[data-page]').textContent).props.csrfToken
      const res = await fetch(url, {
        method,
        headers: { 'X-CSRF-TOKEN': token, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      return res.status
    },
    { method, url, body },
  )
}

module.exports = { BASE_URL, PHASE, PASSWORD, resetDb, launch, newPage, login, loginAs, logout, createProject, createIssue, tryRequest }
