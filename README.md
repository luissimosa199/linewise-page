# Linewise - Web App, Playground & Docs

> **Chat-to-Webhook & ERP Document Router** — turn WhatsApp snaps, forwarded emails, and PDFs into math-verified line items in seconds.

This repo is the web front end of **Linewise**; the core API and workers live in `linewise-api`. Full vision, architecture and roadmap: [PRODUCT-BRIEF.md](PRODUCT-BRIEF.md).

## Target scope of this repo

- **Zero-signup "Receipt-to-JSON" playground:** drop a receipt, see the JSON, math check and sample webhook payload.
- **Product site & docs:** pricing, `POST /v1/extract` reference (sync/async), webhook signing (`HMAC-SHA256`) and replay inspector.
- **Workspace dashboard:** review/confirm/edit documents, vendor & category rules, custom schemas, delivery logs.
- **Integrations & settings:** OAuth connections (Google, Meta, GitHub), Sheets/Drive/S3, NetSuite/QuickBooks, WhatsApp pairing, `@in.linewise.app` inbox, API keys, usage & billing.

## Current receipt scanner

Everything below describes what exists today: a camera QR/barcode scanner for Cencosud supermarket receipts (Jumbo, Disco, Easy). It will be kept as a legacy intake path while the Linewise surfaces are built.

## Local development

Use Node.js 24.22.3, pinned in `.nvmrc`. With nvm or nvm-windows, install and select it with `nvm install 24.22.3` and `nvm use 24.22.3`. This release bundles npm 11.19.1; install dependencies with `npm ci`.

Set `NEXT_PUBLIC_LINEWISE_APP_URL` in `.env.local` to the base URL of `linewise-api` without a trailing slash. Set the same variable in your deployment environment before building the app.

## Linewise es una aplicación web para escanear tickets/facturas de supermercados de la cadena Cencosud (Jumbo, Disco, Easy).

### Permite al usuario escanear los códigos QR o códigos de barra utilizando la cámara del celular para identificar productos y precios. Esta información se almacena para luego generar estadísticas y datos analíticos.

## Funcionalidades
### Las principales funcionalidades actuales y planeadas son:

- Escaneo de tickets utilizando la cámara
- Almacenamiento de datos escaneados
- Interfaz para explorar y administrar datos capturados
- Generación de reportes y estadísticas de gastos
- Comparación de precios entre productos y sucursales

## Tecnologías
### Linewise está construido con:

- Next.js
- React
- TypeScript
- Tailwind CSS

### Y utiliza:

- html5-qrcode para escaneo con la cámara

Contribuciones
Si deseas contribuir al proyecto puedes abrir issues o PRs. También puedes contactarme por mail a simosa37@gmail.com

¡Gracias por leer!
