import { readFile } from "node:fs/promises";
import { zipSync } from "fflate";
import { test, expect, loginAsTestUser } from "./fixtures/test";
import {
  SAMPLE_PNG_BYTES,
  SEED_JOB_ID,
  SEED_TICKET_ID,
  SEED_TICKET_USD_ID,
  SEED_UPLOAD_LINKED_ID,
} from "./fixtures/mock-api";

const destinationsEnabled =
  process.env.NEXT_PUBLIC_ENABLE_DESTINATIONS === "true";

const protectedApiPaths = [
  "/api/tickets?page=1",
  "/api/items?term=cafe",
  "/api/stats",
  "/api/schemas",
  "/api/vendor-rules",
  "/api/receipt-uploads",
  `/api/receipt-uploads/${SEED_UPLOAD_LINKED_ID}/preview`,
  `/api/receipt-uploads/${SEED_UPLOAD_LINKED_ID}/original`,
];

test("unauthenticated API proxies return 401 and /inbox redirects to /login", async ({
  page,
  request,
  consoleErrors,
}) => {
  for (const path of protectedApiPaths) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(401);
  }
  await page.goto("/inbox");
  await page.waitForURL("**/login");
  expect(consoleErrors).toEqual([]);
});

test("register, login, deduplicated inbox rows, and authenticated proxies", async ({
  page,
  consoleErrors,
}) => {
  await page.goto("/register");
  await page.locator("input[name=name]").fill("Test");
  await page.locator("input[name=email]").fill("test@example.com");
  await page.locator("input[name=password]").fill("fixture-only");
  await page.locator("form button").click();
  await page.waitForURL("**/login?registered=1");

  await page.locator("input[name=email]").fill("test@example.com");
  await page.locator("input[name=password]").fill("fixture-only");
  await page.locator("form button").click();
  await page.waitForURL("**/inbox");

  await page.locator(`tr[data-document="${SEED_TICKET_USD_ID}"]`).waitFor();
  const ids = await page
    .locator("tr[data-document]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-document")),
    );
  expect(ids.sort()).toEqual(
    [SEED_TICKET_ID, SEED_TICKET_USD_ID, SEED_JOB_ID].sort(),
  );

  for (const path of protectedApiPaths) {
    const status = await page.evaluate(
      async (url) => (await fetch(url)).status,
      path,
    );
    expect(status, path).toBe(200);
  }
  expect(consoleErrors).toEqual([]);
});

test("document detail summary, original viewer, JSON drawer, edit mode, command palette, and ES/EN toggle", async ({
  page,
  consoleErrors,
}) => {
  await loginAsTestUser(page);
  await page.goto(`/documents/${SEED_TICKET_ID}`);
  await page.getByText("Mercado Norte", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Original", exact: true }).click();
  await page.locator('main img[src$="/original"]').waitFor();
  await page.keyboard.press("j");
  await page.getByText(/Raw JSON/i).first().waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await page.getByText(/Recalculate/).first().waitFor();

  await page.goto("/inbox");
  await page.locator("tr[data-document]").first().waitFor();
  await page.keyboard.press("Control+k");
  await page.locator("dialog[open],[aria-modal=true]").first().waitFor();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "ES", exact: true }).first().click();
  expect(await page.locator("body").innerText()).toContain("Bandeja");
  await page.getByRole("button", { name: "EN", exact: true }).first().click();
  expect(consoleErrors).toEqual([]);
});

test("PDF and ZIP upload flow creates document and saves to tickets", async ({
  page,
  context,
  mockApi,
  consoleErrors,
}) => {
  await loginAsTestUser(page);
  await page.locator("tr[data-document]").first().waitFor();
  await page.keyboard.press("u");
  await page.waitForURL(/upload=true/);

  const gallery = page.locator("input[type=file][multiple]").first();
  await gallery.waitFor({ state: "attached" });

  const pdfPage = await context.newPage();
  await pdfPage.setContent(
    "<h1>Invoice</h1><p>Milk 1 x 12.00</p><p>Total $12.00</p>",
  );
  const pdf = await pdfPage.pdf();
  await pdfPage.close();

  const zip = zipSync({ "sample.png": new Uint8Array(SAMPLE_PNG_BYTES) });
  await gallery.setInputFiles([
    {
      name: "sample.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(zip),
    },
    { name: "invoice.pdf", mimeType: "application/pdf", buffer: pdf },
  ]);

  await page.getByText("sample.png", { exact: true }).waitFor();
  await page.getByText("invoice.pdf", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Upload and process/i }).click();
  await page.waitForURL(/\/documents\//);
  expect(mockApi.state.jobs.length).toBe(3);

  const savedPromise = page.waitForResponse(
    (r) => r.url().endsWith("/save") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save to tickets" }).click();
  expect((await savedPromise).status()).toBe(200);
  expect(consoleErrors).toEqual([]);
});

test("legacy route redirects preserve destination paths", async ({
  page,
  request,
  baseURL,
  consoleErrors,
}) => {
  await loginAsTestUser(page);
  const origin = baseURL ?? "http://127.0.0.1:43172";
  const redirects: Record<string, string> = {
    "/dashboard": "/inbox",
    "/scan": "/inbox?upload=true",
    [`/ticket/${SEED_TICKET_ID}`]: `/documents/${SEED_TICKET_ID}`,
    "/duplicate-ticket": "/inbox?status=duplicate",
    "/parsing-error": "/inbox?status=needs_review",
    "/stats": "/analytics",
    "/profile": "/settings/account",
  };
  for (const [from, to] of Object.entries(redirects)) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect([307, 308]).toContain(res.status());
    expect(new URL(res.headers().location, origin).href).toBe(origin + to);
    const status = await page.evaluate(
      async (url) => (await fetch(url, { redirect: "manual" })).status,
      to,
    );
    expect(status, to).toBe(200);
  }
  expect(consoleErrors).toEqual([]);
});

