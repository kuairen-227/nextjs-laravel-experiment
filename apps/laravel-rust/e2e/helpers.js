const { execFileSync } = require('node:child_process')
const path = require('node:path')
const { expect } = require('playwright/test')

const ROOT = path.resolve(__dirname, '..')

/** Re-initialises the database with the common fixture of the given phase. */
function resetFixture(phase) {
  execFileSync(path.join(ROOT, 'target/debug/issue_tracker-cli'), ['task', 'reset_fixture', `phase:${phase}`], {
    cwd: ROOT,
    stdio: 'pipe',
    env: { ...process.env, LOCO_ENV: process.env.LOCO_ENV || 'development' },
  })
}

const PASSWORD = 'DemoPass123!'
const email = (u) => `${u}@example.test`

async function login(page, user, next) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
  await page.getByTestId('login-email').fill(email(user))
  await page.getByTestId('login-password').fill(PASSWORD)
  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('logout-button')).toBeVisible()
}

async function logout(page) {
  await page.getByTestId('logout-button').click()
  await expect(page.getByTestId('login-submit')).toBeVisible()
}

async function register(page, name, mail, password) {
  await page.goto('/register')
  await page.getByTestId('register-name').fill(name)
  await page.getByTestId('register-email').fill(mail)
  await page.getByTestId('register-password').fill(password)
  await page.getByTestId('register-submit').click()
}

async function createProject(page, name, description = '') {
  await page.goto('/projects')
  await page.getByTestId('project-create').click()
  await page.getByTestId('project-name').fill(name)
  await page.getByTestId('project-description').fill(description)
  await page.getByTestId('project-save').click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
}

async function createIssue(page, projectId, title, description = '', status) {
  await page.goto(`/projects/${projectId}`)
  await page.getByTestId('issue-create').click()
  await page.getByTestId('issue-title').fill(title)
  await page.getByTestId('issue-description').fill(description)
  if (status) await page.getByTestId('issue-status').selectOption(status)
  await page.getByTestId('issue-save').click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

module.exports = { resetFixture, login, logout, register, createProject, createIssue, PASSWORD, email }
