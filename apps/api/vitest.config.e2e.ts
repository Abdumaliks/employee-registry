import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
    // Интеграционные тесты поднимают контейнеры — даём им время.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
