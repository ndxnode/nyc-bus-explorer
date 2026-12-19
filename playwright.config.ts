import { defineConfig } from '@playwright/test'
const external = process.env.SITE
const local = 'http://127.0.0.1:4195/'
export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  timeout: 45000,
  expect: { timeout: 10000 },
  workers: 2,
  use: {
    baseURL: external || local,
    headless: true,
    reducedMotion: 'reduce',
    viewport: { width: 1366, height: 880 },
    trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  webServer: external
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4195 --strictPort',
        url: local,
        reuseExistingServer: false,
      },
})
