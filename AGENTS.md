<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md — `linewise-page`

Cold-start reference for coding agents working in `luissimosa199/linewise-page`.

## 1. Runtime & Commands

- **Node.js:** `24.22.3` (pinned in `.nvmrc`), npm `11.19.1`; install with `npm ci`.
- **Stack:** Next.js `16.4.6` (App Router), React `19.3.1`, TypeScript `5`, Tailwind CSS `3`, TanStack Query `5`.
- **Dev server:** `npm run dev`
- **Lint:** `npm run lint`
- **Build:** `npm run build`
- **End-to-end smoke test:**
  ```bash
  NEXT_PUBLIC_LINEWISE_APP_URL=http://127.0.0.1:43171 npm run build
  npm run test:workspace
  ```
  `scripts/workspace-smoke.mjs` runs a loopback fixture API on `127.0.0.1:43171` and Next.js on `127.0.0.1:43172` via Playwright Chromium.

## 2. Environment Variables

| Variable | Usage |
| --- | --- |
| `NEXT_PUBLIC_LINEWISE_APP_URL` | Base URL of `linewise-api` (no trailing slash). Required at build and runtime. |
| `PG_URI` | Legacy direct Postgres connection used only by `src/app/api/user_agent_info/route.ts`. |

## 3. Route & BFF Proxy Map

### App Router Pages (`src/app/`)

- **Public & Auth:** `/` (landing & sample playground), `/login`, `/register`, `/forgot-password`, `/reset-password` (`src/utils/passwordReset.ts`).
- **Workspace (`src/app/(workspace)/`):**
  - `/inbox` — server-paginated document inbox, upload modal (`U`), source/status/currency filters, bulk review & delete.
  - `/documents/[id]` — summary-first receipt viewer, multi-page PDF pager, **Needs review** banner & field warnings, reconciliation editor, developer JSON drawer (`J`).
  - `/analytics` — currency-separated spend breakdown and `.xlsx` / `.csv` exports (`analytics/export.ts`).
  - `/rules` — vendor & category memory rules CRUD (backed by `/api/vendor-rules`).
  - `/channels` — live Resend inbound email config/allowlist/logs + simulated WhatsApp pairing.
  - `/destinations` — simulated destination router & filename template builder.
  - `/developers/schemas` — live custom JSON Schema CRUD & dry-run validator (backed by `/api/schemas`).
  - `/developers/webhooks` — simulated webhook secret rotation & replay.
  - `/developers/api-keys` — simulated one-time API key creation.
  - `/settings/account` — account settings and independent regional formatting.
- **Legacy redirects (`next.config.js`):** `/dashboard` -> `/inbox`, `/scan` -> `/inbox?upload=true`, `/ticket/:id` -> `/documents/:id`, `/duplicate-ticket` -> `/inbox?status=duplicate`, `/parsing-error` -> `/inbox?status=needs_review`, `/stats` -> `/analytics`, `/profile` -> `/settings/account`.

### Next.js API Proxy Routes (`src/app/api/`)

All workspace API calls go through Next.js Route Handlers that forward the session JWT to `NEXT_PUBLIC_LINEWISE_APP_URL`:

- `src/app/api/receipt-uploads/**` -> `linewise-api` `/receipt-uploads` (multipart upload, list, detail, `/preview`, `/original`, `/save`, delete)
- `src/app/api/tickets/route.ts`, `src/app/api/tickets/[id]/route.ts` -> `/tickets` & `/tickets/:id`
- `src/app/api/items/route.ts` -> `/items`
- `src/app/api/stats/route.ts` -> `/stats`
- `src/app/api/vendor-rules/route.ts`, `[id]/route.ts`, `learn-from-ticket/[ticketId]/route.ts` -> `/vendor-rules`
- `src/app/api/schemas/route.ts`, `[id]/route.ts`, `[id]/validate/route.ts` -> `/schemas`
- `src/app/api/channels/email/config/route.ts`, `logs/route.ts` -> `/channels/email/*`
- `src/app/api/user_agent_info/route.ts` -> legacy direct `pg` handler (`PG_URI`)

## 4. Live vs. Simulated Boundary

| Surface | Backing Store |
| --- | --- |
| Auth & Password Reset | Live (`linewise-api` + Resend) |
| Uploads, Multi-page PDFs, Previews, Delete | Live (`linewise-api` + S3) |
| Reviewed Bill Edits & Original Extraction Diff | Live (`PATCH /api/tickets/[id]`) |
| Vendor & Category Rules (`/rules`) | Live (`/api/vendor-rules`) |
| Custom JSON Schemas (`/developers/schemas`) | Live (`/api/schemas`) |
| Inbound Email Config & Logs (`/channels`) | Live (`/api/channels/email/*`) |
| WhatsApp, Destinations, Webhooks, API Keys, Playground | Client-side simulation (`useLocal`) |

## 5. UI, i18n & Coding Conventions

- **Brand & visual system:** Follow `BRAND.md` strictly — achromatic surfaces (`#F8FAFC`/`#FFFFFF` light, `#09090B`/`#111114` dark), color reserved for semantic verification state (Emerald verified, Rose mismatch, Violet AI-imputed provenance, Amber warning/duplicate).
- **Typography & numbers:** Use `tabular-nums` on all numeric/date cells and `JetBrains Mono` for code, JSON, and tax IDs. Always prefix 3-letter ISO-4217 currency codes and use the shared locale-aware decimal formatting helpers in the receipt editor.
- **Bilingual (`EN`/`ES`):** Maintain parity for all new UI strings. Spanish uses neutral *tú* (never *vosotros* or *voseo*) and keeps developer terms (`Webhook`, `JSON`, `API Key`, `Endpoint`, `Payload`) in English.
- **Data fetching:** Scope TanStack Query keys by account so switching accounts never leaks cached records; keep `refetchOnWindowFocus` aligned with inbox/document workflows.
- **Branching:** Default production branch is `master`; integration branch is `staging`. Update `scripts/workspace-smoke.mjs` when changing core inbox, document, or proxy contracts.
