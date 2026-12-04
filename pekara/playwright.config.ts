import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const port = process.env.E2E_PORT ?? '3000';
if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535)
  throw new Error('E2E_PORT must be an unprivileged TCP port.');
const baseURL = `http://127.0.0.1:${port}`;

if (
  !process.env.CI &&
  !process.env.PLAYWRIGHT_BROWSERS_PATH &&
  existsSync('.cache/ms-playwright')
)
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/ms-playwright');

export default defineConfig({
  testDir: '.',
  testMatch: ['e2e/**/*.spec.ts', 'tests/accessibility/**/*.spec.ts'],
  testIgnore: [
    '**/.cache/**',
    '**/.test-postgres/**',
    '**/.next/**',
    '**/.next-e2e/**',
    '**/node_modules/**',
  ],
  fullyParallel: false,
  // Development checks compile protected routes on first navigation.
  timeout:
    process.env.E2E_PRODUCTION === 'true' || process.env.CI ? 30_000 : 120_000,
  expect: {
    timeout:
      process.env.E2E_PRODUCTION === 'true' || process.env.CI ? 5_000 : 30_000,
  },
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node --experimental-strip-types scripts/start-e2e-server.mjs',
    url: baseURL,
    reuseExistingServer: process.env.E2E_EXTERNAL_SERVER === 'true',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 1000 },
    timeout: 120_000,
  },
});
