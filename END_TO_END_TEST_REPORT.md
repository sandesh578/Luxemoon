# End-to-End Test Report — Luxe Moon Nepal

**Target Server:** Local Standalone Production Server (`http://127.0.0.1:3000`, `Next.js 15.5.29`) backed by PostgreSQL  
**Execution Date:** 2026-12-26 (run **after all final code edits**)

---

## Automated Verification Summary

| Suite / Command | Result | Scope & Key Observed Output |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **PASS** | `0` TypeScript errors |
| `npm run lint` (`next lint`) | **PASS** | `No ESLint warnings or errors` |
| `npm run test:unit` | **PASS** | `review-validation.test.ts`, `nepal-commerce.test.ts`, `security.test.ts`, `shoppable-video.test.ts` all passed |
| `npm run build` | **PASS** | Built in ~20s; `49/49` static pages generated; `.next/standalone` = `163M` |
| Targeted Regression Script | **PASS** | `TARGETED_REGRESSION_CHECKS_PASSED`: CSRF `403` on 6 hardened POST routes; `/login` button unlocks after `401`; `/checkout` empty bag card + `/shop` link; `768×1024` drawer opens/closes |
| `npm run test:smoke` | **PASS** | API & page integration checks against `http://127.0.0.1:3000` |
| `npm run test:auth-flow` | **PASS** | Registration, logout, invalid login `401`, login, session verification, password reset token flow |
| `npm run test:e2e` | **PASS** | Storefront NPR/NE, Shop, Express WhatsApp modal, Outside Valley QR Checkout, Customer/Admin RBAC `401`/`307`, Admin Command Center & Audit Log (`cmy42wi4t000fxenz431032s1`, `cmy42wkbr000pxenzmjqbktcd`) |
| `npm run test:prod` | **PASS** | Security/CDN headers, honeypot, idempotency, rate-limit `429`, coupons, customer checkout/contact/review, admin moderation, and `2,000+` order/customer scale benchmarks (`4–39ms`) |
| `npm run test:video` | **PASS** | Upload `401`/`403` guards, fake MP4 header rejection, Draft/Published/Featured/Reorder/Preview/Delete UI, reference-safety guard, editable heading, variant modal + broken video fallback, 24 viewport/route checks (`0` overflows, `0` broken images) |

No unit, smoke, E2E, scale, or viewport checks failed or were skipped in the post-fix verification run (`task-5161` and `task-5168`).
