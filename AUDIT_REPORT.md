# Luxe Moon Nepal — Phase 0 Baseline Codebase & Production Readiness Audit

- **Git Baseline Checkpoint**: `5ae94d2` (`luxemoonNepal` branch)
- **Live Reference**: `https://luxemoonnepal.d226t1rmntoblu.amplifyapp.com`
- **Build Footprint**: `.next/standalone` = `162M` (AWS Amplify SSR artifact ceiling: `230,686,720` bytes)
- **Baseline Test Suite**:
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS (0 warnings/errors)
  - `npm run test:unit`: PASS (`review-validation.test.ts` + `nepal-commerce.test.ts`)
  - `npm run test:smoke`: **FAIL on POSIX `sh`** due to unescaped template interpolation in `package.json` (`sh: ${res.status}: bad substitution`)
  - `npm run test:auth-flow`: PASS
  - `npm run test:e2e`: PASS
  - `npm run test:prod` (with 2,000-order scale test): PASS

---

## 1. Feature Inventory (Baseline State)

### Storefront
- **Working**: Homepage ISR (`revalidate = 300`, Suspense-streamed sections), Hero slider, Best Sellers / Featured / New Arrivals, 3-step Nanoplastia collection, Community media slider, `/shop` server pagination (`PAGE_SIZE = 24`) & filters/sorting, navbar search autocomplete, `/category/[slug]`, `/products/[slug]` (gallery, variants, Inside/Outside Valley prices, stock badge, stock alert, comparison slider, transformations, reviews, WhatsApp Quick Order, recently viewed), `localStorage` cart + free-delivery bar, wishlist + guest merge on login, server-computed checkout + atomic `FOR UPDATE` inventory/bundle/coupon transactions + idempotency + honeypot + blacklist check + signed receipt cookie, order tracking by ID/phone, customer auth (`/login`, `/signup`, `/forgot-password`, `/account` profile/addresses/orders/cancel), rich-text legal/about pages, contact form DB persistence, sitemap & robots.
- **Partial / Broken / Missing**:
  1. Checkout lacks QR screenshot file upload UI despite schema & API support for `paymentProofUrl` (`app/checkout/page.tsx:517-533`).
  2. `/track-order?orderId=...` link from `app/order-confirmation/[id]/page.tsx:75` does not prefill because `app/track-order/page.tsx` does not read URL query params.
  3. `expressDeliveryEnabled` and `festiveSaleEnabled` exist in `SiteConfig` schema/actions but have no storefront checkout/pricing wiring.
  4. `BANK_TRANSFER` exists in `PaymentMethod` enum & backend validation but has no checkout/manual-order selector.
  5. `/shop` supports `minPrice`/`maxPrice` on backend, missing UI inputs in `ShopClient.tsx`.
  6. `/contact` logs contact notification intent (`logger.info`) without dispatching email/SMS.
  7. No customer-initiated return request flow (`RETURN_REQUESTED`) on `/account` or `/track-order`.
  8. Partial Nepali (`ne`) translations across product detail, reviews, track-order, account, auth, and sliders.

### Admin Dashboard
- **Working**: Admin auth (`ADMIN_EMAIL` / `ADMIN_PASSWORD` + JWT), sidebar/drawer shell, NPT Command Center, 7/14/30D revenue chart, low-stock & best-sellers panels, server-paginated/filtered/sorted orders grouped by Nepal day, optimistic `updatedAt` check, bulk status updates, payment verification toggle, courier/tracking assignment, internal notes, 5 WhatsApp templates, printable packing slip & invoice, notification resend, CSV exports (`/api/admin/{orders,products,inventory,users,audit}/export`), products/categories/inventory/customers/coupons/reviews/messages/transformations/homepage/settings/audit pages.
- **Partial / Broken / Missing**:
  1. `StockAlert` "Mark Notified" (`app/admin/actions.ts:2406-2420`) updates `notifiedAt` without dispatching email/SMS.
  2. Product editor lacks inputs for `slug`, `dimensions`, `discountFixed`, `discountStart`, `discountEnd`, and per-variant `stock`/`sku` creation/editing.
  3. `bulkUpdateProducts` exists in `app/admin/actions.ts:1233-1276` with no multi-select toolbar UI in `app/admin/products/page.tsx`.
  4. `ManualOrderForm.tsx` lacks `variantLabel` selection and `couponCode` application.
  5. `NotificationTemplate` model exists (`prisma/schema.prisma:523-533`) with no admin management UI.
  6. Partial refund amount (`refundAmount`) is supported in `updateOrderStatus` but missing UI input in `AdminOrderTable.tsx`.
  7. Coupon modal sets `min="1"` on `discountValue` (blocking `0.01–0.99`) and converts dates in browser local time instead of `+05:45`.
  8. `SettingsClient.tsx:154` falls back to `'USD'` instead of `'NPR'` and truncates delivery/COD decimals with `parseInt`.
  9. Three SSR admin pages (`coupons/page.tsx`, `transformations/page.tsx`, `users/[id]/page.tsx`) call `verifyAdmin()` instead of `requireAdminPage()`.

---

## 2. Issue Register by Severity

