# Luxe Moon Nepal — Security Audit & Remediation Report

**Status**: Phase 1 Completed & Verified (`HEAD` after `5ae94d2`)

## 1. Verified Vulnerabilities Found & Fixed

| ID | Severity | Finding | Fix Implemented | Verification |
|---|---|---|---|---|
| SEC-01 | High | `updateOrderStatus` (`app/admin/actions.ts`) read `Order` without `FOR UPDATE` row lock or atomic conditional status update, allowing concurrent cancellation/status transitions to double-restore stock or double-decrement coupon `usageCount`. | Added `SELECT 1 FROM "Order" WHERE "id" = ... FOR UPDATE` at transaction start plus atomic `tx.order.updateMany({ where: { id, status: order.status } })`. | `typecheck`, `test:e2e`, `prod` review |
| SEC-02 | High | Per-user coupon advisory lock (`app/api/orders/route.ts`) combined `phone` + `userId` into one lock key, allowing concurrent checkout bypasses across different phone/user combinations. | Locked deterministically sorted advisory keys for both `coupon_phone` and `coupon_user` independently. | `typecheck`, `test:e2e` |
| SEC-03 | High | `POST /api/orders` rate limiter used non-locking `order.count`, permitting concurrent floods and unthrottled failed/honeypot requests. | Enforced `pg_advisory_xact_lock` rate limiting (`order_attempt_ip` + `failClosed` `order_create_ip`) in `app/api/orders/route.ts`. | `test:smoke`, `test:e2e` |
| SEC-04 | Medium | Missing `Content-Security-Policy` and `Strict-Transport-Security` headers in `next.config.ts`. | Added HSTS (`max-age=31536000; includeSubDomains`) and CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, allowlisted Cloudinary/Nominatim/fonts). | Verified live response headers |
| SEC-05 | Medium | Mutating cookie-authenticated API routes lacked explicit `Origin`/`Referer` verification; `POST /api/auth/change-password` lacked rate limiting. | Created `assertSameOrigin()` (`lib/security.ts`) applied across all mutating endpoints (`/api/orders`, `/api/reviews`, `/api/contact`, `/api/categories`, `/api/upload*`, `/api/admin/login`, `/api/auth/login`, `/api/auth/change-password`, `/api/user/*`), plus `change_password` rate limit (`8 / 15m`, `failClosed`). | Verified `tests/security.test.ts` & live 403 check |
| SEC-06 | Medium | `/api/admin/login` rate limiter had TOCTOU race and failed open; `/api/auth/login`, `/api/contact`, `/api/reviews` had fail-open or unlocked rate checks. | Moved `/api/admin/login` attempt check + write into a single `pg_advisory_xact_lock` transaction (503 fail-closed); enabled `failClosed` on login, contact, review, and password rate limits. | `test:auth-flow`, `test:e2e` |
| SEC-07 | Medium | `getSession()` did not bind JWT email claim against `process.env.ADMIN_EMAIL`. | Enforced case-insensitive email match against configured `ADMIN_EMAIL` inside `lib/auth.ts`. | `test:e2e` |
| SEC-08 | Low | `POST /api/auth/login` returned `403` on deactivated users prior to `bcrypt.compare`; `/api/contact` logged plaintext `email`/`phone`; `createAdminOrder`/`importProductsCsv` surfaced raw exceptions. | Moved `isActive` check after `bcrypt.compare`; masked PII in `/api/contact` logs (`maskEmail`/`maskPhone`); mapped unexpected admin errors cleanly. | `test:auth-flow`, `tests/security.test.ts` |
| SEC-09 | Low | Social links (`Footer.tsx`) and `heroSlides[].link` (`HeroSlider.tsx`) accepted unvalidated protocols; `coupons`, `transformations`, `users/[id]` SSR pages called `verifyAdmin()` (500) instead of `requireAdminPage()` (redirect). | Enforced `sanitizeExternalHref` (`http:`, `https:`, `/path`) on write and render; updated all 3 SSR admin pages to `requireAdminPage()`. | `tests/security.test.ts`, `typecheck` |

## 2. Existing Protections Verified Intact
- `HS256` algorithm pinning, zero fallback `JWT_SECRET`, `HttpOnly; SameSite=Lax; Path=/` cookies (`Secure` in production), constant-time SHA-256 admin credential check, `bcryptjs` cost 12, single-use reset tokens, server-only checkout pricing, deterministic `Product` `FOR UPDATE` locking, DOMPurify HTML sanitization, CSV formula neutralization, and signed `lm_order_receipt` order confirmation gating.

## 3. Residual Risks & Operational Notes
- **Server-Side JWT Revocation on Explicit Logout**: Cookies are cleared on logout, while stateless admin JWTs remain cryptographically valid until expiry (`24h`) if exfiltrated (customer JWTs invalidate upon password change via `passwordUpdatedAt` or account deactivation).
- **Edge IP Header Trust**: Ensure production origin ALB/Lambda is only reachable via CloudFront or WAF so `cloudfront-viewer-address` cannot be spoofed directly.
- **Direct Cloudinary Upload Sizes**: `maxFileSize` is enforced client-side; configure a signed upload preset or Cloudinary account max asset size in Cloudinary dashboard for server-enforced upload byte ceilings.

---

## 4. Shoppable Video Showcase & Media Lifecycle Hardening (2026-12-25)

| ID | Scope | Protection Implemented | Verification |
|---|---|---|---|
| SEC-10 | `/api/upload` (`videos`, `posters`, `products`, `logos`) | Strict `verifyAdmin()` authorization (`401` unauthenticated), `assertSameOrigin()` CSRF protection (`403` cross-origin), `failClosed` rate limiting, and dedicated Cloudinary contexts (`luxemoon/videos`, `luxemoon/posters`) with `resourceType` / `folder` allowlists (`lib/upload-config.ts`). | `tests/shoppable-video.test.ts`, live `401`/`403` assertions in `tests/shoppable-video-e2e.mjs` |
| SEC-11 | Binary media validation (`lib/video-file-validation.ts`) | Magic-byte inspection (`inspectImageMagicBytes`, `inspectVideoMagicBytes` validating MP4/MOV `ftyp` & WebM `1A 45 DF A3` headers) + off-DOM metadata codec/duration check before upload; does not trust filename or MIME alone. | `tests/shoppable-video.test.ts`, disguised `malicious.mp4` upload rejection verified in Playwright UI (`tests/shoppable-video-e2e.mjs`) |
| SEC-12 | Reference-safe deletion (`lib/media-cleanup.ts`, `/api/upload/delete`) | `extractCloudinaryPublicId()` rejects path traversal/protocol bypasses; `countMediaReferences()` scans `ShoppableVideo`, `Product`, `Category`, `SiteConfig`, `Transformation`, and `HomepageContent` before permitting asset removal (`deleteCloudinaryAssetIfUnused`). | `tests/shoppable-video.test.ts`, `/api/upload/delete` referenced-asset skip check in `tests/shoppable-video-e2e.mjs` |
| SEC-13 | Public visibility, metadata XSS & variant pricing integrity | Storefront queries strictly filter `isPublished: true` videos linked to active non-deleted products (`app/page.tsx`); captions/handles/titles run through `sanitizePlainText()` & Zod validation; `QuickAddButton` enforces explicit variant choice on variable products with server pricing revalidated at checkout. | Verified draft invisibility, variant dialog lock on out-of-stock options, and cart persistence in `tests/shoppable-video-e2e.mjs` |
