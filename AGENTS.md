# Project Architecture Rules — Danah Travel

## 1. Build & Directory Structure
- **Static Site Generator:** Eleventy (`@11ty/eleventy`) compiles `./src` into `./docs`.
- **Clean Builds:** Never read from or write to `./src/_site`. Ignore any nested `_site` folders so `./docs` stays clean.
- **URL Routing:** Eleventy outputs directory-based routes (e.g., `src/payment_test.html` compiles to `/payment_test/`). Always use trailing-slash directory URLs (`/payment_test/`) rather than `.html` links.
- **Environment:** Host OS is Windows 10 (CMD/PowerShell). Never execute Unix-only shell commands (`rm -rf`, `touch`) or bare `npx` (blocked by PowerShell ExecutionPolicy). Always use `npx.cmd` (e.g., `npx.cmd @11ty/eleventy`) and Windows CMD equivalents.

## 2. Frontend Design System & Localization
- **Layouts & Frontmatter:** Pages use `layout: base.njk` with frontmatter keys (`title`, `description`, `pageScript`, `includeHomepageScript`). Preserve these keys when editing pages.
- **Visual Consistency:** Maintain the existing glassmorphism UI (`glass-card`), Bootstrap grid utilities, FontAwesome icons, AOS scroll classes (`reveal`, `reveal-left`, `reveal-right`), and CSS custom properties (`--bg-1`, `--bg-2`, `--text-h`, `--text-p`, `--blue`, `--amber`, `--border`, `--ff-head`).
- **Bilingual Support:** Preserve all `data-i18n` attributes on HTML elements. Whenever adding new user-facing text, include a matching `data-i18n` key alongside the English fallback text.

## 3. Backend, Firebase & Single Payment Gateway (SNB ePay)
- **Backend API:** Node.js 22 Express router in `./functions` deployed to 2nd Gen Cloud Run (`https://api-xoc3s3equa-uc.a.run.app`).
- **Firebase Client SDK:** Use modular Firebase v12.14.0 CDN imports (`https://www.gstatic.com/firebasejs/12.14.0/...`) matching the existing auth and Firestore setup.
- **Single Active Payment Gateway:** Exactly one gateway is active on `https://danahtravel.com/` at any time, resolved by `ACTIVE_PAYMENT_GATEWAY` (`snb_mpgs` direct SNB MPGS Hosted Checkout or `moyasar_psp` SNB via Moyasar PSP; defaults to `moyasar_psp` until `SNB_MERCHANT_ID` and `SNB_API_PASSWORD` are configured). N-Genius routes are permanently disabled. `GET /api/payments/config` exposes the safe active-gateway config; all settled payments route into the single idempotent `fulfillPaidOrder()` Firestore transaction with uppercase `CAPTURED` status normalization.
- **Zero-Trust Pricing:** All payment totals must be validated server-side against Firestore (`products` or `inventory`); never trust client-submitted amounts.

## 4. Security & Secrets Firewall
- **Strict Secrets Isolation:** Never read, print, log, or commit `.env`, `.env.*`, `functions/.env`, `functions/.env.danahtravel836`, `secret.txt`, `secrets.txt`, `key.txt`, `outlet.txt`, `deepseek_key.txt`, `serviceAccountKey.json` (in root or `scripts/`), `scripts/audit.log`, `Test_Moyasar.js`, `functions/test-ngenius.js`, or live API keys (`sk_live_*`, `sk-*`).
- **Zero Secret Manager Dependency:** `functions/` reads exclusively from `process.env` (loaded locally via `.env` / `.env.danahtravel836` or cloud host env vars). Never import `firebase-functions/params` or `defineSecret()` in `functions/`.
- **Input & Redirect Sanitization:** Validate `?id=` and `?ref=` URL parameters against `^[A-Za-z0-9_.\-]{1,128}$` before querying Firestore document paths. Validate `?redirect=` in `auth-page.js` to accept internal relative paths only (`startsWith('/') && !startsWith('//')`).

## 5. Localization (i18n) & RTL Architecture
- **Locale Dictionaries:** UI translations live inside `@src/assets/js/core.js` (not `@src/assets/json/`, which holds Firestore schemas and seeds). Search `@src/assets/js/core.js` for `"checkout.tag"` and read only the surrounding translation block—never the full file.
- **Runtime Translation Bridge (`window.danahT()`):** All public JS controllers in `src/assets/js/` must translate dynamic UI strings via `window.danahT(key, fallback)` backed by `src/assets/js/core.js`. Every i18n change must pass `node scripts/i18n-audit.mjs` with `missingEn: []`, `missingAr: []`, `enOnly: 0`, `arOnly: 0`, and `0` duplicate keys.
- **RTL & Typography:** Switching to Arabic must enforce `dir="rtl"` and `lang="ar"` on `<html>`, mirror directional Bootstrap utilities (`ms-*`/`me-*`, `ps-*`/`pe-*`), and preserve Janna LT (Arabic) and Purista (English) font pairings.
- **Stub Pages:** Populate the 6 placeholder pages (`about.html`, `blog.html`, `destination.html`, `faq.html`, `projects.html`, `refund-policy.html`) with `layout: base.njk` and full `data-i18n` coverage during Frontend Batch 4.

