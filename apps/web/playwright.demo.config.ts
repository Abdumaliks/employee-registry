import { defineConfig, devices } from '@playwright/test';

/**
 * Запись демо-ролика для README: тот же Playwright, но с видео и без проверок CI.
 * Запуск (при работающем docker compose): pnpm --filter @employee-registry/web demo:record
 * Ролик — apps/web/demo-results/…/video.webm; scripts/make-demo-gif.sh делает из него GIF и MP4.
 */
export default defineConfig({
  testDir: './demo',
  outputDir: './demo-results',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8080',
    locale: 'ru-RU',
    timezoneId: 'Asia/Tashkent',
    viewport: { width: 1440, height: 810 },
    video: { mode: 'on', size: { width: 1440, height: 810 } },
  },
});
