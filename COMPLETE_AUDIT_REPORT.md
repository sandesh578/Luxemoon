# Luxe Moon Nepal — Complete End-to-End Codebase Audit Report

**Date**: 2026-12-25  
**Repository**: `/Users/sandeshparajuli/.gemini/antigravity/scratch/Luxemoon`  
**Branch**: `luxemoonNepal` (`HEAD`: `6f84015`)  
**Audited Environment**: Local Next.js `15.5.29` Standalone (`http://127.0.0.1:3000`) + Local PostgreSQL (`localhost:5432`), AWS Amplify (`230,686,720`-byte standalone target)

---

## 1. Architecture & Baseline Verification Summary

Luxe Moon Nepal is a Next.js App Router (`15.5.29`, React `19.2.1`, TypeScript `5.3.3`) e-commerce platform backed by Prisma `6.x` / PostgreSQL and Cloudinary media storage. Core customer journeys (storefront discovery, product pages, cart, Nepal 77-district COD/QR/WhatsApp checkout, wishlist, customer accounts, order tracking) and admin management (`/admin` KPIs, orders, products, categories, inventory, coupons, reviews, messages, blacklist, users, homepage, video showcase, settings, audit logs) are implemented and functional.

### Verified Baseline State
- **Static & Build**: `typecheck`, `lint`, `test:unit`, and `build` pass (`158M` `.next/standalone`).
- **Automated Suites**: `seed`, `test:smoke`, `test:auth-flow`, `test:e2e`, `test:prod`, and `test:video` pass against `http://127.0.0.1:3000`.
- **Database State (Local)**: `4` active seeded products, `1` category (`nanoplastia-collection`), `2` seeded active hero slides, and **`0` seeded `ShoppableVideo` rows** (causing homepage Community Showcase to fall back to static product thumbnails).

---

## 2. Consolidated Audit Matrix (Observed Remaining Gaps & Risks)

| ID | Area | Issue Summary | Root Cause | Affected Target | Severity |
|---|---|---|---|---|---|
| AUD-01 | Hero Clarity | Full-bleed hero image receives a multi-stop translucent overlay across the slide width/height (`via-[#1C120C]/45` or `via-[#FBF7F1]/45`, rising to `90%` on mobile), slightly fading clear product photography | `inset-0` gradient scrim applied unconditionally in `HeroSlider.tsx` | `components/HeroSlider.tsx`, `lib/homepage-sections.ts`, `app/admin/homepage/page.tsx` | High |
| AUD-02 | Hero Preview & Admin Controls | Admin cannot toggle per-slide `textBackdrop` (`none` vs `soft`) or preview the active slide as rendered with focal positioning on `/admin/homepage` | Missing `textBackdrop` schema option & inline preview card in Homepage Manager | `lib/homepage-sections.ts`, `app/admin/homepage/page.tsx` | Medium |
| AUD-03 | Community Local Demo Media | Local DB has `0` rows in `ShoppableVideo`, so evaluators on `/` see only fallback static product images (whose top typography is cropped) instead of playable vertical videos | No dev-only demo video generator / isolated sample seed script exists (`prisma/seed.ts` rightly avoids mock videos for prod) | `ShoppableVideo` (local dev DB only), `.gitignore`, `scripts/seed-local-demo-videos.ts` | High |
| AUD-04 | Mobile Product Card Badges | On `390px` mobile Shop/Best Sellers product cards (`audit-hero-390.png`), top-left `Offer` / `NEW` pills slightly overlap baked-in bottle box text (`NANO BOTOX`) | Badge padding sits directly over image corners in studio assets with text near the top border | `app/shop/ShopClient.tsx`, `app/page.tsx` | Low |
| AUD-05 | Wishlist & Filters (Previously Fixed in `6bf5ec8` / `6f84015`, Pending Full Re-audit & Guest/Auth Tests) | Confirm `/wishlist` `0` lining numeral, guest/logged-in sync across page refresh, and `/shop` search/filter/category/sort state across browser back/forward | Prior Playfair oldstyle numeral (`o`), raw `addToCart` variant bypass, flex-shrunk search bar, and `SortDropdown` chevron detachment were fixed in `6bf5ec8` / `6f84015` | `app/globals.css`, `app/wishlist/page.tsx`, `app/shop/ShopClient.tsx`, `app/shop/SortDropdown.tsx`, `app/api/products/route.ts` | Verified / Monitor |
| AUD-06 | Mobile Category Filter Continuity | Clicking categories in `/shop` navigates to `/category/[slug]` cleanly, while `/shop` filter toolbar uses collection pills + search + price + stock + sort | Design boundary between `/shop` (`ShopClient`) and `/category/[slug]` (`ISR` page) | `app/shop/ShopClient.tsx`, `app/category/[slug]/page.tsx` | Low |
| AUD-07 | Documentation Traceability | Additional standalone audit documents requested (`COMPLETE_AUDIT_REPORT.md`, `UI_UX_ISSUES.md`, `FUNCTIONALITY_GAP_REPORT.md`, `PERFORMANCE_AUDIT.md`, `SECURITY_AUDIT.md`, `IMPLEMENTATION_PLAN.md`, `VISUAL_REGRESSION_REPORT.md`) | Prior cycle maintained `AUDIT_REPORT.md`, `SECURITY_REPORT.md`, `PERFORMANCE_REPORT.md`, `TEST_REPORT.md` | Root `*.md` docs | Medium |

---

## 3. Remediation Scope & Guardrails

1. **Preserve Luxe Moon identity**: Retain warm ivory `#FAF8F5`, porcelain `#FDFCFB`, studio mat `#FBF7F1`, espresso `#2E1F15`, and amber gold `#C68A3C` tokens.
2. **Production safety**: Demo video generation and sample `ShoppableVideo` rows are strictly isolated to `.gitignore`d local assets (`public/demo-videos/`) and an explicit dev-only script (`scripts/seed-local-demo-videos.ts`); `prisma/seed.ts` remains clean for production deploys.
3. **Zero regressions**: Re-verify all 8 viewports, wishlist guest + logged-in persistence, shop search/filter browser history navigation, admin video CRUD, and full static/unit/E2E/scale suites after every edit.
