import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // Firefox excluded until headless Firefox launch (-juggler-pipe) inside the Windows sandbox is resolved.
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    // Invoke next directly via node rather than `npm run` to avoid cmd.exe wrapper stdio hang on Windows teardown.
    command: process.env.CI
      ? 'npm run build && node node_modules/next/dist/bin/next start -p 3000 -H 127.0.0.1'
      : 'node node_modules/next/dist/bin/next start -p 3000 -H 127.0.0.1',
    url: 'http://127.0.0.1:3000/login',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
