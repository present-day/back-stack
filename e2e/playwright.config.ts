import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.E2E_PORT ?? 4173)
export const demoPort = port + 1

export default defineConfig({
  testDir: '.',
  testMatch: process.env.NIGHTLY ? '*.nightly.ts' : '*.e2e.ts',
  outputDir: '../node_modules/.e2e-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: [
    {
      command: `vite build --config e2e/vite.config.mts && vite preview --config e2e/vite.config.mts --host 127.0.0.1 --port ${port} --strictPort`,
      cwd: '..',
      port,
      reuseExistingServer: false,
    },
    {
      command: `vite build --config demo/vite.config.mts && vite preview --config demo/vite.config.mts --host 127.0.0.1 --port ${demoPort} --strictPort`,
      cwd: '..',
      port: demoPort,
      reuseExistingServer: false,
    },
  ],
})
