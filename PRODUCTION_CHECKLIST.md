# Luxe Moon Nepal — Production Readiness Checklist

**Branch**: `luxemoonNepal`  
**Audit Date**: 2026-12-23  
**Legend**: `PASS` = verified in test/execution | `NEEDS ATTENTION` = operational/env configuration required | `FAIL` = blocking defect

---

## 1. Security & Access Control

| Check | Status | Verification Evidence / Notes |
|---|---|---|
| Admin JWT verification & `ADMIN_EMAIL` claim binding | PASS | `lib/auth.ts`, `tests/e2e-browser.mjs`, `tests/prod-grade-e2e.mjs` |
| SSR admin page protection (`requireAdminPage`) on all admin routes | PASS | Updated `coupons`, `transformations`, `users/[id]` + `npm run typecheck` |
| CSRF `Origin`/`Referer` verification on mutating routes (`assertSameOrigin`) | PASS | `lib/security.ts`, `tests/security.test.ts`, live 403 check in `prod-grade-e2e.mjs` |
| Brute-force & atomic `pg_advisory_xact_lock` rate limiting (`failClosed`) | PASS | `lib/rate-limit.ts`, `api/admin/login`, `api/orders`, `api/auth/*`, `api/contact`, `api/reviews` |
| Security headers (`HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`) | PASS | Verified on live standalone responses in `tests/prod-grade-e2e.mjs` |
| Social & hero URL scheme validation (`sanitizeExternalHref`) | PASS | `tests/security.test.ts`, `Footer.tsx`, `HeroSlider.tsx`, `actions.ts` |
| Order confirmation access gating (`lm_order_receipt` HMAC cookie) & private headers | PASS | `customHttp.yml`, `next.config.ts`, `app/order-confirmation/[id]/page.tsx` |
| Edge IP header trust (`cloudfront-viewer-address`) | NEEDS ATTENTION | Ensure AWS Amplify/CloudFront WAF blocks direct origin IP bypass in production |

## 2. E-Commerce & Data Integrity

| Check | Status | Verification Evidence / Notes |
|---|---|---|
| Server-calculated pricing, Nepal valley fees & promo codes | PASS | `app/api/orders/route.ts`, `tests/prod-grade-e2e.mjs` |
| Atomic inventory deduction & `FOR UPDATE` concurrency protection | PASS | `Order` + `Product` `FOR UPDATE` locks, negative stock boundary check in `prod-grade-e2e.mjs` |
| Concurrent coupon `perUserLimit` lock (`coupon_phone` + `coupon_user`) | PASS | Sorted dual advisory locks in `app/api/orders/route.ts` |
| Order lifecycle transitions, partial refund UI, cancellation stock restoration | PASS | `app/admin/actions.ts`, `AdminOrderTable.tsx`, `tests/prod-grade-e2e.mjs` |
| Honeypot spam rejection, blacklist enforcement, checkout idempotency | PASS | Verified in `tests/prod-grade-e2e.mjs` |
| CSV formula injection neutralization & cursor-safe exports with abort cleanup | PASS | All 5 `/api/admin/*/export` routes checked (`lib/csv.ts` + `cancel()`) |

## 3. Nepal Localization & UX

| Check | Status | Verification Evidence / Notes |
|---|---|---|
| NPR formatting, `+977` / `098` phone normalization & validation | PASS | `lib/nepal-validation.ts`, `tests/nepal-commerce.test.ts` |
| 7 Provinces & 77 Districts validation + Kathmandu Valley zone clarity | PASS | `app/checkout/page.tsx`, `tests/prod-grade-e2e.mjs` |
| Dynamic WhatsApp Business number & customizable templates via Admin Settings | PASS | `lib/whatsapp.ts`, `app/admin/settings/SettingsClient.tsx` |
| Shop price filter UI, `/track-order?orderId=` prefill & Suspense safety | PASS | `app/shop/ShopClient.tsx`, `app/track-order/page.tsx` |
| Mobile accessibility & viewport fit (WCAG labels, dialogs, sticky offsets) | PASS | Updated `ConfirmModal`, `RichTextEditor`, `ProductPageClient`, `FloatingWhatsApp`, `globals.css` |

