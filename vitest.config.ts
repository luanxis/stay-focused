import { defineConfig } from 'vitest/config';

// Pure-logic unit tests only (no DOM, no Worker runtime): the API surface is
// covered by scripts/smoke.mjs against a running dev:worker.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['web/src/**/*.test.ts', 'src/**/*.test.ts'],
  },
});
