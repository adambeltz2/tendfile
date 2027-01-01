import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 20_000,
  fullyParallel: true,
  // A browser-storage hiccup (such as "requested file could not be read") has failed an unrelated test once and left a release unpublished. On CI a failing test is run again; a test that fails every time still fails the build.
  retries: process.env.CI ? 2 : 0,
  // The repository is public, so CI runs on four-core machines: four tests at a time (the default would be two). Each of the two shards took about 170 s of tests with two workers.
  workers: process.env.CI ? 4 : '75%',
  // On CI the github reporter also marks a test that only passed on a retry (flaky) in the run summary, so a flake is seen and not just retried away.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'off',
  },
  webServer: {
    command: 'npm run build && npm run serve',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
