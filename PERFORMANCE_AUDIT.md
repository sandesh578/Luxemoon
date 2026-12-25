# Luxe Moon Nepal — Performance Audit Report

**Date**: 2026-12-25  
**Scope**: Next.js Rendering, Bundles, Media Loading, PostgreSQL Queries & AWS Amplify Footprint

---

## 1. Observed Baseline Metrics (Post `6f84015`, Local Standalone `http://127.0.0.1:3000`)

Measured directly from Playwright `test:video` and `test:prod` (with 2,000 synthetic orders seeded during benchmark):
- **Build Artifact Size**: `.next/standalone` = `158M` (AWS Amplify hard limit: `230,686,720` bytes / ~220 MiB).
- **Shared First Load JS**: `103 kB` (`/` `~161 kB`, `/shop` `126 kB` static `2m` ISR, `/products/[slug]` `142 kB` SSG).
- **Live Latency Snapshot**:
  - `GET /` (`1440x900`): TTFB `22ms`, FCP `60ms`, DOM Complete `69ms`, JS transferred `222 KB`.
  - `GET /shop` (`1440x900`): TTFB `2ms`, FCP `40ms`, DOM Complete `24ms`.
  - `GET /products/anti-hair-fall-shampoo` (`1440x900`): TTFB `4ms`, FCP `56ms`, DOM Complete `39ms`.
  - 2,000-order scale benchmark (`test:prod`): `GET /admin`: `52ms`, `GET /api/admin/orders?page=25&source=WHATSAPP`: `4ms`, `GET /api/admin/orders?search=ScaleOrder_199`: `4ms`, CSV export: `35ms`.

---

## 2. Performance Risks Checked Before Phase 1–2 Changes

1. **Community Sample Videos Must Not Hurt Homepage LCP or Bundle**:
   - Local sample MP4 files (`public/demo-videos/*.mp4`) must be compact (`~150–450 KB` each, H.264 baseline profile `720x1280` 9:16), `.gitignore`d (so `.next/standalone` stays `158M` for production deploys!), and rely on `CommunitySlider.tsx`'s existing `preload="none"` + lazy attachment (`shouldAttachVideoSrc`) so non-active cards do **zero video downloading** on initial `/` load.
2. **Hero LCP Priority**:
   - Keep `priority={isFirst}` + `fetchPriority="high"` strictly on Slide 1 desktop/mobile active hero image so Hero LCP stays sub-100ms locally and optimal on CloudFront/Amplify.
3. **Shop Search Debounce & Cancellation**:
   - Maintain `280ms` debouncing + `AbortController` in `ShopClient.tsx` so rapid typing cancels stale `/api/products?paginated=1` requests without out-of-order stale UI overwrites or duplicate queries.
4. **PostgreSQL Query Efficiency**:
   - Keep tokenized search (`buildProductSearchClauses` capped at 4 tokens) and composite/trigram indexes (`pg_trgm` GIN + B-tree indexes) intact; do not introduce extra N+1 joins in `/api/products` or `app/page.tsx`.
