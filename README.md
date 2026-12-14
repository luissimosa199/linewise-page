# LineWise workspace

> **Chat-to-Webhook & ERP Document Router** — turn WhatsApp snaps, forwarded emails, and PDFs into math-verified line items in seconds.

This repo is the web front end of **Linewise**; the core API and workers live in `linewise-api`. Full vision, architecture and roadmap: [PRODUCT-BRIEF.md](PRODUCT-BRIEF.md).

## Target scope of this repo

- **Zero-signup "Receipt-to-JSON" playground:** drop a receipt, see the JSON, math check and sample webhook payload.
- **Product site & docs:** pricing, `POST /v1/extract` reference (sync/async), webhook signing (`HMAC-SHA256`) and replay inspector.
- **Workspace dashboard:** review/confirm/edit documents, vendor & category rules, custom schemas, delivery logs.
- **Integrations & settings:** OAuth connections (Google, Meta, GitHub), Sheets/Drive/S3, NetSuite/QuickBooks, WhatsApp pairing, `@in.linewise.app` inbox, API keys, usage & billing.

## Workspace

Sign in and open `/inbox`. Press **U** to capture photos or select images, PDFs and ZIPs. Each page becomes one receipt. A batch accepts up to 20 images or pages and 32 MB in total. The browser prepares each upload for the 4 MB web proxy.

The inbox combines saved tickets with up to 100 recent unfiled uploads. **J**, **K**, **X** and **Enter** navigate, select and open receipts. Verified documents open at `/documents/[id]` in a read-only summary. **Edit** opens reconciliation, and **J** opens the developer drawer. **Ctrl/Cmd+K** searches commands in English and Spanish.

Saving a ticket files the original extraction. Corrections, vendor rules and demo integrations stay in account-scoped storage in this browser. Clearing site data removes them. Channels, destination tests, Webhook deliveries, schemas and API Keys are simulations. Use test data only. The public playground uses samples.

Choose the display language and theme in the header. Regional formats are independent under `/settings/account`. `/analytics` separates saved spend by currency. Legacy receipts without currency use ARS. Excel exports contain numeric amounts. CSV uses UTF-8 with BOM and a comma for US and Mexico or a semicolon for other supported regions.

The old dashboard, scan, ticket, duplicate, parsing error, stats and profile URLs redirect through `next.config.js`. The brand reference is in [BRAND.md](BRAND.md).

## Local development

Use Node.js 24.22.3, pinned in `.nvmrc`. With nvm or nvm-windows, install and select it with `nvm install 24.22.3` and `nvm use 24.22.3`. This release bundles npm 11.19.1; install dependencies with `npm ci`.

Set `NEXT_PUBLIC_LINEWISE_APP_URL` in `.env.local` to the base URL of `linewise-api` without a trailing slash. Set the same variable in your deployment environment before building the app.

Run `npm run dev` for development. For browser verification, install Chromium with `npx playwright install chromium`, set `NEXT_PUBLIC_LINEWISE_APP_URL=http://127.0.0.1:43171` for the test build, run `npm run build` and then `npm run test:workspace`. The test hosts a fixture API and Next.js locally on ports 43171 and 43172. Rebuild with your deployment URL for release.

## Guía rápida

Abre la bandeja y pulsa **U** para subir un recibo. Si el total coincide, verás un resumen. Si hay diferencias o campos pendientes de confirmación, podrás revisarlos en el editor. Las correcciones se guardan en este navegador. Al guardar el recibo en tu cuenta, se archiva la extracción original.

Elige el idioma en la barra superior y el formato regional en tu cuenta. En **Exportaciones y gastos** puedes descargar los recibos en Excel o CSV, con importes separados por moneda.

Contribuciones
Si deseas contribuir al proyecto puedes abrir issues o PRs. También puedes contactarme por mail a simosa37@gmail.com

¡Gracias por leer!
