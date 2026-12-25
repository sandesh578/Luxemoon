# Luxe Moon Nepal — Visual Regression & Before/After Inspection Report

**Date**: 2026-12-25  
**Target Server**: `http://127.0.0.1:3000` (Standalone Next.js `15.5.29` + Local PostgreSQL)  
**Verified Viewports**: `1440x900`, `1366x768`, `1280x800`, `1024x768`, `768x1024`, `430x932`, `390x844`, `360x800`

---

## 1. Visual Regression Summary (Before vs After)

| Area | Before State Observed | After State Verified (Playwright Screenshots) |
|---|---|---|
| **Hero Slider Clarity (`HeroSlider.tsx`)** | Unconditional `inset-0` scrim washed out left/bottom portions of hero photography (`audit-hero-slide2-1440.png` dark edge over Hair Mask box; `audit-hero-390.png` cream wash over mobile pedestal); plus cache poisoning during offline build fallback | `textBackdrop: 'none'` default renders campaign images at full 100% color & clarity across Slide 1 (`#FBF7F1`), Slide 2 (`#2E1F15`), and Mobile `390px` (`after-hero-slide1-1440.png`, `after-hero-slide2-1440.png`, `after-hero-390.png`). `inset-0` scrim count = `0`. Admin `Live Hero Slide Preview` + `Soft Behind Text` toggle added on `/admin/homepage` (`after-admin-homepage.png`) |
| **Community Video Showcase (`CommunitySlider.tsx`)** | Local DB had `0` `ShoppableVideo` rows so `/` showed cropped fallback images (`audit-community-1440.png`) without real video motion or Mute/Play controls | Local-only `scripts/generate-local-demo-videos.swift` + `scripts/seed-local-demo-videos.ts` seeded 5 vertical `720x1280` H.264 `.mp4` reels (`public/demo-videos/`, `.gitignore`d). Active card displays `readyState: 4`, top-right Mute & Pause controls, `@luxemoon.demo.*` tags, product bars, and crisp bidirectional arrows (`after-community-1440.png`, `after-community-390.png`) |
| **Shop Search & Filters (`ShopClient.tsx`, `SortDropdown.tsx`)** | Search input collapsed to ~38px icon width on desktop/mobile; `SortDropdown` chevron detached to far right | Two-tier Luxe Moon toolbar (`395px` desktop / `328px` mobile search width, `selectW == wrapW` `290px`), collection pills (`All`, `Best Sellers`, `Featured`, `New Arrivals`), live multi-word search, dismissible active filter chips, and crisp 50/50 mobile toggle row (`shop-desktop-1440.png`, `shop-desktop-filtered.png`, `shop-mobile-390.png`) |
| **Wishlist Typography & Cards (`app/wishlist/page.tsx`, `globals.css`)** | `My Wishlist (0)` rendered `0` like lowercase `o`; card thumbnails cropped top product lettering; bypassed required variant selection | Lining numerals (`lining-nums tabular-nums`) render crisp `0` & `1`, `#FBF7F1` framed `object-contain` preserves bottle tops, and `<QuickAddButton>` enforces variant selection (`post-wishlist-empty.png`, `post-wishlist-item.png`) |
| **Admin Video Showcase Table (`AdminVideosClient.tsx`)** | Far-right `Actions` header & Trash button touched/clipped table right edge at `1440px` (`after-admin-videos.png` prior run) | Compact column widths + `px-3` padding + `hidden xl:table-cell` on `Created` keeps all 6 columns and action icons cleanly inside card boundaries (`after-admin-videos.png` post-fix) |
| **Storefront Cards & Footer (`Footer.tsx`, `ProductPageClient.tsx`, `admin/products`)** | Deep trailing espresso gap under copyright line; cropped studio bottle tops in PDP "Frequently Bought Together" & `/admin/products` | Balanced desktop/mobile footer padding (`post-desktop-footer.png`) and `#FBF7F1` `object-contain` framing (`post-pdp-fbt.png`, `post-admin-products.png`) |

---

## 2. Responsive Layout & Zero-Overflow Evidence (`npm run test:video`)

All 24 viewport/route checks (`1440x900`, `1366x768`, `1280x800`, `1024x768`, `768x1024`, `430x932`, `390x844`, `360x800` across `/`, `/shop`, `/products/anti-hair-fall-shampoo`) plus `/admin/videos` (`1280x800`, `768x1024`, `390x844`) measured **`overflow: false`**, **`brokenImgs: []`**, and **`pageErrors: []`**.
