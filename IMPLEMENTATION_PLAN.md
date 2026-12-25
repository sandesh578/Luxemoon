# Luxe Moon Nepal — Autonomous Correction & Verification Plan

**Date**: 2026-12-25  
**Target**: `/Users/sandeshparajuli/.gemini/antigravity/scratch/Luxemoon` (`luxemoonNepal`)

---

## Phase 1 — Hero Clarity, Local Contrast Discipline & Mobile/Desktop Focal Polish
- **Goal**: Keep Hero campaign photography crisp, full-contrast, and vivid without fading the image, while keeping Luxe Moon editorial typography & `BUY NOW` CTA clearly readable.
- **Changes**:
  - `lib/homepage-sections.ts`: Add optional `textBackdrop?: 'none' | 'soft'` to `HeroSlideConfig` (defaulting to `'none'`).
  - `components/HeroSlider.tsx`: Remove unconditional `inset-0` translucent overlay wash. Render images/videos at clean natural color (`opacity-100`). Only render a localized soft radial/side text feather behind the text column when `slide.textBackdrop === 'soft'`; on `'none'`, use subtle typographic depth (`text-shadow` on dark theme) without altering the image. Also refine arrow spacing & slide transitions cleanly.
  - `app/admin/homepage/page.tsx`: Add `Text Contrast Treatment` (`None — Pure Image` / `Soft Behind Text`) selector and an interactive **Live Hero Slide Preview** inside Slide configuration cards.

## Phase 2 — Local-Only Realistic Sample Videos for Community Showcase
- **Goal**: Populate local development DB with 5 realistic vertical 9:16 H.264 MP4 videos + matching 9:16 poster JPEGs inspired by Luxe Moon's actual product line (Shampoo, Hair Mask, Hair Serum, 3-Step Combo, Visible Routine Results) so Community Carousel playback, controls, centering, and `/admin/videos` can be visually and functionally validated — while **strictly isolating sample assets from git/Amplify production**.
- **Changes**:
  - `.gitignore`: Add `public/demo-videos/`.
  - `scripts/generate-local-demo-videos.swift` + `scripts/seed-local-demo-videos.ts`: Generate 5 local H.264 `.mp4` (`720x1280` 9:16) reels and poster `.jpg`s directly from Luxe Moon's product photography with smooth zoom/pan and clear `[Sample]` labeling; seed into `ShoppableVideo` idempotently **only on local non-production databases** (`DIRECT_URL`/`DATABASE_URL` safety check blocking remote `db.prisma.io` / `NODE_ENV=production`). Never touch `prisma/seed.ts`.

## Phase 3 — Storefront Visual Refinement & Search/Filter/Wishlist Deep Verification
- **Goal**: Polish subtle mobile badge spacing on product cards (`app/page.tsx` & `ShopClient.tsx`), verify category switching cleanly on `/shop` + `/category/[slug]`, and run end-to-end Playwright verification for Wishlist (`0` & `>0`, guest + logged-in persistence, reload, variant dialog) and Shop filters (search, price, category, stock, sort, browser Back/Forward, reset, mobile `390px` & laptop `1440px`/`1280px`).

## Phase 4 — Visual Comparison, 8-Viewport Sweep & Final Regression Gate
- **Checks**: `typecheck`, `lint`, `test:unit`, `build` (`< 230 MB`), local server restart on `http://127.0.0.1:3000`, `seed` + `seed:demo-videos` (local), `test:smoke`, `test:auth-flow`, `test:e2e`, `test:prod`, `test:video`, plus visual screenshot comparisons captured across desktop (`1440`, `1366`, `1280`), tablet (`1024`, `768`), and mobile (`430`, `390`, `360`).
- **Deliverables**: Update `VISUAL_REGRESSION_REPORT.md`, `TEST_REPORT.md`, `IMPLEMENTATION_LOG.md`, and keep local git clean without touching production DB or pushing unapproved sample assets.
