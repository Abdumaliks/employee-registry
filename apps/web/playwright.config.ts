import { defineConfig, devices } from '@playwright/test';

/**
 * Сквозные тесты: настоящий браузер против системы, запущенной через
 * docker compose (nginx → API → PostgreSQL, Redis). Сначала: docker compose up.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8080',
    locale: 'ru-RU',
    timezoneId: 'Asia/Tashkent',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // Локально — установленный Google Chrome (без скачивания браузера), в CI — Chromium Playwright.
      use: { ...devices['Desktop Chrome'], ...(process.env['CI'] ? {} : { channel: 'chrome' }) },
    },
    // Firefox и WebKit (движок Safari): npx playwright test --project=firefox --project=webkit
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
