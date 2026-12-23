# Testing Strategy & Verification Results (`docs/TESTING.md`)

---

## 1. Automated Test Suites

| Suite | Command | Tooling | Verified Result |
|---|---|---|---|
| TypeScript Check | `npm run typecheck` | `tsc --noEmit` | **Passed** (0 errors) |
| ESLint Check | `npm run lint` | `next lint` | **Passed** (0 warnings or errors) |
| Unit Tests | `npm run test:unit` | `ts-node` (`tests/review-validation.test.ts`, `tests/nepal-commerce.test.ts`) | **Passed** (HTML/URL sanitization, review validation, NPR pricing, Nepal address/WhatsApp helpers) |
| Auth Flow Smoke | `TEST_BASE_URL=http://127.0.0.1:3099 npm run test:auth-flow` | Node `fetch` + `assert/strict` (`tests/auth-flow.smoke.js`) | **Passed** (register, duplicate 409, login, wrong password 401, profile CRUD, admin RBAC reject) |
| Browser E2E Suite | `TEST_BASE_URL=http://127.0.0.1:3099 npm run test:e2e` | `playwright-core` headless Chromium (`tests/e2e-browser.mjs`) | **Passed** (5 full user + admin browser journeys, zero console `pageerror`s, verified order IDs, audit logs) |
| Prod-Grade E2E & Scale Suite | `TEST_BASE_URL=http://127.0.0.1:3099 npm run test:prod` | Playwright + Prisma (`tests/prod-grade-e2e.mjs`) | **Passed** (security headers, unauthenticated 401s incl. `/api/upload`, honeypot, idempotency, negative stock clamping, coupons, wishlist, self-service cancel stock restore + `InventoryLog`, change-password, blacklist 403, IP rate-limit 429, `ProductSearchPicker` manual order, CWE-1236 `=SUM(1+1)` CSV neutralization, and 2,000-order scale benchmark in 11s) |
| 10K Scale & Concurrency Load | `TEST_BASE_URL=http://127.0.0.1:3099 node scripts/load-test.mjs` | Node load worker (`scripts/seed-scale-10k.ts` + `scripts/load-test.mjs`) | **Passed** (10,004 products, 10,002 users, 10,003 orders, 10,024 inventory logs, 10,003 audit logs; 0% error rate across 10, 50, 100, 250, 500 concurrent users) |

---

## 2. Detailed Scenario Coverage

### Customer E2E Coverage
- **Account Lifecycle**: Registration (`/api/auth/register`), login (`/api/auth/login`), password change validation (`/api/auth/change-password`), saved address persistence (`/api/user/addresses`), and address autofill on `/checkout`.
- **Storefront Discovery**: Homepage bilingual switcher & NPR pricing, `/shop` search & WhatsApp Quick Order modal, Cart Drawer outside-valley checkout + Fonepay/eSewa QR selection.
- **Wishlist & Order Self-Service**: `POST`/`GET`/`DELETE /api/user/wishlist`, public `/api/orders/track` (200 on matching phone, 404 on mismatch), and `POST /api/user/orders/[id]/cancel` (restores stock + writes `InventoryLog`).

### Admin E2E Coverage
- **Authentication & Isolation**: Customer JWT cookie (`user-session`) replayed in admin `session` returns `401` on `/api/admin/*` and `307` redirect on `/admin`.
- **Operations**: Login on `/admin/login`, Command Center KPIs & sales chart, debounced search, `View Details`, QR Ref verification, `Packing Slip` printing, payment toggle + immediate status transition to `CONFIRMED`, `/admin/coupons` creation, `/admin/reviews` approval, `/admin/messages` resolution, `/admin/customers` phone blacklist, `/admin/orders/new` via `ProductSearchPicker`, `/admin/inventory`, `/admin/audit`, and CSV exports.

### Negative & Edge-Case Testing
- Wrong password / unauthenticated requests rejected cleanly (`400`/`401`).
- Unauthenticated `POST /api/upload` (`context=reviews`) returns `401`.
- Duplicate `idempotencyKey` orders return existing order rather than charging/deducting twice.
- Over-discount `FIXED` coupons clamp order totals cleanly at `>= 0`.
- Per-user coupon reuse rejected (`400`); blacklisted phone ordering rejected (`403`); rapid bursts from same IP throttled (`429`).
- `CWE-1236` payload (`=SUM(1+1)`) neutralized cleanly (`'=SUM(1+1)`) inside streamed CSV export.

---

## 3. Known Test Harness Notes
- **Pre-existing `npm run test:smoke` script**: The inline `-e "..."` double-quoted script in `package.json` fails under `/bin/sh` (`bad substitution` on `${base}`). Functional smoke routes are comprehensively covered by `test:auth-flow`, `test:e2e`, and `test:prod`.
- **Browser Requirement**: `test:e2e` and `test:prod` launch headless Chromium via `playwright-core` (auto-detecting Chrome on macOS at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` or via `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`).
