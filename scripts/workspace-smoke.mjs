// Run from linewise-page after npm run build. All account and receipt traffic stays on loopback.
// Supports NEXT_PUBLIC_ENABLE_DESTINATIONS=true|false (reconciled with PR #87).
import { chromium } from "playwright";
import http from "node:http";
import assert from "node:assert/strict";
import next from "next";
import { zipSync } from "fflate";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";

process.env.NEXT_PUBLIC_LINEWISE_APP_URL = "http://127.0.0.1:43171";
process.env.NODE_ENV = "production";
const start = (server, port) => new Promise((r) => server.listen(port, "127.0.0.1", r));
(async () => {
  const app = next({ dev: false, hostname: "127.0.0.1", port: 43172 });
  await app.prepare();

  const ticketId = "11111111-1111-4111-8111-111111111111",
    uploadId = "22222222-2222-4222-8222-222222222222";
  const tickets = [
    {
      id: ticketId,
      supermarket: "Mercado Norte",
      date: "2026-12-10 11:24:00",
      total_amount: 44.95,
      currency: "MXN",
      og_ticket_url: "receipt-upload:" + uploadId,
      address: "Centro",
      payment_method: "Visa",
      discount: { desc_items: [{ desc_name: "Offer", desc_amount: 5 }], desc_total: 5 },
      ticket_items: [{ name: "Cafe", quantity: 1, price: 49.95, total: 49.95 }],
    },
  ];
  const job = {
    id: "33333333-3333-4333-8333-333333333333",
    status: "saved",
    parse_result: {
      tickets: [{ supermarket: "Papelera", date: "2026-12-11", total_amount: "16" }],
      items: [{ name: "Tinta", price: "14", quantity: "1", total: "14" }],
      adjustments: [],
    },
  };
  const jobs = [job];
  const schemas = [];
  const vendorRules = [];
  tickets.push({
    ...tickets[0],
    id: "44444444-4444-4444-8444-444444444444",
    supermarket: "Panaderia",
    currency: "USD",
    og_ticket_url: "",
  });
  const photo = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2/4AAAAASUVORK5CYII=",
    "base64",
  );
  const api = http.createServer((req, res) => {
    const path = req.url.split("?")[0];
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const jsonBody = () => {
      try { return rawBody ? JSON.parse(rawBody) : {}; } catch { return {}; }
    };
    res.setHeader("Content-Type", "application/json");
    const send = (v) => res.end(JSON.stringify(v));
    if (path === "/auth/login") return send({ access_token: "test-session" });
    if (path === "/auth/register") return send({ ok: true });
    if (req.headers.authorization !== "Bearer test-session") {
      res.writeHead(401);
      return send({});
    }
    if (path === "/profile") return send({ username: "test@example.com", userId: "test" });
    if (path === "/vendor-rules" && req.method === "GET") return send(vendorRules);
    if (path === "/vendor-rules" && req.method === "POST") {
      const b = jsonBody();
      const rule = {
        id: "55555555-5555-4555-8555-" + String(vendorRules.length + 1).padStart(12, "0"),
        match_tax_id: b.tax_id ? String(b.tax_id).replace(/[^0-9A-Za-z]/g, "").toUpperCase() : null,
        match_vendor_normalized: b.vendor ? String(b.vendor).toLowerCase().trim() : null,
        canonical_vendor_name: b.vendor ?? null,
        default_category: b.category ?? null,
        default_gl_account: null,
        default_tax_code: null,
        field_overrides: {},
        auto_approve: Boolean(b.auto_approve),
        retroactive: Boolean(b.retroactive),
        hit_count: 0,
        is_active: true,
        updated_tickets: 0,
      };
      vendorRules.unshift(rule);
      return send(rule);
    }
    if (path.startsWith("/vendor-rules/") && req.method === "PATCH") {
      const id = path.slice("/vendor-rules/".length);
      const b = jsonBody();
      const target = vendorRules.find((r) => r.id === id);
      if (!target) { res.writeHead(404); return send({}); }
      Object.assign(target, b);
      return send({ ...target, updated_tickets: 0 });
    }
    if (path.startsWith("/vendor-rules/") && req.method === "DELETE") {
      const id = path.slice("/vendor-rules/".length);
      const idx = vendorRules.findIndex((r) => r.id === id);
      if (idx === -1) { res.writeHead(404); return send({}); }
      vendorRules.splice(idx, 1);
      return send({ deleted: true, id });
    }
    if (path === "/items") return send([{ ...tickets[0].ticket_items[0], ticketId }]);
    if (path === "/schemas" && req.method === "GET") return send(schemas);
    if (path === "/schemas" && req.method === "POST") {
      const body = JSON.parse(rawBody || "{}");
      const now = new Date().toISOString();
      const created = { id: "55555555-5555-4555-8555-555555555555", user_email: "test@example.com", scope_type: body.scope_type || "tenant", scope_id: body.scope_id || null, name: body.name, version: 1, json_schema: body.json_schema, is_active: true, created_at: now, updated_at: now };
      schemas.push(created);
      return send(created);
    }
    if (path.startsWith("/schemas/") && path.endsWith("/validate") && req.method === "POST") {
      return send({ valid: true, errors: [], schema_id: schemas[0]?.id, version: schemas[0]?.version ?? 1 });
    }
    if (path.startsWith("/schemas/") && req.method === "PATCH") {
      const id = path.slice("/schemas/".length);
      const found = schemas.find((s) => s.id === id);
      if (!found) { res.writeHead(404); return send({}); }
      Object.assign(found, JSON.parse(rawBody || "{}"), { version: found.version + 1 });
      return send(found);
    }
    if (path.startsWith("/schemas/") && req.method === "DELETE") {
      const id = path.slice("/schemas/".length);
      const idx = schemas.findIndex((s) => s.id === id);
      if (idx >= 0) schemas.splice(idx, 1);
      return send({ id, deleted: true });
    }
    if (path === "/tickets") {
      const sp = new URL(req.url, "http://localhost").searchParams;
      const page = Number(sp.get("page") || 1);
      const limit = Number(sp.get("limit") || 10);
      const startIndex = (page - 1) * limit;
      const slice = tickets.slice(startIndex, startIndex + limit);
      return send({
        tickets: slice,
        total: tickets.length,
        limit,
        page,
        hasNextPage: startIndex + limit < tickets.length,
        summary: {
          total_all: tickets.length,
          needs_review_count: 0,
          verified_count: tickets.length,
          touchless_count: tickets.length,
          synced_this_month: tickets.length,
          currencies: Array.from(new Set(tickets.map((t) => t.currency || "ARS"))).sort(),
        },
      });
    }
    if (path.startsWith("/tickets/")) return send(tickets.find((t) => path.endsWith(t.id)) || null);
    if (path === "/stats")
      return send([
        { id: "TOTAL_COUNT", data: 2 },
        { id: "TOTAL_SPENT", data: 89.9 },
      ]);
    if (path === "/receipt-uploads" && req.method === "POST") {
      const id = req.headers["idempotency-key"];
      assert(id);
      assert.match(req.headers["content-type"], /^multipart\/form-data/);
      jobs.push({ ...job, id, parse_result: {
        ...job.parse_result,
        tickets: [{...job.parse_result.tickets[0], total_amount: "14"}],
      }});
      return send({ id, status: "processing" });
    }
    if (path === "/receipt-uploads") return send([...jobs, job, { ...job, id: uploadId }]);
    if (path.endsWith("/preview") || path.endsWith("/original")) {
      res.setHeader("Content-Type", "image/png");
      return res.end(photo);
    }
    if (path.endsWith("/save")) return send({ ticket_id: ticketId, already_saved: false });
    if (path.startsWith("/receipt-uploads/")) {
      if (path.endsWith(uploadId)) return send({ id: uploadId, status: "saved", ticket_id: ticketId });
      const found = jobs.find((j) => path.endsWith(j.id));
      if (found) return send(found);
    }
    res.writeHead(404);
    return send({});
    });
  });
  await start(api, 43171);
  await start(http.createServer(app.getRequestHandler()), 43172);
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const base = "http://127.0.0.1:43172";
    const apiPaths = [
      "/api/tickets?page=1",
      "/api/items?term=cafe",
      "/api/stats",
      "/api/schemas",
      "/api/vendor-rules",
      "/api/receipt-uploads",
      "/api/receipt-uploads/" + uploadId + "/preview",
      "/api/receipt-uploads/" + uploadId + "/original",
    ];
    for (const path of apiPaths) assert.equal((await ctx.request.get(base + path)).status(), 401, path);
    const page = await ctx.newPage();
    await page.route("**/*", (route) =>
      route.request().url().startsWith(base) || route.request().url().startsWith("blob:")
        ? route.continue()
        : route.abort(),
    );
    await page.route("**/api/user_agent_info", (route) => route.fulfill({ json: {} }));
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (e) => { console.error(page.url(), e.message); errors.push(e.message.slice(0, 200)); });
    page.on("console", (m) => {
      if (m.type() === "error") {
        console.error(page.url(), m.text().slice(0,200));
        errors.push(m.text().slice(0, 200));
      }
    });
    const go = async (path) => {
      const response = await page.goto(base + path);
      assert(response.ok(), path);
      await page.waitForTimeout(400);
    };

    await go("/inbox");
    await page.waitForURL("**/login");
    await go("/register");
    await page.locator("input[name=name]").fill("Test");
    async function submitAuth() {
      await page.locator("input[name=email]").fill("test@example.com");
      await page.locator("input[name=password]").fill("fixture-only");
      await page.locator("form button").click();
    }
    await submitAuth();
    await page.waitForURL("**/login?registered=1");
    await submitAuth();
    await page.waitForURL("**/inbox");
    console.log("Auth redirect, register, login OK");
    await page.locator(`tr[data-document="${tickets[1].id}"]`).waitFor();
    const ids = await page.locator("tr[data-document]").evaluateAll(rows => rows.map(row => row.dataset.document));
    assert.deepEqual(ids.sort(), [ticketId, tickets[1].id, job.id].sort());
    console.log("Overlapping ticket pages and repeated uploads render once per bill");
    for (const path of apiPaths)
      assert.equal(await page.evaluate(async url => (await fetch(url)).status, path), 200, path);
    await go("/documents/" + ticketId);
    await page.getByText("Mercado Norte", { exact: true }).first().waitFor();
    await page.getByRole("button", {name:"Original", exact:true}).click();
    await page.locator('main img[src$="/original"]').waitFor();
    await page.keyboard.press("j");
    await page
      .getByText(/Raw JSON/i)
      .first()
      .waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Edit", exact: true }).first().click();
    await page
      .getByText(/Recalculate/)
      .first()
      .waitFor();
    await go("/inbox");
    await page.keyboard.press("Control+k");
    await page.locator("dialog[open],[aria-modal=true]").first().waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "ES", exact: true }).first().click();
    assert((await page.locator("body").innerText()).includes("Bandeja"));
    await page.getByRole("button", { name: "EN", exact: true }).first().click();
    console.log("Summary, drawer, edit, palette, bilingual toggle OK");

    await go("/inbox");
    await page.keyboard.press("u");
    await page.waitForURL(/upload=true/);
    const gallery = page.locator("input[type=file][multiple]").first();
    await gallery.waitFor({ state: "attached" });
    const pdfPage = await ctx.newPage();
    await pdfPage.setContent("<h1>Invoice</h1><p>Milk 1 x 12.00</p><p>Total $12.00</p>");
    const pdf = await pdfPage.pdf();
    await pdfPage.close();
    const zip = zipSync({ "sample.png": new Uint8Array(photo) });
    await gallery.setInputFiles([
      { name: "sample.zip", mimeType: "application/zip", buffer: Buffer.from(zip) },
      { name: "invoice.pdf", mimeType: "application/pdf", buffer: pdf },
    ]);
    await page.getByText("sample.png", { exact: true }).waitFor();
    await page.getByText("invoice.pdf", { exact: true }).waitFor();
    await page.getByRole("button", { name: /Upload and process/i }).click();
    await page.waitForURL(/\/documents\//);
    assert.equal(jobs.length, 3);
    const saved = page.waitForResponse(r => r.url().endsWith("/save") && r.request().method() === "POST");
    await page.getByRole("button", { name:"Save to tickets" }).click();
    assert.equal((await saved).status(), 200);
    console.log("PDF and ZIP uploads, multipart proxy and document navigation OK");

    const redirects = {
      "/dashboard": "/inbox",
      "/scan": "/inbox?upload=true",
      ["/ticket/" + ticketId]: "/documents/" + ticketId,
      "/duplicate-ticket": "/inbox?status=duplicate",
      "/parsing-error": "/inbox?status=needs_review",
      "/stats": "/analytics",
      "/profile": "/settings/account",
    };
    for (const [from, to] of Object.entries(redirects)) {
      const r = await ctx.request.get(base + from, { maxRedirects: 0 });
      assert([307, 308].includes(r.status()));
      assert.equal(new URL(r.headers().location, base).href, base + to);
      assert.equal(await page.evaluate(async url => (await fetch(url,{redirect:"manual"})).status, to),200,to);
    }
    console.log("7 redirects + protected proxies OK");
    await go("/analytics");
    for(const currency of ["USD","MXN"]) {
      await page.locator("main").getByText(currency + " $44,95", {exact:true}).first().waitFor();
    }
    assert(!(await page.locator("main").innerText()).includes("89,90"));
    for(const format of ["CSV", "Excel"]) {
      const download = page.waitForEvent("download");
      await page.getByRole("button",{name:new RegExp(format)}).click();
      const bytes = await readFile(await (await download).path());
      if(format==="CSV") {
        assert.equal(bytes.subarray(0,3).toString("hex"),"efbbbf");
        assert(bytes.toString().includes(";44,95"));
      } else assert.equal(bytes.subarray(0,2).toString(),"PK");
    }
    console.log("CSV and spreadsheet downloads OK");
    const button = name => page.getByRole("button", { name, exact: true }).first();
    await go("/developers/webhooks");
    await button("Reveal").click();
    await button("Rotate secret").click();
    await page.getByRole("dialog").getByRole("button", { name: "Rotate secret" }).click();
    await page.getByText(/Previous secret expires/).waitFor();
    await button("Replay").click();
    await page.getByText(/Event replayed/).waitFor();
    await go("/developers/schemas");
    await button("JSON Schema").click();
    JSON.parse(await page.locator("main pre").innerText());
    await button("Zod TypeScript").click();
    assert((await page.locator("main pre").innerText()).includes("z.object"));
    await button("Save schema").click();
    await page.getByText(/Saved to workspace/i).waitFor();
    assert.equal(schemas.length, 1);
    await button("Validate payload").click();
    await page.getByText(/Payload matches schema/i).waitFor();
    await go("/developers/api-keys");
    await page.getByLabel("Key name").fill("Smoke fixture");
    await button("Create API Key").click();
    const secret = await page.locator("dialog code").innerText();
    assert(secret.startsWith("lw_demo_"));
    await page.keyboard.press("Escape");
    assert(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes(secret));
    console.log("Webhook rotation and replay, schema outputs and one-time API Key OK");
    await go("/rules");
    await page.locator("input[name=vendor]").fill("Mercado Norte");
    await page.locator("input[name=tax_id]").fill("30-54808315-6");
    await page.locator("input[name=category]").fill("Groceries");
    await page.getByRole("button", { name: "Save rule" }).click();
    await page.getByText("30548083156", { exact: true }).waitFor();
    await page.getByLabel("Apply to existing documents · Mercado Norte").click();
    await page.reload();
    await page.getByText("Groceries", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("Apply to existing documents · Mercado Norte").isChecked(), true);
    await page.getByRole("button", { name: "Remove Mercado Norte" }).click();
    await page.getByText(/Change a category on a document/i).waitFor();
    console.log("Persistent vendor rules CRUD (create, toggle, reload, delete) OK");
    await go("/inbox");
    const screenshot = async (name) =>
      process.env.LW_SCREENSHOTS && page.screenshot({ path: join(tmpdir(), "lw-test-" + name + ".png") });
    const routes = [
      "/inbox",
      "/inbox?upload=true",
      "/documents/" + ticketId,
      "/documents/" + job.id,
      "/analytics",
      "/channels",
      "/destinations",
      "/rules",
      "/developers/webhooks",
      "/developers/schemas",
      "/developers/api-keys",
      "/settings/account",
      "/login",
      "/register",
      "/",
    ];
    for (const [lang, theme, width] of [
      ["en", "light", 1366],
      ["es", "dark", 360],
      ["es", "light", 1024],
      ["en", "dark", 390],
    ]) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate(
        ([l, t]) => {
          localStorage.setItem("linewise.lang", l);
          localStorage.setItem("linewise.theme", t);
        },
        [lang, theme],
      );
      for (const [index, path] of routes.entries()) {
        await go(path);
        const state = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          dark: document.documentElement.classList.contains("dark"),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          title: document.querySelector("h1")?.innerText,
          clipped: [...document.querySelectorAll("button,a,label")]
            .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 3 && el.innerText.trim())
            .map((el) => el.innerText.trim())
            .slice(0, 3),
        }));
        if (
          state.lang !== lang ||
          state.dark !== (theme === "dark") ||
          state.overflow > 1 ||
          state.clipped.length
        )
          errors.push(JSON.stringify({path,width,state}));
        if ([0, 1, 2, 3, 4, 8, 14].includes(index) && [1366, 360].includes(width))
          await screenshot(width + "-" + index);
        if (path === "/destinations" && process.env.NEXT_PUBLIC_ENABLE_DESTINATIONS === "true")
          assert(
            (await page.locator("main").innerText()).includes("Google Sheets"),
            "Destinations cards expected when NEXT_PUBLIC_ENABLE_DESTINATIONS=true",
          );
        if (index === 2)
          assert.equal(
            await page.locator("main input[type=number]").count(),
            0,
            "Verified should open read-only",
          );
        if (index === 3)
          assert(
            (await page.locator("main input,main textarea").count()) > 0,
            "Mismatch should open in edit",
          );
      }
      console.log("checked", routes.length, lang, theme, width);
    }

    await page.evaluate(() => localStorage.setItem("linewise.lang","en"));
    await go("/inbox?status=synced&sort=total_desc&limit=10");
    await page.locator(`tr[data-document="${ticketId}"] a`).first().click();
    await page.waitForURL("**/documents/" + ticketId);
    await page.getByRole("link", { name: /Back to inbox/i }).first().click();
    await page.waitForURL(/\/inbox\?.*status=synced.*sort=total_desc.*limit=10/);
    console.log("Inbox filter/sort/limit URL state restored when returning from document detail");

    await go("/documents/" + job.id);
    const vendorInput = page.locator("form[data-dirty] input").first();
    await vendorInput.fill("Unsaved Draft Vendor");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(350);
    assert.equal(await vendorInput.inputValue(), "Unsaved Draft Vendor");
    console.log("Unsaved workbench edits preserved across focus refetch");

    await page.getByRole("button",{name:"Recalculate"}).click();
    await page.getByRole("button",{name:"Save changes"}).click();
    await page.getByRole("button",{name:"Edit", exact:true}).waitFor();
    await page.reload();
    await page.getByRole("button",{name:"Edit", exact:true}).waitFor();
    console.log("Local math corrections persist and reopen in summary");
    console.log("browser errors", errors.slice(0, 5));
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
})()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
