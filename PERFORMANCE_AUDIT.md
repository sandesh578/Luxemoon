# Performance Audit — Luxe Moon Nepal

**Baseline vs Final Verified Measurements**  
Environment: Next.js `15.5.29` standalone production build (`163M` local standalone output including `.gitignore`d demo clips), headless Chrome across 8 viewports (`1440×900` down to `360×800`).

---

## 1. Frontend & Storefront Performance Metrics (Post-Fix `test:video` Run)

| Viewport | Route | TTFB (ms) | FCP (ms) | DOM Complete (ms) | JS Transfer (KB) | Overflow | Broken Imgs |
|---|---|---|---|---|---|---|---|
| `desktop-1440` | `/` | 20 | 60 | 80 | 224 | `false` | `[]` |
| `desktop-1440` | `/shop` | 2 | 40 | 28 | 0 (cached) | `false` | `[]` |
| `desktop-1440` | `/products/anti-hair-fall-shampoo` | 6 | 64 | 42 | 17 | `false` | `[]` |
| `desktop-1366` | `/` | 5 | 32 | 63 | 224 | `false` | `[]` |
| `laptop-1280` | `/` | 4 | 44 | 66 | 224 | `false` | `[]` |
| `tablet-1024` | `/` | 3 | 56 | 121 | 224 | `false` | `[]` |
| `tablet-768` | `/` | 5 | 52 | 75 | 213 | `false` | `[]` |
| `mobile-430` | `/` | 4 | 32 | 79 | 208 | `false` | `[]` |
| `mobile-390` | `/` | 5 | 44 | 65 | 208 | `false` | `[]` |
| `mobile-360` | `/` | 6 | 44 | 66 | 208 | `false` | `[]` |

All 24 viewport/route checks (`8 viewports × 3 core routes`) completed with zero horizontal overflow, zero broken images, and sub-150ms DOM complete locally.

---

## 2. Optimizations Verified in Code

- **Above-the-Fold Priority & Dynamic Below-Fold Splitting:** `HeroSlider` renders slide 0 with `priority` + `fetchPriority="high"`, while `CommunitySlider` and `QuickAddButton` use `next/dynamic`.
- **Shoppable Video Lazy Streaming:** Only the single centered active video attaches `<video src>` and plays when the section is inside the viewport (`IntersectionObserver`) and tab is visible (`document.visibilityState`), while honoring `prefers-reduced-motion: reduce`.
- **Redundant Validation Eliminated:** Removed duplicate `/api/coupons/validate` network call on initial coupon apply inside `CheckoutSummary.tsx`.
- **Caching & CDN Headers:** `next.config.ts` applies `public, s-maxage=60, stale-while-revalidate=300` to `/`, `/shop`, `/category/:slug*`, and `/products/:slug*`, and `private, no-store` to `/api/:path*`, `/admin/:path*`, `/account/:path*`, `/checkout/:path*`, and `/order-confirmation/:path*`.
- **Cache Poisoning Eliminated:** `lib/settings-server.ts` prevents `unstable_cache` from caching `DEFAULT_SITE_CONFIG` on transient DB errors.
