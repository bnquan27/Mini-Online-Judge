import { defineConfig } from '@playwright/test'
const url = 'http://127.0.0.1:4198'
export default defineConfig({
  testMatch: '**/*.spec.ts',
  use: {
    launchOptions: { executablePath: process.env.CHROMIUM },
    actionTimeout: 5000,
    baseURL: url,
    viewport: { width: 1366, height: 768 },
  },
  webServer: {
    command: 'npm run api',
    url,
    env: { DATA_DIR: ':memory:', STATIC: '1', PORT: '4198', ORIGIN: url },
  },
  workers: 1,
})
