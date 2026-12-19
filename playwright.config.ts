import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // Downloads revoke their object URL right after the click (utils/download.ts).
    // Firefox and WebKit run every test tagged @download to confirm each engine
    // has taken the bytes by then, and every @editor test because CodeMirror's
    // contenteditable input differs between engines. And every @recovery test,
    // because those engines keep a failed lazy-chunk fetch until the page
    // reloads. FC4.5: and every @share test, because WebKit is Safari's engine,
    // the main target of the image share sheet. Chromium runs the whole suite.
    {
      name: 'firefox',
      grep: /@download|@editor|@share|@recovery/,
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      grep: /@download|@editor|@share|@recovery/,
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command: process.env.FLOW_CANVAS_E2E_PREVIEW === '1'
      ? 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort'
      : 'npm run dev -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI && process.env.FLOW_CANVAS_E2E_PREVIEW !== '1',
    timeout: 240_000,
  },
});
