import { defineConfig } from '@playwright/test'

/** Where `npm run ux` serves the app: Vite's default port, under the app's base path. */
const APP_URL = 'http://localhost:5173/recipes/'

/**
 * Browser tests of the app's history router against the real app, which `npm run ux` serves over the
 * local emulators. They share one Household, so they run one at a time, in file order.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: { baseURL: APP_URL, browserName: 'chromium' },
  webServer: {
    command: 'npm run ux',
    url: APP_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