### Critical / High (Phase 1 Security & Data Integrity)
- **[HIGH-01]** `app/admin/actions.ts:84-303` (`updateOrderStatus`) reads `Order` without `SELECT ... FOR UPDATE` or atomic conditional `status` guard, and `bulkUpdateOrderStatus` omits `lastUpdatedAt` — allowing concurrent cancellations/status changes to double-restore stock and double-decrement coupon usage.
- **[HIGH-02]** `app/api/orders/route.ts:468-485` hashes `coupon_user:${coupon.id}:${normalizedPhone}:${userSession?.userId || ''}` as a single advisory lock key, allowing concurrent coupon `perUserLimit` bypass if phone vs userId differs across requests.
- **[HIGH-03]** `app/api/orders/route.ts:182-192` rate-limits orders by counting committed `Order` rows outside a lock (TOCTOU race + failed/honeypot requests unthrottled).
- **[HIGH-04]** Cold Lambda SSR spikes live on AWS Amplify (`/`: `5,742ms` TTFB / `6,152ms` LCP; `/shop`: `6,908ms` TTFB; `/api/categories`: `480ms`; `/api/products`: `418ms`) amplified by uncached `/api/settings` mounts (`Providers.tsx`), uncached DB lookups, and uncached `/category/[slug]`.

### Medium (Security, Performance, Scale & Data Integrity)
- **[MED-01]** Missing `Content-Security-Policy` and `Strict-Transport-Security` headers in `next.config.ts:73-87`.
- **[MED-02]** State-changing JSON API routes rely solely on `SameSite=Lax` without explicit `Origin` checks, and `POST /api/auth/change-password` lacks rate limiting.
- **[MED-03]** Direct Cloudinary upload signatures (`app/api/upload/route.ts:65-71`) do not bind `max_file_size`; `ReviewSchema` and `paymentProofUrl` allow arbitrary external `http(s)://` URLs.
- **[MED-04]** `app/api/admin/login/route.ts:27-96` rate limiter has TOCTOU race and fails open; `lib/rate-limit.ts` defaults to fail-open.
- **[MED-05]** Admin `getSession()` does not verify `payload.email === ADMIN_EMAIL`; logout does not track token invalidation.
- **[MED-06]** `RootLayout` calls `getSiteConfig()` twice per request without `React.cache()`, races an `800ms` timeout, and serializes 6 large `@db.Text` HTML columns globally; `Providers.tsx` re-fetches `/api/settings` (`no-store`) on every mount.
- **[MED-07]** Duplicate `/api/auth/session` fetches (`ProductReviewsSection.tsx` bypasses `readCachedSession()`, checkout sequential fetch, `/admin/*` navbar session poll).
- **[MED-08]** Global client JS bundle (`202KB` baseline, `251KB` `/login`, `332KB` `/admin/products/[id]`): `Footer.tsx` pulls `isomorphic-dompurify` (`4.7MB` `jsdom` server trace + client bundle overhead); `framer-motion` remains on `/login`, `/signup`, `/forgot-password`; `zod` ships to checkout/contact clients; `SettingsClient.tsx` mounts 6 TipTap editors simultaneously.
- **[MED-09]** `app/category/[slug]/page.tsx` is `force-dynamic`; `app/products/[slug]/page.tsx` queries serially and embeds unbounded reviews; `generateStaticParams` / `sitemap.ts` lack `take` bounds; global `revalidateTag('products')` fires on every order.
- **[MED-10]** Admin scale & batch hazards: `/admin` executes 13+ queries + triggers full RSC reload via `router.refresh()`; `bulkUpdateOrderStatus` loops up to 100 serial transactions + 200+ `revalidatePath` calls; `importProductsCsv` executes up to 1,500 sequential queries in a single `5s` transaction; `Product` composite indexes omit `isDeleted` / `isBestSeller`; wildcard searches lack `pg_trgm` GIN indexes.
- **[MED-11]** Edge headers & CWV: `customHttp.yml` caches `/images/**` instead of `/products/**` (`public/products/*`), omits `private, no-store` on `/order-confirmation/**`, `AnimateIn.tsx` starts SSR HTML at `opacity: 0`, `HeroSlider` double-preloads desktop + mobile slides, and `HomeContent` skeleton ordering diverges.

### Low (Security Hygiene, UX, Accessibility & Nepal Readiness)
- **[LOW-01]** `POST /api/auth/login` reveals deactivated accounts (`403`) before `bcrypt.compare`; `POST /api/contact` logs plaintext `email` and `phone`.
- **[LOW-02]** `facebookUrl`/`instagramUrl`/`tiktokUrl`/`heroSlides[].link` lack URL protocol validation (`http(s):` or `/`).
- **[LOW-03]** `coupons/page.tsx`, `transformations/page.tsx`, and `users/[id]/page.tsx` call `verifyAdmin()` instead of `requireAdminPage()`.
- **[LOW-04]** `package.json` `test:smoke` fails on POSIX `sh` due to unescaped `$` inside double quotes.
- **[LOW-05]** Sticky header/filter bar offset collision when notice bar enabled; accessibility labels (`htmlFor`, icon `aria-label`, modal `role="dialog"`, focus visibility, touch targets); Nepal UX gaps (QR proof upload on checkout, `+977 0...` normalization, Pokhara/"Major Cities" vs Kathmandu Valley clarity, Nominatim `countrycodes=np`, `/track-order?orderId=` prefill).

---

## 3. Post-Audit Addendum (`2026-12-25` — Visual Polish & Shoppable Video Showcase)
- Resolved homepage portrait hero framing & tablet `768px` navigation spacing (`HeroSlider.tsx`, `Navbar.tsx` at commit `5c79d0f`).
- Fixed shoppable card Quick-Add gap: `storefrontProductSelect` now includes `variants` and `QuickAddButton` enforces explicit variant selection via an accessible dialog when options exist (`components/QuickAddButton.tsx`, `lib/storefront-products.ts`).
- Delivered dedicated `ShoppableVideo` persistence, `/admin/videos` management console, binary magic-byte upload checks, reference-counted Cloudinary deletion guards, editable section headings, and lazy viewport-aware `9:16` community carousel. Full verification recorded in `TEST_REPORT.md`.
