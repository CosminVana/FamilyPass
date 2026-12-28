import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

import { API_URL, REPO_ROOT, WEB_PORT, WEB_URL } from './support/runEnv.ts';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 5 * 60_000,
  expect: { timeout: 30_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  globalTeardown: './support/globalTeardown.ts',
  use: {
    baseURL: WEB_URL,
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    permissions: [],
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
  webServer: [
    {
      command: 'node --experimental-strip-types --no-warnings support/start-api.ts',
      url: `${API_URL}/swagger/index.html`,
      ignoreHTTPSErrors: true,
      timeout: 5 * 60_000,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npm run dev -- --port ${WEB_PORT} --strictPort`,
      cwd: path.join(REPO_ROOT, 'VanaCosmin.Family.FE'),
      url: WEB_URL,
      timeout: 2 * 60_000,
      reuseExistingServer: false,
      env: { VITE_API_PROXY_TARGET: API_URL, VITE_API_MOCK_ENABLE: 'false', VITE_API_BASE_URL: '/api/' },
    },
  ],
});