## 4. Performance, Scale & Build

| Check | Status | Verification Evidence / Notes |
|---|---|---|
| TypeScript (`tsc --noEmit`), ESLint (`next lint`), Unit tests (`test:unit`) | PASS | Zero errors/warnings after final edits |
| E2E suites (`test:smoke`, `test:auth-flow`, `test:e2e`, `test:prod`) | PASS | All suites passed against standalone server `http://127.0.0.1:3099` |
| 10,000+ record scale benchmark & 500 concurrent user load test | PASS | `scripts/load-test.mjs` — `0.00%` errors across 10..500 concurrent users |
| PostgreSQL B-tree composite & `pg_trgm` GIN trigram indexes | PASS | Applied cleanly (`prisma/schema.prisma` + `scripts/apply-trgm-indexes.js`) |
| Standalone build size under AWS Amplify 230 MB ceiling | PASS | `159M` (`148,808,697` bytes, `< 230,686,720` bytes limit) |
| Shoppable Video Showcase & Variant Selection E2E (`test:video`) | PASS | Verified `/admin/videos` CRUD, draft isolation, magic-byte file guard, reference-safe delete, `QuickAddButton` variant dialog, `prefers-reduced-motion`, & 5 viewports (`1440`, `1280`, `768`, `390`, `360`) |
| Standalone regression (`typecheck`, `lint`, `test:unit`, `smoke`, `auth-flow`, `e2e`, `prod`) | PASS | All suites re-verified PASS after final code edit (`tests/shoppable-video.test.ts` + 2,000-order scale benchmark) |

## 5. External Integrations & Manual Pre-Launch Configuration

| Item | Status | Notes / Action Required |
|---|---|---|
| Remote schema sync (`ShoppableVideo`, `heroAutoplayMs`, `sectionsConfig`, `communityTitle`) | NEEDS ATTENTION | Apply `npx prisma db push --accept-data-loss=false && node scripts/apply-trgm-indexes.js` against production `DIRECT_URL` (`db.prisma.io`) when pushing release |
| `DATABASE_URL` & `DIRECT_URL` (pooled vs direct Postgres URLs) | NEEDS ATTENTION | Set both in Amplify environment variables (pooled for runtime, direct for Prisma migrations) |
| Strong random `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` in Amplify | NEEDS ATTENTION | Set unique production secrets in AWS Amplify Console per branch (`luxemoonNepal`) |
| `NEXT_PUBLIC_SITE_URL` matching live domain | NEEDS ATTENTION | Required so `assertSameOrigin`, metadata URLs, sitemap & robots match production origin |
| Cloudinary (`CLOUDINARY_URL`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, API keys) & folder/max-size caps | NEEDS ATTENTION | Set credentials in Amplify (and optional `MAX_VIDEO_UPLOAD_MB` / `MAX_IMAGE_UPLOAD_MB`) + cap upload asset size in Cloudinary console |
| Email notifications (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`) | NEEDS ATTENTION | Requires External Provider Credentials; without them email dispatch skips safely with warning logs |
| SMS notifications (`SPARROW_SMS_TOKEN`, `SPARROW_SMS_FROM`) | NEEDS ATTENTION | Requires External Provider Credentials for automated SMS dispatch |
| Official eSewa / Khalti / Fonepay merchant API webhooks | NEEDS ATTENTION | Requires merchant credentials; current QR payment uses upload/reference + manual admin verification |
| Automated PostgreSQL backup schedule & remote Amplify deploy check | NEEDS ATTENTION | Schedule automated DB snapshots (`pg_dump` / provider PITR) and confirm Amplify build succeeds after git push |
