# Luxe Moon Nepal — Verification & Test Report

**Date**: 2026-12-25  
**Branch**: `luxemoonNepal`  
**Target Build**: Next.js `15.5.29` Standalone (`.next/standalone` = `159M` / `148,808,697` bytes)  
**Target Server**: `http://127.0.0.1:3099` backed by local PostgreSQL (`localhost:5432`)

---

## 1. Static Checks, Build & Unit Suites

| Check | Command | Scope | Result |
|---|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | Entire workspace | PASS (`0` errors) |
| ESLint | `npm run lint` (`next lint`) | Entire workspace | PASS (`0` warnings/errors) |
| Unit Tests | `npm run test:unit` | `review-validation.test.ts`, `nepal-commerce.test.ts`, `security.test.ts`, `shoppable-video.test.ts` (config caps, Cloudinary public ID extraction, poster URL derivation, magic-byte binary verification) | PASS (`4/4` files passed) |
| Production Build | `npm run build` | `next build && node scripts/prepare-standalone.js` | PASS (`49/49` static pages, `.next/standalone` = `159M` / `148,808,697` bytes < `230,686,720` byte Amplify cap) |

---

## 2. Integration, Regression & Scale Suites (`http://127.0.0.1:3099`)

| Suite | Command | Verified Coverage | Result |
|---|---|---|---|
| API & Security Smoke | `npm run test:smoke` | Public endpoints, security checks, health route | PASS |
| Auth Flow Smoke | `npm run test:auth-flow` | Signup, login, logout, customer session isolation | PASS |
| Core Browser E2E | `npm run test:e2e` | Storefront NPR/language toggle, WhatsApp quick order, Outside-Valley checkout + QR pay, RBAC guard, Admin Command Center, order operations & audit log | PASS |
| Production & 2K+ Scale E2E | `npm run test:prod` | Security headers (`nosniff`, `DENY`, `referrer-policy`), CDN `s-maxage`, sitemap/robots, `401` auth guards, honeypot, idempotency, province/district mismatch, stock boundaries, coupons, reviews, messages, blacklist, plus 2,000 orders + 400 users/reviews/messages scale benchmark (`GET /`: `17ms`, `GET /shop`: `6ms`, `GET /admin`: `13ms`, CSV export: `36ms`) | PASS |
| Shoppable Video & 5-Viewport E2E | `npm run test:video` | `401`/`403` guards on `/api/upload` (`videos`/`posters`) & `/api/upload/delete`; disguised `malicious.mp4` upload UI rejection; `/admin/videos` Draft vs Published visibility, status filters, live card preview dialog, Publish/Feature/Reorder/Delete ConfirmModal, editable heading, reference-guarded deletion check (`skipped: true`), required `QuickAddButton` variant selection dialog (out-of-stock disabled), broken video fallback, `prefers-reduced-motion`, and 0 overflow / 0 broken images across 5 viewports | PASS |

---

## 3. Multi-Viewport Layout & Performance Matrix (`npm run test:video`)

Measured in headless Chromium against `http://127.0.0.1:3099`:

| Viewport | Route | Horizontal Overflow | TTFB (ms) | FCP (ms) | DOM Complete (ms) | Broken Images | Uncaught Page Errors |
|---|---|---:|---:|---:|---:|---:|---:|
| `1440x900` | `/` | `false` (`1440 <= 1440`) | `20` | `52` | `59` | `0` | `0` |
| `1440x900` | `/shop` | `false` | `3` | `36` | `20` | `0` | `0` |
| `1440x900` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `60` | `39` | `0` | `0` |
| `1280x800` | `/` | `false` | `4` | `32` | `43` | `0` | `0` |
| `1280x800` | `/shop` | `false` | `6` | `40` | `33` | `0` | `0` |
| `1280x800` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `48` | `38` | `0` | `0` |
| `768x1024` | `/` | `false` | `4` | `28` | `46` | `0` | `0` |
| `768x1024` | `/shop` | `false` | `2` | `32` | `20` | `0` | `0` |
| `768x1024` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `56` | `38` | `0` | `0` |
| `390x844` | `/` | `false` | `3` | `44` | `45` | `0` | `0` |
| `390x844` | `/shop` | `false` | `2` | `32` | `18` | `0` | `0` |
| `390x844` | `/products/anti-hair-fall-shampoo` | `false` | `6` | `48` | `42` | `0` | `0` |
| `360x780` | `/` | `false` | `5` | `48` | `48` | `0` | `0` |
| `360x780` | `/shop` | `false` | `4` | `40` | `31` | `0` | `0` |
| `360x780` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `48` | `38` | `0` | `0` |

`/admin/videos` was additionally verified for `0` horizontal overflow at `1440x900`, `1280x800`, `768x1024`, and `390x844`.
