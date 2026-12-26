import { test as base, expect, type Page } from "@playwright/test";
import { MockApiServer } from "./mock-api";

type WorkerFixtures = {
  mockApi: MockApiServer;
};

type TestFixtures = {
  resetMockApi: void;
  consoleErrors: string[];
};

export async function loginAsTestUser(
  page: Page,
  credentials?: { email?: string; password?: string },
): Promise<void> {
  const email = credentials?.email ?? "test@example.com";
  const password = credentials?.password ?? "fixture-only";
  await page.goto("/login");
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill(password);
  await page.locator("form button").click();
  await page.waitForURL("**/inbox");
  await page.locator("main").waitFor();
  await page.waitForLoadState("networkidle");
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  mockApi: [
    async ({}, provide) => {
      const server = new MockApiServer();
      await server.start();
      try {
        await provide(server);
      } finally {
        await server.stop();
      }
    },
    { scope: "worker" },
  ],
  resetMockApi: [
    async ({ mockApi }, provide) => {
      mockApi.reset();
      await provide();
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page }, provide) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message.slice(0, 250)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          errors.push(msg.text().slice(0, 250));
        }
      });
      await provide(errors);
    },
    { auto: true },
  ],
  page: async ({ page, baseURL }, provide) => {
    const allowedOrigin = baseURL ?? "http://127.0.0.1:43172";
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (
        url.startsWith(allowedOrigin) ||
        url.startsWith("blob:") ||
        url.startsWith("data:")
      ) {
        return route.continue();
      }
      return route.abort();
    });
    await page.route("**/api/user_agent_info", (route) =>
      route.fulfill({ json: {} }),
    );
    await provide(page);
  },
});

export { expect };
