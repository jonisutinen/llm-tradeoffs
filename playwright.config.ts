import { defineConfig, devices } from '@playwright/test'
const port = Number(process.env.E2E_PORT ?? 4397)
export default defineConfig({
  testDir: 'e2e', fullyParallel: true, reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, serviceWorkers: 'block' },
  webServer: { command: 'node scripts/serve.mjs', url: `http://127.0.0.1:${port}`, env: { PORT: String(port) }, reuseExistingServer: false },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ],
})
