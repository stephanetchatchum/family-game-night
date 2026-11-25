// One `npm test` runs the tests of every package.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'shared', root: './shared', environment: 'node' } },
      { test: { name: 'server', root: './server', environment: 'node' } },
    ],
  },
});
