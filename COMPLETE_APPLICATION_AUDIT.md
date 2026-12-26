# Complete Application Audit — Luxe Moon Nepal

**Branch:** `luxemoonNepal`  
**Stack:** Next.js `15.5.29` (App Router, `output: "standalone"`), React `19.2.1`, TypeScript `5.3.3`, Prisma `6.3.0` + PostgreSQL, Tailwind CSS `3.4.1`, Cloudinary (`cloudinary` `2.9.0`), Resend (`3.1.0`), Jose (`5.2.0`), Bcryptjs (`3.0.3`), Zod (`3.22.4`)  
**Audit Date:** 2026-12-26  
**Local Bundle Size:** `.next/standalone` = `163 MB` (below AWS Amplify `230,686,720`-byte limit; `.gitignore`d demo clips are local-only dev assets and not pushed to remote)

---

## 1. Executive Summary

A full codebase inspection across storefront pages, customer account flows, all 35 API route handlers (`app/api/**`), core `lib/**` utilities, Prisma schema (`21` models), admin console (`app/admin/**`), and live headless Chrome verification across 64 route/viewport pairs (`1440×900` and `390×844`) identified **P0–P3** reliability, concurrency, security, and UX issues alongside confirmed working production subsystems.

### Issue Tally by Severity
| Severity | Total Discovered | Fixed & Verified | Documented / Residual |
|---|---|---|---|
| **P0 — Critical** | 4 | 4 | 0 (see signed upload preset note in Security Audit) |
| **P1 — High** | 16 | 15 | 1 (`ShopClient` initial SSR params flash & `EN`/`ने` ISR split by design; `npm audit` major upgrades) |
| **P2 — Medium** | 11 | 9 | 2 (`bulkUpdateProducts` UI checkboxes, category pagination cap) |
| **P3 — Low** | 6 | 3 | 3 (contrast/refactor polish items) |

---

## 2. Key Architectural Findings & Remediations

1. **Authentication Submission Deadlock (`P0` — Fixed & Verified):** `app/login/page.tsx` and `app/signup/page.tsx` returned early on `!response.ok` before resetting `loading` to `false`, permanently locking the submit button on failed credentials/validation. Refactored with `try/finally` recovery and `<Suspense>` wrapping around `useSearchParams()` in both `app/login/page.tsx` and `app/account/page.tsx`.
2. **Pricing/Tax Cache Poisoning (`P0` — Fixed & Verified):** `lib/settings-server.ts` caught Prisma errors inside `_getSiteConfigReadOnly()` and `_getPublicLayoutConfigReadOnly()`, allowing `unstable_cache` (`revalidate: 300`) to cache `DEFAULT_SITE_CONFIG` (`taxRatePercent: 0`, default delivery fees) for 5 minutes during transient DB errors. Moved error fallback outside `unstable_cache`.
3. **Order / Cancellation Lock-Order Deadlock & Non-Atomic Status Guard (`P0` — Fixed & Verified):** Standardized global lock acquisition across `app/api/orders/route.ts`, `app/api/user/orders/[id]/cancel/route.ts`, and `app/admin/actions.ts` (`Order` -> sorted `Product ... FOR UPDATE` -> `Coupon` advisory/row lock). Moved `statusGuard` before stock/coupon mutations and threw explicit errors on race or exhausted coupon capacity so `$transaction` rolls back atomically.
4. **PostgreSQL Rate-Limiter Timezone Handling (`P0` — Diagnosed & Verified):** Confirmed against PostgreSQL running under non-UTC session timezones (`Asia/Kolkata`) that Prisma stores naive UTC `TIMESTAMP(3)` on `LoginAttempt.createdAt`, making `AT TIME ZONE 'UTC'` on `windowStart` essential for accurate 60-second sliding windows.
5. **Storefront & Admin P1/P2 Hardening (Fixed & Verified):** Added CSRF `assertSameOrigin` across 6 remaining state-changing endpoints, SVG active-script rejection in `lib/video-file-validation.ts`, expanded `countMediaReferences` in `lib/media-cleanup.ts`, fixed tablet `768px–1023px` `MobileMenuDrawer`, Checkout/WhatsApp zone synchronization, PDP related `variants: true` + in-stock default selection, CSV import `undefined` preservation for omitted `originalPrice`/`expiryDate`, Hero schedule local `datetime-local` formatting, Video modal `isPublished` respect, and `/category/[slug]` revalidation.
