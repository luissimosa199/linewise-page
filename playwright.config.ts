import { defineConfig, devices } from "@playwright/test";

const host = "127.0.0.1";
const apiPort = Number(process.env.E2E_API_PORT || 43171);
const webPort = Number(process.env.E2E_WEB_PORT || 43172);
const apiUrl = `http://${host}:${apiPort}`;
const webUrl = `http://${host}:${webPort}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: {
    timeout: 7_000,
  },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  outputDir: "test-results",
  use: {
    baseURL: webUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "off",
    viewport: { width: 1366, height: 900 },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1366, height: 900 },
      },
    },
  ],
  webServer: {
    command: `npx next start -H ${host} -p ${webPort}`,
    url: `${webUrl}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      NODE_ENV: "production",
      NEXT_PUBLIC_LINEWISE_APP_URL: apiUrl,
      ...(process.env.NEXT_PUBLIC_ENABLE_DESTINATIONS !== undefined
        ? {
            NEXT_PUBLIC_ENABLE_DESTINATIONS:
              process.env.NEXT_PUBLIC_ENABLE_DESTINATIONS,
          }
        : {}),
    },
  },
});
