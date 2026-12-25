# Luxe Moon Nepal — Security Audit Report

**Date**: 2026-12-25  
**Scope**: Auth/RBAC, CSRF/Origin Validation, Input Sanitization, Media Security, Checkout & Database Safety

---

## 1. Audited Controls & Current Verified Status

| Control | Implementation | Observed Verification |
|---|---|---|
| Admin Session & Auth | `HS256` JWT (`lib/auth.ts`) pinned to `ADMIN_EMAIL`, constant-time credential verification, `requireAdminPage()` across all admin SSR routes, `verifyAdmin()` on all admin API routes & Server Actions | Verified `401` on `/api/upload`, `/api/upload/delete`, `/api/admin/*` and cross-role isolation in `test:e2e`, `test:prod`, `test:video` |
| CSRF & Same-Origin | `assertSameOrigin()` (`lib/security.ts`) enforced on all mutating cookie routes (`/api/orders`, `/api/upload`, `/api/upload/delete`, `/api/reviews`, `/api/contact`, `/api/auth/*`, `/api/user/*`) | Verified `403` on cross-origin requests in `tests/shoppable-video-e2e.mjs` & `tests/security.test.ts` |
| Media Upload Hardening | Magic-byte binary checks (`lib/video-file-validation.ts`), server folder/resource-type context allowlist (`lib/upload-config.ts`), signed Cloudinary uploads, `countMediaReferences()` before deletion (`lib/media-cleanup.ts`) | Verified disguised `.mp4` UI rejection & referenced-asset skip in `tests/shoppable-video-e2e.mjs` |
| URL & XSS Safety | `sanitizeExternalHref()` on all hero/banner/footer URLs (`http:`, `https:`, relative `/`); `sanitizePlainText()` & Zod schemas on video metadata; `isomorphic-dompurify` server-side HTML sanitization on marketing descriptions & footer HTML | Covered in `tests/security.test.ts` & `tests/shoppable-video.test.ts` |
| Checkout & Inventory Integrity | `pg_advisory_xact_lock` on coupon + rate limiting; `SELECT ... FOR UPDATE` on product stock & order status transitions; server-only total/delivery computation; signed receipt cookie | Verified in `test:e2e` & `test:prod` (concurrent/boundary & idempotency tests) |
| Sample Video Isolation | New `scripts/seed-local-demo-videos.ts` will refuse execution when `NODE_ENV === 'production'` or without local dev confirmation unless explicitly passed safe dev target; `.gitignore` blocks `public/demo-videos/` from git/Amplify deployment | Will verify gitignore + production-guard assertion in unit/script check |

---

## 2. Residual Operational Notes (Unchanged)
- Keep `.env` untracked (`git status` clean) and never commit credentials or push local-only sample assets to `origin/luxemoonNepal`.
- Ensure production Cloudinary presets match server caps (`MAX_VIDEO_UPLOAD_MB=50`, `MAX_IMAGE_UPLOAD_MB=10`).
