# Luxe Moon Nepal — Performance Report

**Date**: 2026-12-23  
**Branch**: `luxemoonNepal` (`HEAD` after `5ae94d2`)  
**Target Environment**: Next.js 15.5.29 Standalone + PostgreSQL 16 (Local standalone benchmark & AWS Amplify SSR target)

---

## 1. Optimization Summary

| Area | Before (Phase 0 Baseline) | After (Phases 2–6) |
|---|---|---|
| Global layout & `/api/settings` | `RootLayout` invoked uncached `getSiteConfig()` twice per request (with an `800ms` race); serialized 6 large `@db.Text` policy HTML fields globally; `Providers.tsx` re-fetched `/api/settings` (`force-dynamic` / `no-store`) on every mount | Added `React.cache()` + `getPublicLayoutConfig()` (`lib/settings-server.ts`) excluding the 5 policy HTML columns from layout/API; pre-sanitized `footerContent` server-side; switched `/api/settings` to `revalidate = 30` (`s-maxage=15, stale-while-revalidate=60`); throttled client background sync and skipped `/admin/*` |
| Auth session fetching | `ProductReviewsSection.tsx`, `checkout/page.tsx`, and `Navbar.tsx` issued duplicate/unshared `/api/auth/session` fetches including on admin routes; `getUserSession()` queried DB per call | Added in-flight request deduplication `getOrFetchSession()` (`lib/session-client.ts`), wrapped `getUserSession()` in `React.cache()`, and skipped storefront session fetch on `/admin/*` |
| Rate limiter roundtrips | Up to 5 sequential DB queries inside rate-limit check | Single-RTT materialized CTE SQL query using `(${windowStart} AT TIME ZONE 'UTC')` (`lib/rate-limit.ts`) |
| Client bundles & dependencies | `Footer.tsx` bundled `isomorphic-dompurify` client-side; `framer-motion` loaded on `/login` (`251KB`), `/signup`, `/forgot-password`; `zod` loaded on `/checkout` & `/contact`; all 6 TipTap editors mounted together in Settings | Server-sanitized `footerContent` (`isomorphic-dompurify` removed from client bundle); CSS fade-in on auth pages (`/login` First Load JS `110 kB`, `/signup` `110 kB`, `/forgot-password` `109 kB`); removed client `zod` on `/checkout` (`120 kB`) & `/contact` (`126 kB`); lazy-loaded `WhatsAppQuickOrderModal` & active-only TipTap sub-tab |
| Storefront rendering & assets | `/category/[slug]` was `force-dynamic`; `public/products/*` totaled `2,166 KB`; `HomeContentSkeleton` order diverged from rendered HTML; hero slides double-preloaded desktop + mobile; `AnimateIn.tsx` started SSR at `opacity: 0` | Enabled ISR (`revalidate = 60` + `unstable_cache`) on `/category/[slug]` (`112 kB`); compressed `public/products/*` in-place to `680 KB` (`sharp`); capped `generateStaticParams` (`40`), product reviews (`50`), transformations (`20`), sitemap (`5000`); aligned skeleton order, single-viewport preload, and SSR `opacity: 1` |
| Admin dashboard & scale | `/admin` executed 13+ uncached queries + full `router.refresh()` on every minor action; `bulkUpdateOrderStatus` looped serial transactions; `importProductsCsv` ran sequential queries in a short transaction; missing composite & `pg_trgm` indexes | Consolidated 7 `Order` KPI queries into 1 `FILTER (WHERE ...)` SQL query (`unstable_cache` `admin-dashboard` tag); batched `bulkUpdateOrderStatus` & chunked `importProductsCsv`; removed redundant `router.refresh()`; added 14 B-tree composite/keyset indexes + `pg_trgm` GIN trigram indexes (`scripts/apply-trgm-indexes.js`); added `cancel()` abort handling to all 5 CSV exports |
| Edge headers (`customHttp.yml` & `next.config.ts`) | Cached `/images/**` (unused path) instead of `/products/**`; omitted `private, no-store` on `/order-confirmation/**`; unconfigured `minimumCacheTTL` | Added long-lived caching on `/products/**`, `private, no-store` on `/order-confirmation/:path*`, `avif`/`webp` + `minimumCacheTTL: 86400` |

---

## 2. Production Build & Standalone Footprint

Executed `npm run build` (`next build && node scripts/prepare-standalone.js`):

- **`.next/standalone` total artifact size**: `158M` (Baseline: `162M`; AWS Amplify SSR limit: `230,686,720` bytes / ~220 MiB)
- **Shared First Load JS**: `103 kB`
- **Key Route First Load JS** (from final Next.js build output):
  - `/` (`5m` ISR): `161 kB`
  - `/shop` (`2m` ISR Static): `124 kB`
  - `/category/[slug]`: `112 kB`
  - `/products/[slug]` (SSG): `141 kB`
  - `/checkout`: `120 kB`
  - `/contact`: `126 kB`
  - `/login`: `110 kB`
  - `/signup`: `110 kB`
  - `/forgot-password`: `109 kB`
  - `/track-order`: `124 kB`
  - `/admin`: `139 kB`
  - `/admin/categories`: `124 kB`
  - `/admin/homepage`: `145 kB`
  - `/admin/settings`: `148 kB`
  - `/admin/products/[id]`: `157 kB`
  - Middleware: `39.5 kB`