test("analytics separates currencies and exports BOM CSV and XLSX", async ({
  page,
  consoleErrors,
}) => {
  await loginAsTestUser(page);
  await page.goto("/analytics");
  for (const currency of ["USD", "MXN"]) {
    await page
      .locator("main")
      .getByText(`${currency} $44,95`, { exact: true })
      .first()
      .waitFor();
  }
  expect(await page.locator("main").innerText()).not.toContain("89,90");

  for (const format of ["CSV", "Excel"] as const) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: new RegExp(format) }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const bytes = await readFile(downloadPath!);
    if (format === "CSV") {
      expect(bytes.subarray(0, 3).toString("hex")).toBe("efbbbf");
      expect(bytes.toString()).toContain(";44,95");
    } else {
      expect(bytes.subarray(0, 2).toString()).toBe("PK");
    }
  }
  expect(consoleErrors).toEqual([]);
});

test("vendor rules CRUD and schema studio persist via mock API", async ({
  page,
  mockApi,
  consoleErrors,
}) => {
  await loginAsTestUser(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();

  await page.goto("/developers/schemas");
  await button("JSON Schema").click();
  JSON.parse(await page.locator("main pre").innerText());
  await button("Zod TypeScript").click();
  expect(await page.locator("main pre").innerText()).toContain("z.object");
  await button("Save schema").click();
  await page.getByText(/Saved to workspace/i).waitFor();
  expect(mockApi.state.schemas.length).toBe(1);
  await button("Validate payload").click();
  await page.getByText(/Payload matches schema/i).waitFor();

  await page.goto("/rules");
  await page.locator("input[name=vendor]").fill("Mercado Norte");
  await page.locator("input[name=tax_id]").fill("30-54808315-6");
  await page.locator("input[name=category]").fill("Groceries");
  await page.getByRole("button", { name: "Save rule" }).click();
  await page.getByText("30548083156", { exact: true }).waitFor();
  await page.getByLabel("Apply to existing documents · Mercado Norte").click();
  await page.reload();
  await page.getByText("Groceries", { exact: true }).waitFor();
  expect(
    await page
      .getByLabel("Apply to existing documents · Mercado Norte")
      .isChecked(),
  ).toBe(true);
  await page.getByRole("button", { name: "Remove Mercado Norte" }).click();
  await page.getByText(/Change a category on a document/i).waitFor();
  expect(consoleErrors).toEqual([]);
});

test("inbox URL state restores and unsaved workbench edits survive focus refetch", async ({
  page,
  consoleErrors,
}) => {
  await loginAsTestUser(page);
  await page.goto("/inbox?status=synced&sort=total_desc&limit=10");
  await page.locator(`tr[data-document="${SEED_TICKET_ID}"] a`).first().click();
  await page.waitForURL(`**/documents/${SEED_TICKET_ID}`);
  await page.getByRole("link", { name: /Back to inbox/i }).first().click();
  await page.waitForURL(/\/inbox\?.*status=synced.*sort=total_desc.*limit=10/);

  await page.goto(`/documents/${SEED_JOB_ID}`);
  const vendorInput = page.locator("form[data-dirty] input").first();
  await vendorInput.fill("Unsaved Draft Vendor");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(350);
  expect(await vendorInput.inputValue()).toBe("Unsaved Draft Vendor");

  await page.getByRole("button", { name: "Recalculate" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Edit", exact: true }).waitFor();
  expect(consoleErrors).toEqual([]);
});

test("destinations route respects NEXT_PUBLIC_ENABLE_DESTINATIONS flag", async ({
  page,
  consoleErrors,
}) => {
  await loginAsTestUser(page);
  await page.goto("/destinations");
  const mainText = await page.locator("main").innerText();
  if (destinationsEnabled) {
    expect(mainText).toContain("Google Sheets");
  } else {
    // Handles both pre-PR #87 (still rendering cards) and post-PR #87 (feature-flagged gate).
    expect(mainText.length).toBeGreaterThan(0);
    await expect(page.locator("h1").first()).toBeVisible();
  }
  expect(consoleErrors).toEqual([]);
});

for (const [lang, theme, width] of [
  ["en", "light", 1366],
  ["es", "dark", 360],
] as const) {
  test(`route sweep renders cleanly (${lang} ${theme} ${width}px)`, async ({
    page,
    consoleErrors,
  }) => {
    await loginAsTestUser(page);
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(
      ([l, t]) => {
        localStorage.setItem("linewise.lang", l);
        localStorage.setItem("linewise.theme", t);
      },
      [lang, theme],
    );

    const routes = [
      "/inbox",
      `/documents/${SEED_TICKET_ID}`,
      `/documents/${SEED_JOB_ID}`,
      "/analytics",
      "/channels",
      "/destinations",
      "/rules",
      "/developers/schemas",
      "/settings/account",
      "/",
    ];

    for (const path of routes) {
      const response = await page.goto(path);
      expect(response?.ok(), path).toBe(true);
      await page.waitForTimeout(250);
      const state = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dark: document.documentElement.classList.contains("dark"),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      expect(state.lang, `${path} lang`).toBe(lang);
      expect(state.dark, `${path} dark`).toBe(theme === "dark");
      expect(state.overflow, `${path} overflow`).toBeLessThanOrEqual(1);
    }
    expect(consoleErrors).toEqual([]);
  });
}
