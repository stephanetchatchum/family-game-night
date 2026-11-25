// One `npm test` runs the tests of every package.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'shared', root: './shared', environment: 'node' } },
      {
        test: {
          name: 'server',
          root: './server',
          environment: 'node',
          // Server tests start a real (in-memory) Postgres, which takes a few seconds,
          // more on a busy laptop. Generous limits avoid false failures.
          hookTimeout: 30_000,
          testTimeout: 15_000,
          env: { NODE_ENV: 'test' },
        },
      },
    ],
  },
});