---

## 3. Verified 10,000-Record Admin & Storefront Latency (`http://127.0.0.1:3099`)

Test dataset seeded via `scripts/seed-scale-10k.ts` against local PostgreSQL:
- `products`: `10,004`
- `users`: `10,028`
- `orders`: `10,030`
- `inventoryLogs`: `10,125`
- `adminAuditLogs`: `10,015`

### Single-Request Endpoint Latencies (`scripts/load-test.mjs`)

| Endpoint | HTTP | Latency (ms) | Payload (KB) | Target Status |
|---|---:|---:|---:|---|
| `GET /` | 200 | 6.4 ms | 157.8 KB | Under 2s target |
| `GET /shop` (10K products page 1) | 200 | 6.4 ms | 60.1 KB | Under 500ms target |
| `GET /shop?page=25&q=Keratin` (10K trigram search) | 200 | 34.6 ms | 112.0 KB | Under 500ms target |
| `GET /api/products?suggest=1&q=Scale` | 200 | 12.5 ms | 1.5 KB | Under 200ms target |
| `GET /admin` (10K orders dashboard) | 200 | 25.6 ms | 211.9 KB | Under 1s target |
| `GET /api/admin/orders?page=40&source=WHATSAPP` | 200 | 11.6 ms | 18.4 KB | Under 500ms target |
| `GET /api/admin/orders?search=SCALE10K_Order_9999` | 200 | 15.0 ms | 0.8 KB | Under 500ms target |
| `GET /api/admin/orders/export` (10K+ streamed CSV) | 200 | 389.0 ms | 2,546.5 KB | Streamed < 500ms |
| `GET /admin/products?page=20` | 200 | 18.8 ms | 140.6 KB | Under 500ms target |
| `GET /admin/inventory?page=20` | 200 | 13.2 ms | 69.1 KB | Under 500ms target |
| `GET /admin/inventory?tab=ledger&page=20` | 200 | 6.2 ms | 70.0 KB | Under 500ms target |
| `GET /admin/users?page=20` | 200 | 12.1 ms | 173.1 KB | Under 500ms target |
| `GET /admin/audit?page=20` | 200 | 7.9 ms | 81.1 KB | Under 500ms target |
| `GET /admin/coupons` | 200 | 4.6 ms | 37.3 KB | Under 500ms target |
| `GET /admin/transformations` | 200 | 4.3 ms | 35.8 KB | Under 500ms target |

### Browser Navigation Timings (Headless Chrome at 1280x800 on 10K Dataset)

| Route | TTFB | FCP | DOM Interactive | Cold JS Transfer / Decoded |
|---|---:|---:|---:|---|
| `/` | 5 ms | 40 ms | 29 ms | 197 KB / 624 KB (`18` scripts) |
| `/shop` | 13 ms | 60 ms | 40 ms | Cached chunks / 665 KB decoded |
| `/products/anti-hair-fall-shampoo` | 5 ms | 44 ms | 36 ms | Cached chunks / 684 KB decoded |
| `/login` | 4 ms | 44 ms | 20 ms | Cached chunks / 653 KB decoded |
| `/admin` (10K orders) | 6 ms | 36 ms | 37 ms | Cached chunks / 748 KB decoded |

*(Baseline homepage ResourceTiming JS transfer before optimizations was `202 KB`; `197 KB` after, with route-specific `/login` First Load JS reduced from `251 kB` resource baseline down to `110 kB` First Load JS.)*

---

## 4. Progressive Concurrent User Load Test (10K Dataset)

Executed `scripts/load-test.mjs` mixed storefront + admin traffic against `http://127.0.0.1:3099`:

| Concurrency | Requests | Throughput (req/s) | Avg Latency | P50 | P95 | P99 | Error % |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 concurrent | 100 | 416.0 req/s | 23.3 ms | 20.0 ms | 57.9 ms | 58.2 ms | 0.00% |
| 50 concurrent | 250 | 510.6 req/s | 96.5 ms | 48.2 ms | 274.9 ms | 353.3 ms | 0.00% |
| 100 concurrent | 400 | 541.8 req/s | 175.7 ms | 104.3 ms | 485.0 ms | 729.2 ms | 0.00% |
| 250 concurrent | 500 | 549.7 req/s | 387.1 ms | 223.2 ms | 896.3 ms | 901.6 ms | 0.00% |
| 500 concurrent | 500 | 438.3 req/s | 542.5 ms | 600.2 ms | 1095.1 ms | 1136.8 ms | 0.00% |

