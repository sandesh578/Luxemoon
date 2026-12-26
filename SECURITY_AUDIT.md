# Security Audit — Luxe Moon Nepal

**Scope:** Authentication, RBAC, CSRF, XSS, Injection, File Upload Validation, Rate Limiting, Order/Coupon Integrity, Headers & Dependencies.

---

## 1. Security Controls Verified (`test:smoke`, `test:auth-flow`, `test:e2e`, `test:prod`, `test:video`)

- **Authentication & Role Isolation:** Customer JWT (`user-session`) is strictly rejected with `401` on `/api/admin/**` and `307` redirect on `/admin/**`. All 52 Server Actions in `app/admin/actions.ts` and `app/admin/users/[id]/page.tsx` enforce `verifyAdmin()`.
- **Security Headers & CSP (`next.config.ts`):** Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, restrictive `Content-Security-Policy` (`object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`), and `Permissions-Policy`.
- **Rate Limiting (`lib/rate-limit.ts`):** Fixed `getClientIp()` literal IP validation and preserved `(windowStart AT TIME ZONE 'UTC')` check. Enforced `failClosed: true` on `/api/auth/register`, `/api/auth/forgot-password` (plus per-email limit of `3 / 15m`), and `/api/auth/reset-password`.
- **CSRF Protection (`assertSameOrigin`):** Now enforced across `/api/admin/logout`, `/api/auth/logout`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/auth/reset-password`, and `/api/stock-alerts` (cross-origin `POST` verified returning `403`).
- **XSS / Safe URLs:** `sanitizeExternalHref(detail.paymentProofUrl)` applied in `app/admin/AdminOrderTable.tsx`. SVG uploads (`logos`) scan for `<script`, `javascript:`, `<foreignobject`, and inline `on*=` attributes in `lib/video-file-validation.ts`. Review uploads enforce magic-byte checks client-side before signing (`/api/upload`).
- **Coupon & Checkout Integrity:** Server computes all item, variant, bundle, delivery, and tax totals from PostgreSQL records. Fixed `perUserLimit = 0` check and tightened guest idempotency replay ownership matching.

---

## 2. Dependency Vulnerability Scan (`npm audit --json`)

Observed `npm audit` metadata on `2026-12-26`:
`{ info: 0, low: 0, moderate: 9, high: 32, critical: 1, total: 42 }`
- `cross-spawn` (`critical`, transitive CLI tooling on Windows batch invocation — not executed at runtime on AWS Linux Lambda).
- Transitive/build advisories include `@tiptap/core`, `dompurify`, `sharp`, `zod`, `prisma`, `postcss`, `next-cloudinary`, `undici`.
- **Recommendation:** Schedule a dedicated dependency-upgrade PR (`npm audit fix` + regression suite on staging) rather than applying major/breaking semver bumps blindly without isolated verification.
