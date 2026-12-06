// Run with: NODE_PATH=$(npm root -g) playwright test -c e2e/playwright.config.js --trace off
const { defineConfig, devices } = require('playwright/test')

module.exports = defineConfig({
  testDir: '.',
  testMatch: process.env.E2E_FILES ? process.env.E2E_FILES.split(',') : '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [['list']],
  outputDir: 'results',
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:8201',
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    trace: 'off',
    ...devices['Desktop Chrome'],
  },
})
