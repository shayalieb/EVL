import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './e2e/global-setup.js',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    // A stand-in for the model service (see e2e/fake-ai.js).
    { command: 'node e2e/fake-ai.js', url: 'http://127.0.0.1:4200', reuseExistingServer: !process.env.CI },
    {
      command: 'NODE_ENV=development PORT=4100 EXTRA_CLIENT_ORIGINS=http://127.0.0.1:4173 FRONTEND_URL=http://127.0.0.1:4173 AI_FEATURES_BASE_URL=http://127.0.0.1:4200 node src/index.js',
      cwd: './server',
      url: 'http://127.0.0.1:4100/api/ready',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'VITE_API_BASE=http://127.0.0.1:4100/api npm run dev -- --host 127.0.0.1 --port 4173',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
