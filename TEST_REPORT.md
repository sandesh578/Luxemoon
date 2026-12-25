# Luxe Moon Nepal — Verification & Test Report

**Date**: 2026-12-25  
**Branch**: `luxemoonNepal`  
**Target Build**: Next.js `15.5.29` Standalone (`.next/standalone` = `162M` locally w/ `.gitignore`d demo videos; `158M` production footprint)  
**Target Server**: `http://127.0.0.1:3000` backed by local PostgreSQL (`localhost:5432`)

---

## 1. Static Checks, Build & Unit Suites

| Check | Command | Scope | Result |
|---|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | Entire workspace | PASS (`0` errors) |
| ESLint | `npm run lint` (`next lint`) | Entire workspace | PASS (`0` warnings/errors) |
| Unit Tests | `npm run test:unit` | `review-validation.test.ts`, `nepal-commerce.test.ts`, `security.test.ts`, `shoppable-video.test.ts` (incl. `filterActiveHeroSlides` scheduling, `focalPoint`, `textBackdrop`, & `normalizeHomepageSections`) | PASS (`4/4` files passed) |
| Production Build | `npm run build` | `next build && node scripts/prepare-standalone.js` | PASS (`49/49` static pages, `.next/standalone` = `162M` local w/ demo media; `158M` prod < `230,686,720` byte Amplify cap) |

---

## 2. Integration, Regression & Scale Suites (`http://127.0.0.1:3000`)

| Suite | Command | Verified Coverage | Result |
|---|---|---|---|
| API & Security Smoke | `npm run test:smoke` | Public endpoints, security checks, health route | PASS |
| Auth Flow Smoke | `npm run test:auth-flow` | Signup, login, logout, customer session isolation | PASS |
| Core Browser E2E | `npm run test:e2e` | Storefront NPR/language toggle, WhatsApp quick order, Outside-Valley checkout + QR pay, RBAC guard, Admin Command Center, order operations & audit log | PASS |
| Production & 2K+ Scale E2E | `npm run test:prod` | Security headers (`nosniff`, `DENY`, `referrer-policy`), CDN `s-maxage`, sitemap/robots, `401` auth guards, honeypot, idempotency, province/district mismatch, stock boundaries, coupons, reviews, messages, blacklist, plus 2,000 orders + 400 users/reviews/messages scale benchmark (`GET /`: `18ms`, `GET /shop`: `7ms`, `GET /admin`: `15ms`, CSV export: `35ms`) | PASS |
| Full-Bleed Hero, Video Showcase & 8-Viewport E2E | `npm run test:video` | `401`/`403` guards on `/api/upload` & `/api/upload/delete`; disguised `malicious.mp4` UI rejection; `/admin/videos` Draft vs Published visibility, status filters, live card preview modal, Publish/Feature/Reorder/Delete ConfirmModal, editable heading, reference-guarded deletion skip, required `QuickAddButton` variant modal, broken video fallback, `prefers-reduced-motion`, full-bleed Hero coverage below `<header>`, `BUY NOW` CTA product link, removal of `77 Districts COD`/`EXPLORE SHAMPOO`, & `0` overflow / `0` broken images across 8 viewports | PASS |

---

## 3. 8-Viewport Layout & Performance Matrix (`npm run test:video`)

Measured in headless Chromium against `http://127.0.0.1:3000`:

| Viewport | Route | Horizontal Overflow | TTFB (ms) | FCP (ms) | DOM Complete (ms) | Broken Images | Uncaught Page Errors |
|---|---|---:|---:|---:|---:|---:|---:|
| `1440x900` | `/` | `false` (`1440 <= 1440`) | `17` | `80` | `67` | `0` | `0` |
| `1440x900` | `/shop` | `false` | `2` | `44` | `24` | `0` | `0` |
| `1440x900` | `/products/anti-hair-fall-shampoo` | `false` | `7` | `60` | `43` | `0` | `0` |
| `1366x768` | `/` | `false` | `3` | `48` | `49` | `0` | `0` |
| `1366x768` | `/shop` | `false` | `4` | `40` | `32` | `0` | `0` |
| `1366x768` | `/products/anti-hair-fall-shampoo` | `false` | `5` | `60` | `47` | `0` | `0` |
| `1280x800` | `/` | `false` | `5` | `72` | `57` | `0` | `0` |
| `1280x800` | `/shop` | `false` | `4` | `44` | `33` | `0` | `0` |
| `1280x800` | `/products/anti-hair-fall-shampoo` | `false` | `5` | `56` | `36` | `0` | `0` |
| `1024x768` | `/` | `false` | `4` | `64` | `124` | `0` | `0` |
| `1024x768` | `/shop` | `false` | `3` | `28` | `29` | `0` | `0` |
| `1024x768` | `/products/anti-hair-fall-shampoo` | `false` | `5` | `56` | `102` | `0` | `0` |
| `768x1024` | `/` | `false` | `5` | `52` | `103` | `0` | `0` |
| `768x1024` | `/shop` | `false` | `2` | `28` | `19` | `0` | `0` |
| `768x1024` | `/products/anti-hair-fall-shampoo` | `false` | `5` | `52` | `104` | `0` | `0` |
| `430x932` | `/` | `false` | `5` | `48` | `74` | `0` | `0` |
| `430x932` | `/shop` | `false` | `6` | `44` | `31` | `0` | `0` |
| `430x932` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `48` | `33` | `0` | `0` |
| `390x844` | `/` | `false` | `5` | `60` | `48` | `0` | `0` |
| `390x844` | `/shop` | `false` | `2` | `32` | `20` | `0` | `0` |
| `390x844` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `48` | `40` | `0` | `0` |
| `360x800` | `/` | `false` | `4` | `44` | `54` | `0` | `0` |
| `360x800` | `/shop` | `false` | `4` | `40` | `31` | `0` | `0` |
| `360x800` | `/products/anti-hair-fall-shampoo` | `false` | `6` | `48` | `40` | `0` | `0` |

`/admin/videos` was additionally verified for `0` horizontal overflow at `1440x900`, `1280x800`, `768x1024`, and `390x844`. Latest 8-viewport & interactive verification (`task-4636` + `task-4568`, `desktop-1440` through `mobile-360` across `/`, `/shop`, `/products/anti-hair-fall-shampoo`) confirmed `0` overflow and `0` broken images across all 24 checks (`GET /` 1440 TTFB `17ms`, FCP `80ms`, DOM Complete `89ms`; `GET /shop` 1440 TTFB `3ms`, FCP `44ms`), 5 local `720x1280` `.mp4` Community Showcase reels (`readyState: 4`), Wishlist `0 -> 1` persistence, Shop multi-word search + History Back/Forward, and clean visual captures in `VISUAL_REGRESSION_REPORT.md`.
