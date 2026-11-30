import { defineConfig, devices } from '@playwright/test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const server = (app: string, port: number) => ({
  command: `node "${resolve(root, 'apps', app, 'node_modules/next/dist/bin/next')}" start --hostname 127.0.0.1 --port ${port}`,
  cwd: resolve(root, 'apps', app),
  url: `http://127.0.0.1:${port}`,
  reuseExistingServer: false,
  timeout: 60_000,
});
export default defineConfig({
  testDir: '.',
  testMatch: [
    'foundation.spec.ts',
    'safety.spec.ts',
    'brand.spec.ts',
    'product.spec.ts',
    'review.spec.ts',
    'verification.spec.ts',
    'experience.spec.ts',
    'live-adapter.spec.ts',
    'backend-bridge.spec.ts',
    'cli-installation.spec.ts',
  ],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 20_000,
  // Eight viewport journeys plus mobile/desktop captures use one serial browser.
  globalTimeout: 420_000,
  expect: { timeout: 5_000 },
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [server('web', 3000), server('demo', 3001)],
});