## 6. Local Firestore CLI (`./scripts`)
- **Reference First:** Before running database operations, read `@scripts/db_crud_manager_cheatsheet.txt` and `@scripts/db-manager.js` to use the exact CLI flags and payload schemas in `@scripts/payloads/`.
- **Safe Mutations:** Always back up (`export`) or preview (`read.js`) before running `db-manager.js` or `migrate.js` writes against Firestore.

## 7. Token & Context Efficiency
- **Targeted Reads Only:** Never run broad `SearchText` across all of `src/` or read files larger than 30 KB (`core.js`, `index.html`, `packages_pricing.html`) in full. Read specific line ranges or only the exact files named in the prompt.

## 8. Admin Compartment Architecture (`src/admin/`)
- **Root-Relative Asset Paths:** Always reference `/assets/css/...`, `/assets/js/...`, and `/admin/js/...` with leading slashes so Eleventy's directory routing (`/admin/<page>/`) never breaks relative CSS or JS links.
- **Passthrough Copy:** Ensure `.eleventy.js` copies `src/admin/js` into `docs/admin/js` on every build.
- **Admin Security & Core:** Every admin page must load `/admin/js/guard.js` and `/admin/js/core.js` cleanly. Never read all 34 KB of `src/admin/js/core.js` in one prompt; inspect targeted line ranges only.
- **SPA Module Lifecycle (`window.danahOnPageReady`):** Every admin ES module in `src/admin/js/` MUST initialize via `window.danahOnPageReady(fn)` (with fallback to `DOMContentLoaded` if standalone) so pages hydrate immediately during SPA sidebar navigation without requiring a hard browser refresh.
- **Structural Tag & Wrapper Integrity:** Every admin page using `layout: admin/base.njk` must sit directly inside the layout canvas (`main=1`, `canvas=1` in built HTML—never nest `.admin-main` or `.admin-canvas`). Always verify balanced `<aside>`, `<script>`, and `<div>` counts in `base.njk` and generated HTML.
- **Bilingual Parity (Including Runtime Strings):** Every `data-i18n` attribute AND every runtime-injected translation key (`admin.*.empty`, status badges, modal titles) must exist in both `en` and `ar` dictionaries inside `src/admin/js/core.js`.

## 9. Payment Gateways, Catalog, Auth & Firestore Rules
- **Single-Gateway Checkout & Fulfillment:** Support only the active gateway selected by `ACTIVE_PAYMENT_GATEWAY` — SNB ePay MPGS (`/snb-session`, `/snb-verify`, `/snb-refund`, `/snb-webhook`, `INITIATE_CHECKOUT` on API v73+, 3DS2, SAR only, hosted checkout) or Moyasar PSP (`/moyasar-charge`, `/moyasar-webhook`). N-Genius is permanently blocked. Normalize settled statuses to uppercase `CAPTURED` inside `fulfillPaidOrder()`. Read all gateway keys from `process.env` only—never `defineSecret()`.
- **Admin-to-Storefront Catalog Contract:** Products and flight inventory saved from `packages_admin` / `product_room_admin` into Firestore `products` and `inventory` must use consistent bilingual fields (`title`, `titleAr`, `category`, `status: 'active'`, `featured`, `destination`, `duration`) and nested `pricing` (`baseFare_SAR`, `tax_SAR`, `total_SAR`) so `index.html`, `product_room.html`, `hotels.html`, and both payment gateways resolve them seamlessly.
- **Unified Traveler Role & Dashboard:** New traveler signups in `auth-page.js` and `firebase-init.js` must write `role: 'customer'` and never overwrite `admin`, `hr`, or `employee` roles. `dashboard.html` serves as the authenticated Traveler Command Center reading `Itineraries`, `payments` (displaying SNB ePay / Moyasar badge only — never competing gateways), `users/{uid}.danahpoints`, and `visa_submissions`.
- **Active Firestore Collections (`firestore.rules`):** Keep rules aligned with `visa_submissions` (owner create gated on `status == 'pending'`), `users/{uid}/companions`, `Itineraries`, `rewards_transactions` (owner create gated on `status == 'REQUESTED'`), public-read `umrah_groups` and `cms_content`, and admin-only `pricing_rules`, `refund_requests`, `b2b_agents`, `custom_quotes`, and `audit_logs`.

