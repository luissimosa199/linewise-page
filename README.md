# LineWise workspace

> **Chat-to-Webhook & ERP Document Router** — turn WhatsApp snaps, forwarded emails, and PDFs into math-verified line items in seconds.

This repo is the web front end of **LineWise**; the core API and background workers live in [`linewise-api`](https://github.com/luissimosa199/linewise-api).

## Workspace overview

Sign in (or register / reset your password via `/forgot-password` and `/reset-password`) and open `/inbox`. Press **U** to capture photos or select images, multi-page PDFs, and ZIPs. Multi-page PDFs upload as a single unified document with page-by-page navigation in the viewer (up to 15 MiB per file on the API; batches accept up to 20 files / 32 MiB total).

The inbox is server-paginated and combines saved tickets with all unfiled uploads, with account-scoped TanStack Query caching and focus refresh. Use **J**, **K**, **X**, and **Enter** to navigate, select, and open documents, or run single and bulk review/delete actions directly from the inbox. **Ctrl/Cmd+K** opens the command palette in English and Spanish.

Verified documents open at `/documents/[id]` in a read-only summary. Documents with validation or math warnings display a **Needs review** banner and field-level warnings. **Edit** opens the reconciliation editor (with standardized locale decimal formatting and LLM-suggested default categories on unfiled drafts), and **J** opens the developer drawer.

### Live vs. simulated features

- **Persisted to PostgreSQL via `linewise-api`:**
  - Authentication, registration, and self-serve password reset (`/login`, `/register`, `/forgot-password`, `/reset-password`).
  - Document uploads, display WebP / multi-page PDF previews, and single/bulk deletion.
  - Reviewed bill edits and original extraction comparison (`PATCH /api/tickets/[id]`).
  - Vendor & category memory rules (`/rules` -> `/api/vendor-rules`).
  - Custom JSON Schemas (`/developers/schemas` -> `/api/schemas`).
  - Inbound email forwarding config, sender allowlist, and live ingestion logs (`/channels` -> `/api/channels/email/*`).
- **Client-side simulations (demo data only):**
  - WhatsApp sender pairing (`/channels`), Destinations (`/destinations`), Webhooks (`/developers/webhooks`), API Keys (`/developers/api-keys`), and the public Playground (`/`).

Choose the display language (`EN`/`ES`) and theme in the header; regional number/date formats live independently under `/settings/account`. `/analytics` separates saved spend by currency (legacy receipts without currency default to `ARS`). Excel (`.xlsx`) exports contain numeric amounts; CSV uses UTF-8 with BOM and a comma for `US`/`MX` or a semicolon for other supported regions.

Legacy URLs (`/dashboard`, `/scan`, `/ticket/:id`, `/duplicate-ticket`, `/parsing-error`, `/stats`, `/profile`) redirect through `next.config.js`. Brand and UI rules are documented in [BRAND.md](BRAND.md).

## Local development

Use Node.js `24.22.3`, pinned in `.nvmrc`. With `nvm` or `nvm-windows`:

```bash
nvm install 24.22.3
nvm use 24.22.3
npm ci
```

Configure `.env.local`:

- `NEXT_PUBLIC_LINEWISE_APP_URL` — base URL of `linewise-api` without a trailing slash (also required in deployment environments before `npm run build`).
- `PG_URI` — optional PostgreSQL connection string used only by the legacy `/api/user_agent_info` route.

Run the development server:

```bash
npm run dev
```

For browser verification, install Chromium with `npx playwright install chromium`, set `NEXT_PUBLIC_LINEWISE_APP_URL=http://127.0.0.1:43171` for the test build, run `npm run build`, and then run `npm run test:workspace`. The smoke test hosts a fixture API on port `43171` and Next.js on port `43172`. Rebuild with your deployment URL for release.

### Playwright E2E tests

`@playwright/test` lives in `tests/e2e/` with a resettable loopback stub API (`tests/e2e/fixtures/mock-api.ts`) and failure traces/screenshots configured in `playwright.config.ts`:

```bash
# One-time Chromium + OS dependency install (tested on Ubuntu 26.04 resolute;
# if an older container image lacks codename mapping, install libnss3/libnspr4/libgbm1/libatk-1.0-0t64/libasound2t64/libxkbcommon0/libdrm2 manually via apt)
npx playwright install --with-deps chromium

# Build against the loopback mock API port, then run all specs or a single spec
NEXT_PUBLIC_LINEWISE_APP_URL=http://127.0.0.1:43171 npm run build
npm run test:e2e
npm run test:e2e -- tests/e2e/smoke.spec.ts
```

Set `NEXT_PUBLIC_ENABLE_DESTINATIONS=true` when explicitly verifying the gated `/destinations` cards; leave it unset/`false` for the default production configuration. In the `sbx-linewise` Vercel Sandbox (120s command cap), install Chromium in its own command and run individual spec files rather than chaining build + full suite together.

## Guía rápida

Abre la bandeja (`/inbox`) y pulsa **U** para subir recibos, facturas PDF multipágina o archivos ZIP. Si el total y los campos coinciden, verás un resumen verificado; si hay diferencias o advertencias, aparecerá el aviso de **Requiere revisión** para editarlo en el reconciliador.

Las ediciones de recibos, las reglas de proveedores, los esquemas personalizados y la configuración de correo entrante se guardan en tu cuenta a través de `linewise-api`, conservando la extracción original para comparación. WhatsApp, Destinos, Webhooks y API Keys siguen en modo simulación.

Elige el idioma en la barra superior y el formato regional en `/settings/account`. En `/analytics` puedes exportar tus recibos a Excel o CSV con importes separados por moneda.

## Contribuciones

Si deseas contribuir al proyecto puedes abrir issues o PRs, o escribir a simosa37@gmail.com.
