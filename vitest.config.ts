// One `npm test` runs the tests of every package.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'shared', root: './shared', environment: 'node' } },
      // Client logic that doesn't need a browser (e.g. chase smoothing).
      { test: { name: 'client', root: './client', environment: 'node' } },
      {
        test: {
          name: 'server',
          root: './server',
          environment: 'node',
          // Server tests start a real (in-memory) Postgres, which takes a few seconds,
          // more on a busy laptop. Generous limits avoid false failures.
          hookTimeout: 60_000,
          // One file at a time: each starts its own database, and starting several at
          // once overloads a laptop.
          fileParallelism: false,
          testTimeout: 15_000,
          env: { NODE_ENV: 'test' },
        },
      },
    ],
  },
});