## 10. Build Pipeline & CLI Execution
- **Eleventy Build & Post-Build Pruning (`.eleventy.js`):** Build with `npx.cmd @11ty/eleventy`. `.eleventy.js` ignores `src/admin/.zed/**`, `src/_site/**`, `src/**/_site/**`, and vendor test/demo/readme files, and runs an `eleventy.after` hook pruning non-web `.eps`/`.zip` archives and vendor test folders from `./docs/` without touching `src/media/`.
- **CLI Shell Execution:** Use single-line commands or short temporary `.mjs` / `.cjs` scripts (deleted immediately after running) when verifying files in Windows PowerShell/CMD so multiline shell safety filters are never triggered.

## SNB ePay & SAMA Payment Compliance Rules (Mandatory)

### Merchant & Classification
- **Merchant legal entity:** `مؤسسة دانه عبدالله الدرع للتجارة` — Danah Abdullah Al-Dera Trading Est.
- **Commercial Register (CR):** `7053951054`
- **Merchant domain:** `https://danahtravel.com/`
- **Merchant location:** Al-Jouf – Dumat Al-Jandal, Saudi Arabia
- **MCC:** `4722` (Travel Agencies & Tour Operators)
- **Customer support:** `info@danahtravel.sa` · `+966 56 153 0997` — payment/refund inquiries acknowledged within **7 business days** (Clause 6-1).

### Single-Gateway Exclusivity (Clause 8-12)
- Never activate more than one payment gateway simultaneously on `danahtravel.com`.
- **N-Genius is permanently disabled** (`/ngenius-charge` and `/ngenius-webhook` return 410 `NGENIUS_DISABLED`).
- Toggle only between **`snb_mpgs`** (Direct SNB MPGS Hosted Checkout) and **`moyasar_psp`** (SNB via Moyasar PSP) using the `ACTIVE_PAYMENT_GATEWAY` environment variable. Resolve automatically to `snb_mpgs` when `SNB_MERCHANT_ID` and `SNB_API_PASSWORD` are present, otherwise `moyasar_psp`.
- The checkout page must render only the single active gateway returned by `GET /api/payments/config`.

### PCI DSS SAQ-A (Clauses 1-7 & 6-3)
- Never collect, log, transmit, or store raw PAN/card numbers or CVV in frontend inputs, Firestore, logs, or Cloud Run servers.
- Always use SNB ePay Hosted Checkout / Hosted Session (`INITIATE_CHECKOUT`, `Checkout.showPaymentPage()` / hosted redirect). Only masked card metadata (`cardScheme`, `cardLast4`) may be stored.
- Service Worker / frontend must never intercept or cache payment pages.

### Currency, Pricing & `mada` Rules (Clauses 1-6, 8-1, 8-5, 8-21, 8-24)
- Lock all transactions to **SAR** only.
- Never enforce a minimum order amount on **mada** cards.
- Never add checkout or payment-gateway surcharges; the charged total must exactly equal the server-side Firestore total.
- Always enforce **3-D Secure 2 (3DS2)** (`authentication.channel = "PAYER_BROWSER"`, `acceptVersions: "3DS2"`) and verify server-side via `RETRIEVE_ORDER` (never trust redirect parameters alone).
- Display the `mada` logo **first from the right in Arabic (`dir="rtl"`)** and **first from the left in English (`dir="ltr"`)**, followed by Visa, Mastercard, and the SNB ePay (`البنك الأهلي السعودي`) badge.
- Show the SNB non-endorsement disclaimer (Clause 8-19): Saudi National Bank (SNB) acts solely as the electronic payment gateway provider and does not endorse or guarantee travel products or services.

### Fulfillment, Refunds & 2-Year Audit Logs (Clauses 2-5, 2-6, 5-1-2, 6-1, 6-5-6, 8-14)
- Never capture pre-authorized funds before ticket/voucher issuance or after **30 days**.
- Disclose e-ticket/voucher delivery timelines before purchase: issued instantly to within **24 hours** after payment confirmation.
- Process all refunds strictly through the gateway API (`POST /api/payments/snb-refund` → MPGS `REFUND`) back to the **original payment card**. Cash refunds and manual card refunds are prohibited (Clause 6-1).
- Retain payment + customer + authorization + e-ticket delivery records in Firestore for a minimum of **2 years** (immutable audit trail; `firestore.rules` forbids client create/update/delete on `payments/{orderRef}`).
- Answer chargeback or copy requests within **3 business days**.
- Checkout must require a mandatory pre-payment acknowledgment checkbox linking to `/payment_policy/` and `/refund-policy/`.