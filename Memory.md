# Hotel Savali Pure Veg Family Restaurant — Project Memory (`Memory.md`)

## Current Phase
- **Completed**: Milestones 1–4 (Phases 1–16 end-to-end local-first implementation, automated test suite, Challenger regression fixes, and final Gate 1 verification).
  - **M1**: `@savali/shared` types, order state machine, bilingual (`mr`/`en`) error & status dictionaries, Zod schemas, Haversine geofence utility, bill math (`calculateBillTotals`), UPI URI builder (`buildUpiUri`), and 10-category / 186-item Pure Veg seed menu (`SEED_MENU_CATEGORIES`).
  - **M2**: Express API, `node:sqlite` (`DatabaseSync`) 13-table schema + PostgreSQL-ready DDL (`postgres-schema.sql`), idempotent seeder (`seed.ts`), auth & security (scrypt, HMAC QR tokens, AES-256-GCM ciphertext, mid-session revocation/disablement checks, geofence + Waiter PIN fallback + 5-failure 429 cooldown, Turnstile/OAuth fallbacks, sliding-window rate limiter, role isolation), local uploads, QR sheet SVG/DataURL, 8-sheet ExcelJS export, and SSE hub.
  - **M3**: Mobile-first Vite + React 18 frontend (`frontend/src/`):
    - Public Website (`PublicSitePage.tsx`): Marathi default + English toggle, Pure Veg highlights, 10-category searchable menu explorer, gallery, reviews (`4.6 ★ / 193 reviews`), opening hours (`10:30 AM – 11:30 PM`), free parking callouts.
    - 3D Food Experience (`HeroPlate3D.tsx`, `DishShowcase3D.tsx`, `WebGLSafeBoundary.tsx`): lazy-loaded `@react-three/fiber` / `@react-three/drei` / `three` procedural thali/dishes with optional GLB URL support, WebGL detection, `<ErrorBoundary>`, and `prefers-reduced-motion` 2D SVG fallback.
    - Google Maps (`SavaliMap.tsx`): `@vis.gl/react-google-maps` (`mapId="DEMO_MAP_ID"`, `internalUsageAttributionIds={['gmp_git_agentskills_v1']}`, `AdvancedMarker`, `Pin`, `InfoWindow`, no legacy APIs) with static Location Card + Directions fallback when `VITE_GOOGLE_MAPS_API_KEY` is blank.
    - Customer QR Ordering App (`CustomerOrderPage.tsx`, `/t/:token` & `/order`): QR info lookup, location permission rationale + geofence/waiter-PIN verification, Turnstile support, cart with quick-chips & custom notes, live SSE order tracker (`New -> Accepted -> Preparing -> Ready -> Served`), `Call Waiter` / `Request Bill`, itemized GST bill, UPI Intent / Counter QR / Cash pending workflow.
    - Kitchen Display (`KitchenPage.tsx`, `/kitchen`): 4-digit PIN login (`2026`), active orders & waiter/bill requests columns, single-tap status buttons, zero pricing/revenue/analytics exposure.
    - Manager Dashboard & QR Print Sheet (`ManagerPage.tsx`, `PrintQrPage.tsx`, `/manager`, `/manager/print-qr`): Email/Password + Google OAuth login, Analytics & 1-click `.xlsx` Excel export, Live Orders & Payments (pre-tax discount + Cash Change Calculator), Menu & Categories (`Needs Price Review` filter/badge for 8 Ice Cream items + image upload), Tables & QR Codes (add, toggle, edit PIN, rotate/revoke QR, print sheet), and Restaurant Settings.
  - **M4 & Gate 2 Hardening**: Automated unit, integration, API, security, and regression test suite (`backend/tests/`), including payment & bill integrity regressions (`challenger-regressions.test.ts`), full monorepo `typecheck`, `build`, `seed`, `test`, and compiled server `/api/health` smoke check.

## Completed Verification (Final Gate 1 on Repaired Tree)
- `npm run typecheck` (`shared`, `backend`, `frontend`): **PASS** (exit code `0`, 2m 17s)
- `npm run build` (`tsc` + `vite build`): **PASS** (exit code `0`, 4m 41s)
- `npm run seed`: **PASS** (exit code `0`, 37s — `10` categories, `186` items, `8` `needs_price_review`, `15` tables `QR-01`..`QR-15`)
- `npm test` (`tsx --test tests/**/*.test.ts`): **PASS** (exit code `0`, 51s — **5 suites, 28 tests passed, 0 failed** across `shared-and-seed.test.ts`, `qr-session-security.test.ts`, `kitchen-billing-payments.test.ts`, `manager-crud-analytics-export.test.ts`, and `challenger-regressions.test.ts`)
- Compiled server smoke check (`node backend/dist/server.js` with `PORT=4099 DATABASE_PATH=:memory:`): `GET /api/health` returned `200 OK` `{"ok":true,"db":"ok","timestamp":"2026-12-22T14:38:29.452Z"}` and terminated cleanly.

## Important Technical Decisions
- **`createApp()` factory**: `backend/src/app.ts` exports `createApp(options?)` returning `{ app, db, sse, close }` for isolated testing (`:memory:` or temp SQLite files) alongside `server.ts`.
- **Per-instance RateLimiter & SseHub**: Bound to each `createApp()` instance so concurrent/sequential test suites never share rate-limit buckets or open SSE timers.
- **Payment & Bill Confirmation Integrity**: Manager payment confirmation rejects superseded/failed payments (`409`), prevents double settlement on already-settled bills (`409`), and rejects stale payments whose amount no longer matches `bill.totalAmount` (`409`).
- **Non-blocking static/cloud fallbacks**: `GCS_BUCKET_NAME`, `R2_BUCKET_NAME`, `TURNSTILE_SECRET_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `VITE_GOOGLE_MAPS_API_KEY`, and `DATABASE_URL` all default gracefully to local SQLite/uploads/static Location Card/bypasses when unset.
- **Lazy 3D & WebGL/Reduced-Motion Fallbacks**: 3D R3F canvases are code-split via `React.lazy` and guarded by WebGL capability detection, `prefers-reduced-motion`, and `WebGLSafeBoundary`.

## Database Changes
- Initial 13-table SQLite schema (`backend/src/db/schema.ts`) + PostgreSQL-ready DDL (`backend/src/db/postgres-schema.sql`).

## Known Bugs / Notes
- None. Note: `vite build` reports standard chunk size advisory on `three-*.js` (`1,018.38 kB`, lazy-loaded only when WebGL + motion are enabled).

## Launch Readiness & Configuration Notes
- **Ready for local launch** via `npm run seed` + `npm run dev` (backend `:4000`, frontend `:5173`).
- Root `.env` and `.env.example` hold all local defaults and cloud integration placeholders (Google OAuth, Google Maps JS API, Cloudflare Turnstile, GCS/R2, Supabase/Postgres).
- Manager should review & confirm prices for the 8 `आईस्क्रिम` items flagged `needsPriceReview` (seeded at ₹60–₹80) and configure `upiId` / counter QR image in Manager Settings before live customer UPI payments.
