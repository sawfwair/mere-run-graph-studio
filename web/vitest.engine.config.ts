import { defineConfig } from 'vitest/config';

// `pnpm engine:check`: the same code as the app, against the mere.run on this
// computer. Kept apart from `web:test`, which must pass where no engine exists.
export default defineConfig({
  root: 'web',
  test: {
    environment: 'node',
    include: ['engine/**/*.check.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    maxWorkers: 2,
  },
});
