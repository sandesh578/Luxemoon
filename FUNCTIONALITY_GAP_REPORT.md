# Luxe Moon Nepal — Functionality Gap Report

**Date**: 2026-12-25  
**Scope**: Storefront, Search/Filtering, Wishlist, Cart/Checkout, Community Showcase, Admin Console

---

## 1. Functionality Audit Results

| ID | Feature | Observed Gap / Edge Case | Actual Behavior Today | Required Improvement | Regression Risk |
|---|---|---|---|---|---|
| GAP-01 | Hero Clarity & Contrast Configurability | Cannot disable the full-slide background gradient fade per slide when photography is already high-contrast | Always renders `inset-0` translucent scrim (`HeroSlider.tsx:217-228`) | Add optional `textBackdrop?: 'none' \| 'soft'` (`lib/homepage-sections.ts`), default `'none'` (no image fade), configurable per slide in `/admin/homepage` with live slide preview | Low |
| GAP-02 | Local Community Video Evaluation | Local environment lacks populated `ShoppableVideo` video files & posters to exercise Play/Pause, Mute/Unmute, viewport auto-pause, click-to-center, and `/admin/videos` workflows visually | `ShoppableVideo` table has `0` rows locally; `/` shows fallback product images | Create local-only Swift/AVFoundation generator + dev seed script (`scripts/seed-local-demo-videos.ts`) generating `.gitignore`d MP4 reels marked `[Sample Demo]`; keep `prisma/seed.ts` zero-demo for prod | Low |
| GAP-03 | Shop `popstate` History Navigation | Pressing Browser Back/Forward after client `pushState` filters works when Next patches `pushState`, plus `/category/[slug]` navigation vs `/shop` filtering | `ShopClient` filters via `/api/products?paginated=1`; `useSearchParams` reacts on Next `pushState` | Explicitly test Browser Back/Forward filter restoration & clear state in Playwright (`/shop` E2E verification) and add category dropdown/chips inside `/shop` filter toolbar if useful without breaking `/category/[slug]` | Low |
| GAP-04 | Wishlist Logged-In vs Guest Sync | Need verified end-to-end persistence test covering guest wishlist count `0 -> 1`, reload persistence, variant modal on Wishlist page, and logged-in DB sync | `Providers.tsx` syncs `lm_wishlist` with `/api/user/wishlist`; `app/wishlist/page.tsx` uses `<QuickAddButton>` | Execute dedicated Playwright flow verifying `0` numeral, add/remove, page reload, variant modal enforcement, and customer sign-in sync | Low |
| GAP-05 | Storefront Video Upload Validation & Reference Safety | Already implemented in `lib/video-file-validation.ts`, `lib/media-cleanup.ts`, `/api/upload`, `/api/upload/delete` | Verified in `tests/shoppable-video.test.ts` & `tests/shoppable-video-e2e.mjs` | Retain untouched and re-verify in final pass alongside local sample videos (confirming local sample deletion also passes reference guard safely) | None |