All 1,750 concurrent requests across 5 stages completed with HTTP 200 and `0.00%` error rate.

---

## 5. `/shop` Latency Investigation & Resolution

- **Pre-Deploy Live Observation (`https://luxemoonnepal.d226t1rmntoblu.amplifyapp.com/shop`)**:
  - Live site before pushing local changes measured `938 ms` TTFB, `1,048 ms` FCP, `1,963 ms` load event, `1,004 ms` `/_next/image` resize on uncompressed `shampoo.jpg`, `365 ms` uncached `/api/settings` mount fetch, and `589,020` bytes for `public/favicon.ico`.
- **Additional Code Optimizations Applied**:
  - Converted `app/shop/page.tsx` from dynamic (`ƒ`) to **`○ Static / ISR`** (`revalidate = 120`, removing server `searchParams` await).
  - Updated `app/shop/ShopClient.tsx` & `SortDropdown.tsx` to perform shallow `window.history.pushState` + `/api/products?paginated=1` JSON filtering (`s-maxage=60, stale-while-revalidate=300`) instead of full SSR navigations, added `optimizeImage()`, reduced `<Image>` `quality` to `75`, limited prefetching (`index < 8`), and removed per-card `backdrop-blur-md`.
  - Compressed `public/favicon.ico` from `589,020` bytes down to `2,836` bytes.
- **Verified Post-Fix Local Standalone Timings (`http://127.0.0.1:3099`)**:
  - `/shop` HTML TTFB: `4 ms` | FCP: `72 ms` | Load event: `49 ms` (`favicon.ico` transfer: `3,159` bytes)
  - Client Sort (`price_asc`): `35 ms` | Client Search (`Serum`): `29 ms` (`0` full-page reloads)
  - Full regression (`test:smoke`, `test:auth-flow`, `test:e2e`, `test:prod`): ALL PASS (`GET /shop: HTTP 200 in 6ms`)

---

## 6. Post-Video-Showcase Build & 5-Viewport Performance Verification (`2026-12-25`)

- **Latest Production Build (`npm run build`)**:
  - `.next/standalone`: **`159M` (`148,808,697` bytes)** — `~71.9 MiB` / `~81.8 MB` below AWS Amplify's `230,686,720`-byte limit.
  - Shared First Load JS: **`103 kB`** (`/` `167 kB`, `/shop` `125 kB`, `/products/[slug]` `141 kB`, `/admin/videos` `169 kB`).
  - Video delivery optimizations in `components/CommunitySlider.tsx`: `preload="none"` + deferred `src` attachment for inactive cards, `IntersectionObserver` section playback pause when scrolled away, `prefers-reduced-motion` non-autoplay guard, and lazy dynamic import of `QuickAddButton`.

- **Measured Headless Chromium 5-Viewport Summary (`http://127.0.0.1:3099`, `tests/shoppable-video-e2e.mjs`)**:

| Viewport | Route | Horizontal Overflow | TTFB (ms) | FCP (ms) | DOM Complete (ms) | JS Transfer (KB) | Broken Images |
|---|---|---:|---:|---:|---:|---:|---:|
| `1440x900` | `/` | `false` (`1440 = 1440`) | `20` | `52` | `59` | `222` | `0` |
| `1440x900` | `/shop` | `false` | `3` | `36` | `20` | `0` (cached) | `0` |
| `1440x900` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `60` | `39` | `18` | `0` |
| `1280x800` | `/` | `false` | `4` | `32` | `43` | `222` | `0` |
| `1280x800` | `/shop` | `false` | `6` | `40` | `33` | `0` | `0` |
| `1280x800` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `48` | `38` | `18` | `0` |
| `768x1024` | `/` | `false` | `4` | `28` | `46` | `210` | `0` |
| `768x1024` | `/shop` | `false` | `2` | `32` | `20` | `0` | `0` |
| `768x1024` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `56` | `38` | `18` | `0` |
| `390x844` | `/` | `false` | `3` | `44` | `45` | `208` | `0` |
| `390x844` | `/shop` | `false` | `2` | `32` | `18` | `0` | `0` |
| `390x844` | `/products/anti-hair-fall-shampoo` | `false` | `6` | `48` | `42` | `18` | `0` |
| `360x780` | `/` | `false` | `5` | `48` | `48` | `208` | `0` |
| `360x780` | `/shop` | `false` | `4` | `40` | `31` | `0` | `0` |
| `360x780` | `/products/anti-hair-fall-shampoo` | `false` | `4` | `48` | `38` | `18` | `0` |

- Also verified `0` horizontal overflow on `/admin/videos` across `1440x900`, `1280x800`, `768x1024`, and `390x844`, and `2,000+` order scale latency via `npm run test:prod` (`GET /`: `17ms`, `GET /shop`: `6ms`, `GET /admin`: `13ms`, `GET /api/admin/orders/export`: `36ms`).
