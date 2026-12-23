# Security Audit & Remediation (`docs/SECURITY_AUDIT.md`)

Comprehensive security review across authentication, RBAC, XSS/CSRF/SQLi, race conditions, rate limiting, headers, CSV safety, and dependency vulnerabilities.

---

## 1. Security Findings & Remediations

### Critical (P0) Issues Fixed

| ID | Finding | Affected Files | Remediation & Verification |
|---|---|---|---|
| **SEC-01** | Unauthenticated `context=reviews` media upload signatures could be requested without logging in, and `svg` was permitted | `app/api/upload/route.ts`, `app/api/upload/delete/route.ts` | Gated `context === 'reviews'` behind `getUserSession()` (`401` when unauthenticated), banned `svg` uploads (`jpg,jpeg,png,webp` only), added per-user hourly rate limit (`10` images, `3` videos), and restricted `delete` to `luxemoon/` prefix |
| **SEC-02** | Admin rich-text sanitizer allowed potentially unsafe HTML or `javascript:` URI attributes | `lib/sanitize-admin-html.ts`, `lib/review-validation.ts` | Switched to `isomorphic-dompurify` strict tag/attribute allowlist with `href="#"` fallback on invalid protocols; added `isSafeHttpUrl` check in `review-validation.ts` (`test:unit` passed) |
| **SEC-03** | Concurrent purchases or manual orders could race `Product.stock` negative or exceed `Coupon.usageLimit` | `app/api/orders/route.ts`, `app/admin/actions.ts`, `app/api/user/orders/[id]/cancel/route.ts` | Implemented sorted `productId` locking inside `prisma.$transaction` using atomic SQL `UPDATE "Product" SET stock = stock - $qty WHERE id = $1 AND stock >= $qty RETURNING stock`; added atomic conditional `usageCount < usageLimit` update on coupons |
| **SEC-04** | Status notification emails hardcoded admin inbox as recipient instead of `order.email`, exposed unescaped HTML, and passed SparrowSMS token in query string | `lib/notifications.ts` | Routed customer notifications to `order.email`, escaped all interpolated customer/order strings (`escapeHtml`), switched SparrowSMS token to `POST` form body, and logged delivery state to `NotificationLog` |
| **SEC-05** | Password reset or password change did not invalidate pre-existing customer JWT cookies, nor did user suspension check `isActive` per request | `lib/auth.ts`, `prisma/schema.prisma`, `app/api/auth/{reset-password,change-password,login}/route.ts` | Added `User.passwordUpdatedAt` and JWT `issuedAtMs` validation inside `getUserSession()`; checks `user.isActive` on every authenticated call |
| **SEC-06** | Unbounded CSV exports loaded full tables into memory and left leading `= + - @ \t \r` unescaped (CSV Formula Injection CWE-1236) | `lib/csv.ts`, `app/api/admin/{orders,inventory,users,audit}/export/route.ts` | Built `escapeCsvCell` prefixing formula triggers with `'`; converted all 4 admin exports to 500-row cursor-based streaming (`ReadableStream`), verified via `test:prod` with `=SUM(1+1)` |

### High & Medium (P1/P2) Hardening

| Area | Control Implemented | Verification |
|---|---|---|
| **Cross-Role RBAC Isolation** | Customer JWT (`user-session`) replayed in admin cookie (`session`) strictly rejected (`401` on APIs, `307` redirect on `/admin`) | Verified in `tests/e2e-browser.mjs` & `tests/auth-flow.smoke.js` |
| **Admin Cookie Sign-Out** | Added `clearAdminSession()` + `POST /api/admin/logout` wired to sidebar sign-out button | `app/admin/layout.tsx`, `app/api/admin/logout/route.ts` |
| **DB-Backed Rate Limiting** | Added `checkAndRecordRateLimit()` backed by PostgreSQL `LoginAttempt` on `POST /api/orders`, `/api/coupons/validate`, `/api/auth/login`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/admin/login`, `/api/upload` | Verified `429` enforcement after 5 rapid IP orders in `tests/prod-grade-e2e.mjs` |
| **Customer Order Ownership** | `GET /api/user/orders` and `POST /api/user/orders/[id]/cancel` filter strictly by `session.userId`; `/api/orders/track` requires matching `orderId` AND exact normalized phone digits | Verified `404` on wrong phone in `tests/prod-grade-e2e.mjs` |
| **HTTP Security Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-XSS-Protection: 1; mode=block`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `poweredByHeader: false` | Verified live headers in `tests/prod-grade-e2e.mjs` |
| **Audit Logging** | `recordAdminAuditLog` captures `adminEmail`, `action`, `entityType`, `entityId`, `details` across orders, tracking, payments, stock adjustments, products, categories, coupons, reviews, messages, users, blacklist, and settings | Verified `PAYMENT_MARKED_RECEIVED`, `ORDER_STATUS_UPDATED` in `tests/e2e-browser.mjs` |

---

## 2. Dependency Vulnerability Audit (`npm audit --omit=dev`)

- **Next.js Upgrade**: Upgraded `next` and `eslint-config-next` cleanly to **`15.5.29`** (resolving prior framework critical advisories).
- **Current Production Audit Scan** (`npm audit --omit=dev --json` run after upgrade):
  - **Total**: **32** (`1 critical`, `24 high`, `7 moderate`, `0 low`, `0 info`)
  - Remaining critical item (`cross-spawn`) and high/moderate transitive chains originate inside build/editor/ORM transitive trees (`@tiptap/core`, `@prisma/config` -> `effect`, `next-cloudinary` -> `@cloudinary-util/url-loader`, `dompurify`, `undici`, `sharp`, `zod`) where major breaking upgrades are required by `npm audit fix --force`. Server-side runtime usage sanitizes HTML/SVG/CSV explicitly and never invokes shell child processes from user input.
- **No Hardcoded Secrets**: `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DATABASE_URL`, `CLOUDINARY_API_KEY/SECRET`, `RESEND_API_KEY`, and `SPARROW_SMS_TOKEN` are loaded strictly from runtime environment variables; `.env` is excluded in `.gitignore`.
