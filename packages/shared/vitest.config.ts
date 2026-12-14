import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/**/test-helpers.ts',
        'src/testing/**',
        'src/index.ts',
        'src/**/index.ts',
      ],
      // Правила контроля — ядро задания: требуем почти полного покрытия.
      thresholds: { lines: 95, branches: 90, functions: 95, statements: 95 },
    },
  },
});
