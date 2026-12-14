# LineWise Brand & UI Guidelines

**Positioning:** Precision Ledger Meets Programmable Router — calm financial authority for SMBs & bookkeepers, sharp developer ergonomics for ops leads.

## 1. Logo Usage
- **Primary Mark:** Parallel double-line **LW** monogram with equal cap-height and flat baseline (`L` and `W` identical height). The right-hand V-stroke of the **W** transitions continuously (no break or gap) to Emerald (`#10B981`) to reveal an integrated verification checkmark.
- **Clear Space:** Maintain at least `25%` of the mark's height on all sides.
- **Light Mode:** Cobalt `#1D4ED8` + Emerald `#10B981` + Slate `#0F172A` wordmark.
- **Dark Mode:** Cobalt `#2563EB` + Emerald `#10B981` + White `#FFFFFF` wordmark on Zinc `#09090B`.
- **Email & WhatsApp:** Use the provided PNGs (`email-header-light-560x128@2x.png`, `whatsapp-avatar-640x640.png`).

## 2. WCAG 2.1 AA Semantic Color System
Surfaces stay strictly achromatic (`#F8FAFC`/`#FFFFFF` in Light, `#09090B`/`#111114` in Dark). Color is reserved for verification state:
- **Math Verified (Emerald):** Light `#ECFDF5` / `#047857` | Dark `#064E3B` / `#6EE7B7`
- **Math Mismatch / Error (Rose):** Light `#FFF1F2` / `#BE123C` | Dark `#4C0519` / `#FDA4AF`
- **AI-Imputed Provenance (Violet):** Light `#F5F3FF` / `#6D28D9` | Dark `#2E1065` / `#C4B5FD`
- **Warning / Duplicate (Amber):** Light `#FFFBEB` / `#B45309` | Dark `#451A03` / `#FCD34D`

## 3. Typography & Bilingual (EN/ES) Rules
- **UI & Tables:** `Inter` (`font-variant-numeric: tabular-nums` on all currency, quantity, tax, and timestamp cells).
- **Code, JSON, Tax IDs (`CUIT`/`RFC`/`EIN`), HMAC:** `JetBrains Mono`.
- **Neutral Spanish (`es`):** Direct *tú* register (no *vosotros* or regional *voseo*). Keep developer terms (`Webhook`, `JSON`, `API Key`, `Endpoint`, `Payload`) in English. Always prefix 3-letter ISO currency codes (`ARS $ 12.450,00`, `MXN $1,234.56`, `USD $184.90`).
