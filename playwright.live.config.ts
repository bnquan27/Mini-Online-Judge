import { defineConfig } from '@playwright/test'
export default defineConfig({
  testMatch: ['**/*.spec.ts', '**/*.live.ts'],
  workers: 1,
  timeout: 90000,
  outputDir: 'test-results/live',
  use: {
    baseURL: process.env.ORIGIN || 'http://localhost:3010',
    launchOptions: { executablePath: process.env.CHROMIUM },
    viewport: { width: 1366, height: 768 },
    actionTimeout: 8000,
  },
})
