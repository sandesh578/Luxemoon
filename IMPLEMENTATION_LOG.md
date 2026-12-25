# Luxe Moon Nepal — Phased Implementation Log

## Phase 0 — Baseline and Safety
- **Date**: 2026-12-23
- **Git Checkpoint**: `5ae94d2` (`luxemoonNepal`)
- **Verified Baseline**:
  - Database row counts (local): `4` Products, `1` Category, `16` Orders, `14` Users, `1` SiteConfig, `11` AdminAuditLog.
  - `.next/standalone` size: `162M`.
  - Baseline checks: `typecheck` PASS, `lint` PASS, `test:unit` PASS, `test:auth-flow` PASS, `test:e2e` PASS, `test:prod` PASS (2,000-order scale benchmark). Known issue: `npm run test:smoke` failed on POSIX `sh` interpolation.
  - Baseline local ResourceTiming JS payloads: `/` `202KB`, `/shop` `214KB`, `/products/[slug]` `222KB`, `/login` `251KB`, `/admin/homepage` `323KB`, `/admin/products/[id]` `332KB`.
  - Baseline live Amplify Pass 1 cold misses: `/` `5742ms` TTFB / `6152ms` LCP; `/shop` `6908ms` TTFB / `6968ms` LCP; `/api/categories` `480ms`; `/api/products` `418ms`.
- **Deliverable**: Created `AUDIT_REPORT.md`.

---

## Phase 1 — Critical Security and Data Integrity
- **Status**: Complete & Verified
- **Key Changes**:
  - Created `lib/security.ts` (`assertSameOrigin`, `sanitizeExternalHref`, `maskEmail`, `maskPhone`) and `tests/security.test.ts`.
  - Fixed `tests/smoke.js` + `package.json` (`test:smoke` + `test:unit`).
  - Added HSTS + CSP response headers in `next.config.ts`.
  - Bound admin JWT email to `ADMIN_EMAIL` (`lib/auth.ts`) and migrated `coupons`, `transformations`, `users/[id]` SSR pages to `requireAdminPage()`.
  - Hardened `updateOrderStatus` (`Order` `FOR UPDATE` + conditional `updateMany` guard), social/hero link sanitization, and safe error mapping in `app/admin/actions.ts`, `Footer.tsx`, `HeroSlider.tsx`.
  - Eliminated concurrent coupon `perUserLimit` bypass (`coupon_phone` + `coupon_user` advisory locks) and locked rate limits across `api/orders`, `api/admin/login`, `api/auth/login`, `api/auth/change-password`, `api/contact`, `api/reviews`, plus `assertSameOrigin` on all mutating routes.
- **Verification**:
  - `npm run typecheck`: PASS
  - `npm run lint`: PASS
  - `npm run test:unit` (incl. `tests/security.test.ts`): PASS
  - `npm run build`: PASS (`.next/standalone`: `159M`)
  - `npm run test:smoke`, `npm run test:auth-flow`, CSP/HSTS/cross-origin 403 check, `npm run test:e2e`: ALL PASS
- **Deliverable**: `SECURITY_REPORT.md`

---
## Phase 2 & Phase 3 — Core Performance & Admin 10K-Scale Optimization
- **Status**: Complete & Verified
- **Key Changes**:
  - `lib/settings-server.ts`, `app/layout.tsx`, `app/api/settings/route.ts`, `components/Providers.tsx`, `components/Footer.tsx`: introduced `React.cache()` + `getPublicLayoutConfig()`, excluded 5 long-form HTML policy columns from global layout/config serialization, pre-sanitized `footerContent` server-side (removing `isomorphic-dompurify` from client bundle), and switched `/api/settings` to tagged ISR (`s-maxage=15`) with throttled background sync skipping `/admin`.
  - `lib/session-client.ts`, `Navbar.tsx`, `ProductReviewsSection.tsx`, `checkout/page.tsx`, `lib/auth.ts`: added `getOrFetchSession()` in-flight dedupe, per-request `React.cache()` on `getUserSession()`, skipped navbar session fetch on `/admin/*`, and batched wishlist guest sync into 1 request.
  - `lib/rate-limit.ts`: consolidated sliding-window lock + count + oldest timestamp into 1 materialized SQL roundtrip using `AT TIME ZONE 'UTC'`.
  - Bundle trims & ISR: removed `framer-motion` from `/login`, `/signup`, `/forgot-password` (`-40KB` to `-42KB` First Load JS per route) and client `zod` from `/checkout` & `/contact` (`-12KB` to `-13KB`); dynamically imported `WhatsAppQuickOrderModal` in `CartDrawer.tsx`; enabled ISR `revalidate = 60` + `unstable_cache` on `/category/[slug]`; capped `generateStaticParams` (`40`), reviews (`50`), transformations (`20`), and sitemap (`5000`); compressed `public/products/*` (`2,166KB -> 680KB`); updated `customHttp.yml` & `next.config.ts`.
  - CWV fixes: aligned `HomeContentSkeleton` section order to eliminate CLS, removed initial SSR `opacity: 0` hiding in `AnimateIn.tsx`, removed mobile/desktop duplicate hero preload in `HeroSlider.tsx`.
  - DB indexes & Admin scale: added 14 B-tree composite/keyset indexes (`prisma/schema.prisma`) + `pg_trgm` GIN trigram search indexes (`scripts/apply-trgm-indexes.js`); consolidated `/admin` 7 order aggregate queries into 1 `FILTER` SQL aggregate cached under `admin-dashboard`; batched `bulkUpdateOrderStatus` & `importProductsCsv`; eliminated redundant `router.refresh()` in `AdminOrderTable` & `ManualOrderForm`; SSR-rendered `/admin/categories`; deduplicated `ProductSearchPicker`; mounted active-only TipTap editor sub-tab in `SettingsClient`; added stream cancellation to all 5 CSV export routes.
- **Verification**:
  - `npm run typecheck`, `npm run lint`, `npm run test:unit`: PASS
  - `npm run test:smoke`, `npm run test:auth-flow`, `npm run test:e2e`: PASS
  - `npm run test:prod` (with 2,000+ order scale benchmark): PASS (`GET /admin` `13ms`, `/api/admin/orders?search=...` `4ms`, 2,000+ CSV export `37ms`)

---

## Phase 4, Phase 5 & Phase 6 — UI Refinement, Admin Polish & Nepal Validation
- **Status**: Complete & Verified
- **Key Changes**:
  - Storefront UI & accessibility: fixed notice-bar sticky offset + added Min/Max price filter form in `app/shop/ShopClient.tsx`; surfaced product title/price/`ADD +` without desktop hover in `components/CommunitySlider.tsx`; added mobile sticky-bar bottom clearance and qty `aria-label` attributes in `app/products/[slug]/ProductPageClient.tsx`; raised `FloatingWhatsApp.tsx` above mobile add-to-cart bar; enlarged `HeroSlider.tsx` indicator touch targets; added `prefers-reduced-motion` support in `app/globals.css`.
  - Admin UX & accessibility: added dialog ARIA attributes & Escape handling to `components/ui/ConfirmModal.tsx`; added toolbar `aria-label` attributes in `components/RichTextEditor.tsx`; improved `ImageUpload.tsx` remove-button visibility & labels; fixed `sr-only` toggle & NPR placeholder in `app/admin/homepage/page.tsx`; allowed `0.01` discount step & responsive grids in `app/admin/coupons/AdminCouponsClient.tsx`; added optional partial `refundAmount` input in `app/admin/AdminOrderTable.tsx`.
  - Nepal commerce & localization: normalized 14-digit `+977098...` mobile inputs in `lib/nepal-validation.ts` (+ test case in `tests/nepal-commerce.test.ts`); scoped Nominatim autocomplete to `&countrycodes=np` (`components/checkout/AddressAutocompleteField.tsx`); updated checkout zone copy to clear `Kathmandu Valley` / `Outside Kathmandu Valley` (`app/checkout/page.tsx`); fixed `'NPR'` currency default, `DecimalField` delivery inputs, and `festiveSaleEnabled` toggle in `app/admin/settings/SettingsClient.tsx`; added `<Suspense>`-wrapped `?orderId=` URL param prefill on `app/track-order/page.tsx`; documented `DIRECT_URL` in `.env.example`.

---

## Phase 7 & Phase 8 — Final Regression, 10K Load Testing & Deployment Deliverables
- **Status**: Complete & Verified
- **Verification Results (after final edits)**:
  - `npm run typecheck`: PASS (`0` errors)
  - `npm run lint`: PASS (`0` warnings/errors)
  - `npm run test:unit`: PASS (`review-validation`, `nepal-commerce`, `security`)
  - `npm run build`: PASS (`.next/standalone` = `158M`, 49/49 static pages generated)
  - `npm run test:smoke`, `npm run test:auth-flow`, `npm run test:e2e`: PASS (`http://127.0.0.1:3099`)
  - `npm run test:prod` (with 2,000-order scale benchmark): PASS (`GET /admin` `11ms`, `/api/admin/orders?search=...` `4ms`, `export` `37ms`)
  - 10,000+ record scale & concurrency benchmark (`scripts/seed-scale-10k.ts` -> `{ products: 10004, users: 10028, orders: 10030, inventoryLogs: 10125, adminAuditLogs: 10015 }` + `scripts/load-test.mjs`):
    - Single-request 10K latencies: `GET /admin` `25.6ms`, `GET /api/admin/orders?page=40&source=WHATSAPP` `11.6ms`, `GET /api/admin/orders?search=SCALE10K_Order_9999` `15ms`, `GET /api/admin/orders/export` `389ms`, `GET /shop?page=25&q=Keratin` `34.6ms`
    - Progressive concurrency (`10`, `50`, `100`, `250`, `500` concurrent users): peak `549.7 req/s` (`250` concurrent), `438.3 req/s` (`500` concurrent, P95 `1095.1ms`), `0.00%` error rate across all 1,750 requests
    - Cleaned up `SCALE10K_` synthetic rows afterward via `scripts/seed-scale-10k.ts --clean`
- **Deliverables**: `AUDIT_REPORT.md`, `SECURITY_REPORT.md`, `PERFORMANCE_REPORT.md`, `PRODUCTION_CHECKLIST.md`, `DEPLOYMENT_GUIDE.md`, `IMPLEMENTATION_LOG.md`.

---

## Post-Audit Storefront Optimization — Static ISR `/shop` & Favicon Reduction
- **Status**: Complete & Verified
- **Findings**:
  - Live `https://luxemoonnepal.d226t1rmntoblu.amplifyapp.com/shop` measured `938ms` TTFB, `1048ms` FCP, `1963ms` load event, `1004ms` uncached `/_next/image` resize, `365ms` dynamic `/api/settings` mount fetch (local optimizations not yet pushed), and a `589,020`-byte (`575 KB`) `public/favicon.ico`.
  - Code audit also showed `app/shop/page.tsx` awaited `searchParams` (forcing `/shop` to `ƒ Dynamic`), `ShopClient.tsx` / `SortDropdown.tsx` triggered full SSR `router.push` navigations on filter/sort clicks, `ShopClient.tsx` & `category/[slug]/page.tsx` omitted `optimizeImage()`, and `/api/products?paginated=1` did not apply `serializeStorefrontProduct()` discounts.
- **Changes**:
  - Converted `app/shop/page.tsx` to `○ Static / ISR` (`revalidate = 120`, removed `searchParams` await) serving cached Page 1 HTML from edge.
  - Updated `app/shop/ShopClient.tsx` and `app/shop/SortDropdown.tsx` to sync query filters/sort/search/pagination via shallow `window.history.pushState` + `AbortController`-guarded `/api/products?paginated=1` JSON fetches (`s-maxage=60, stale-while-revalidate=300`), added `optimizeImage()` + `quality={75}`, limited eager card prefetching (`index < 8`), and removed heavy `backdrop-blur-md` across 24 product cards.
  - Updated `app/api/products/route.ts` to serialize paginated storefront results through `serializeStorefrontProduct()` and honor featured-first default ordering; added `optimizeImage()` + `quality={75}` to `app/category/[slug]/page.tsx`.
  - Compressed `public/favicon.ico` from `589,020` bytes down to `2,836` bytes (`3,159` bytes transferred).

---

## Homepage Editorial Hero & Community Video Showcase Upgrade
- **Status**: Complete & Verified
- **Key Changes**:
  - `components/HeroSlider.tsx`: Upgraded to a centered, viewport-fitted luxury showcase stage (`min-h-[500px] md:h-[min(620px,76vh)]`) so Luxe Moon vertical portrait product imagery (`combo.png`, `shampoo.jpg`) renders crisp and uncropped beside high-contrast typography and CTA (`showcase` layout default, plus optional `banner` full-bleed 16:9 mode).
  - `components/CommunitySlider.tsx` & `app/page.tsx`: Redesigned the **"Loved by the Community"** horizontal showcase inspired by luxury skincare community video carousels in Luxe Moon's warm cream/espresso/gold palette — symmetrical 5-card centered layout with elevated center spotlight (eliminating CSS transform clipping), top-right stacked circular Mute & Play/Pause video controls, HTML5 MP4/MOV/WebM + YouTube/Vimeo embed support, aligned product thumbnail/title/NPR price bar + full-width pill `Add to cart` CTA, and automatic fallback Luxe Moon routine cards when no custom videos have been uploaded yet.
  - `components/admin/VideoUpload.tsx`, `app/admin/homepage/page.tsx`, `app/api/upload/route.ts`, `app/admin/actions.ts`, `next.config.ts`: Added bulk drag-and-drop video upload (`.mp4`, `.mov`, `.webm` up to 50MB) with live XHR upload % progress, `caption`/handle inputs, `showcase`/`banner` Hero layout picker, `mediaUrl` sanitization, and `frame-src` CSP allowlisting for YouTube/Vimeo embeds.

---

## Autonomous Visual Polish, Dedicated Shoppable Video Showcase & Production Readiness (Phases 1–10)
- **Date**: 2026-12-25
- **Commit Checkpoints**: `5c79d0f` (Phase 1 Visual Foundation) + Shoppable Video & Final Verification release
- **Phase 1 — Hero & Storefront Visual Consistency (`5c79d0f`)**:
  - `components/HeroSlider.tsx`: Centered portrait framing, preserved bottle proportions, responsive mobile/tablet spacing, and LCP priority attributes.
  - `components/Navbar.tsx`, `app/globals.css`, `app/page.tsx`, `app/shop/ShopClient.tsx`, `app/shop/SortDropdown.tsx`, `app/category/[slug]/page.tsx`: Fixed 768px tablet header overflow, refined product card proportions, typography hierarchy, focus-visible styling, and spacing consistency.
- **Phase 2 & Phase 5 — Database Model, Cache Tagging & Storefront Shoppable Video Carousel**:
  - `prisma/schema.prisma` + `prisma/migrations/20261225_shoppable_video_showcase/migration.sql`: Added `ShoppableVideo` model (`productId` FK -> `Product` `onDelete: Cascade`, `sortOrder`, `isPublished`, `isFeatured`, `videoPublicId`, `posterPublicId`, duration/dimension metadata, and 4 composite indexes) + `HomepageContent.communityTitle` & `communitySubtitle` (preserving existing `communityReviews` backward compatibility).
  - `lib/storefront-products.ts`: Added `variants` to `storefrontProductSelect` + `normalizeVariants()`.
  - `components/QuickAddButton.tsx`: Replaced silent `variants[0]` selection with an accessible portal dialog (`role="dialog"`, `aria-modal="true"`, Escape close, stock checks, disabled out-of-stock options) requiring explicit variant choice before `addToCart()`.
  - `components/CommunitySlider.tsx` & `app/page.tsx`: Added portrait `9:16` Community Video cards (`CommunityShowcaseCard` exported for live admin preview), `preload="none"` lazy video attachment (`isActive || isHovered || explicitPlay`), `IntersectionObserver` viewport pause, `prefers-reduced-motion` guard, poster fallback (`VideoOff`), and cached public queries under `shoppable-videos` (`revalidateTag('shoppable-videos')`).
- **Phase 3, Phase 4 & Phase 6 — Admin Video Showcase (`/admin/videos`) & Hardened Media Lifecycle**:
  - `lib/upload-config.ts`: Server-configurable caps (`MAX_IMAGE_UPLOAD_MB=10`, `MAX_VIDEO_UPLOAD_MB=50`, `MAX_VIDEO_DURATION_SECONDS=180`), `sanitizePlainText()`, `extractCloudinaryPublicId()`, and `deriveCloudinaryVideoPoster()`.
  - `lib/video-file-validation.ts`: Binary magic-byte inspection (`inspectImageMagicBytes`, `inspectVideoMagicBytes` checking `ftyp` ISO BMFF / `1A 45 DF A3` WebM headers) + `<video>` metadata codec/duration/dimension inspection (`inspectVideoFileForUpload`).
  - `lib/media-cleanup.ts`: `countMediaReferences()` across `ShoppableVideo`, `Product`, `Category`, `SiteConfig`, `Transformation`, and `HomepageContent` + `deleteCloudinaryAssetIfUnused()` reference-safe asset cleanup.
  - `app/api/upload/route.ts` & `app/api/upload/delete/route.ts`: Added `videos` and `posters` admin upload contexts (`verifyAdmin()`, `assertSameOrigin()`, `failClosed` rate limits) and wired reference checking into asset deletion.
  - `app/admin/layout.tsx`, `app/admin/actions.ts`, `app/admin/videos/page.tsx`, `app/admin/videos/AdminVideosClient.tsx`, `app/admin/homepage/page.tsx`: Added **Video Showcase** (`/admin/videos`) navigation entry, server-paginated/searchable/filterable table (`ALL`, `PUBLISHED`, `DRAFT`, `FEATURED`), bulk draft uploader, create/edit modal with live `CommunityShowcaseCard` preview, 1-click Publish/Feature/Reorder/Delete actions, editable storefront heading, and `AdminAuditLog` trail.
- **Phase 7, Phase 8 & Phase 10 — Security, Regression & 5-Viewport Verification**:
  - `tests/shoppable-video.test.ts` + `tests/shoppable-video-e2e.mjs` (`npm run test:video`): Verified upload auth (`401`/`403`), disguised binary `.mp4` rejection, draft privacy vs published visibility, preview modal, reference-guarded deletion, variant dialog enforcement, broken media fallback, `prefers-reduced-motion`, and 0 overflow / 0 broken images across `1440x900`, `1280x800`, `768x1024`, `390x844`, and `360x780`.
  - Full verification suite (`typecheck`, `lint`, `test:unit`, `build` -> `159M` / `148,808,697` bytes, `test:smoke`, `test:auth-flow`, `test:e2e`, `test:prod` w/ 2,000+ scale benchmark, `test:video`): ALL PASSED.
  - Updated all project readiness & deployment docs (`TEST_REPORT.md`, `AUDIT_REPORT.md`, `SECURITY_REPORT.md`, `PERFORMANCE_REPORT.md`, `PRODUCTION_CHECKLIST.md`, `DEPLOYMENT_GUIDE.md`).

---

## Homepage Visual Polish, Editorial Hero Slider, Focus Community Carousel & Admin Configurability (`2026-12-25`)
- **Status**: Complete & Verified Locally (Not Pushed to Remote/Production)
- **Root Causes Identified & Fixed**:
  1. **Double Vertical Padding Void (`~192px` above New Arrivals)**: `ProductGrid` (`app/page.tsx`) applied `py-24` (`96px` top + `96px` bottom) on adjacent `#FDFCFB` sections (`Featured Products` -> `New Arrivals`). Switched sections to single-side spacing tokens (`--space-section: clamp(44px, 5vw, 80px)`, `--space-heading`, `--space-card` in `app/globals.css`).
  2. **Cropped Bottle Typography**: `ProductGrid`, `ShopClient`, `CategoryPage`, `Nanoplastia 3-Step`, and `Heritage` used `object-cover` over packaging photography containing top/bottom typography (`"NANO BOTOX BIOTIN+KERATIN"`). Switched cards/heritage frames to `aspect-[4/5]` with `object-contain` on `#FBF7F1` mat, and improved struck price contrast to `#6E5644` (`>= 4.5:1`).
  3. **Scrolled-Past Blank Voids (`opacity: 0`) & `.content-auto` Off-Screen Clip**: Replaced `IntersectionObserver` `opacity: 0` hiding in `components/AnimateIn.tsx` and removed `content-visibility: auto` on footer-adjacent bands (`banners`, `concierge`, `brandValues`) so full-page screenshots and anchor jumps render every band cleanly.
  4. **Editorial Hero Carousel (`components/HeroSlider.tsx`)**: Converted to BOJ-inspired controlled editorial slider supporting image/video slides (`mediaType`, `videoUrl`, `posterUrl`), `theme: 'dark' | 'light'`, `eyebrow`, `mediaPosition: 'left' | 'right'`, secondary CTA, optional `startsAt`/`endsAt` schedule, visible `48px` Prev/Next buttons, amber dash pagination, swipe/keyboard navigation, hover/focus pause, and reduced-motion safety.
  5. **Interactive Focus Community Carousel (`components/CommunitySlider.tsx`)**: Enabled permanent left/right arrow controls regardless of item count, click-to-center + smooth transform-only expansion (`scale-100` vs `scale-[0.9] opacity-80`), fixed-height bottom product info bar eliminating clipping, desktop drag-to-scroll, keyboard `←`/`→`, edge mask fade, `44px` top-right Mute/Play controls, and single active video playback (`IntersectionObserver` + `visibilitychange` + `prefers-reduced-motion`).
  6. **Announcement Marquee & Header/Widget Layering**: Added `.lm-marquee-mask`, hover pause, `scroll-padding-top`, `Footer` bottom safe padding, compact mobile WhatsApp trigger, and disciplined `z-index` layering.
  7. **Admin Configurability (`prisma/schema.prisma`, `lib/homepage-sections.ts`, `app/admin/homepage/page.tsx`, `app/admin/actions.ts`)**: Added `heroAutoplayMs` + `sectionsConfig` (`20261225_homepage_config_polish`) enabling zero-redeploy slide scheduling, theme/media/layout controls, and section ordering/visibility/copy overrides with immediate cache revalidation.
- **Verification**: `typecheck`, `lint`, `test:unit` (4 suites incl. `filterActiveHeroSlides` & `normalizeHomepageSections`), `build` (`159M` / `148,846,143` bytes), `seed`, `test:smoke`, `test:auth-flow`, `test:e2e`, `test:prod` (2,000+ scale check), `test:video` (5-viewport `1440`..`360` zero overflow / zero broken images), and full-page screenshot audit: ALL PASS.

---

## Post-Polish UI, Typography, Wishlist Variant Safety & Footer Balance (`2026-12-25`)
- **Status**: Complete & Verified Locally (Not Pushed to Remote/Production)
- **Gaps Found & Fixed**:
  1. **Oldstyle Numeral `0` Looking Like `o`**: Added `font-variant-numeric: lining-nums tabular-nums;` in `app/globals.css` (`@layer base` for `body, h1, h2, h3, h4, .font-serif`) so serif counters like `My Wishlist (0)` render full-height zero numerals.
  2. **Wishlist Variant Bypass & Image Cropping (`app/wishlist/page.tsx`)**: Replaced raw `addToCart(...)` with `<QuickAddButton>` to enforce variant selection and stock/discount rules, and updated product thumbnails to `bg-[#FBF7F1] p-3 border-b border-stone-100` with `object-contain` so product labels are uncropped.
  3. **Cropped Bottle Typography in Admin Products & PDP Cards (`app/admin/products/page.tsx`, `app/products/[slug]/ProductPageClient.tsx`)**: Updated `/admin/products` grid cards plus PDP **Frequently Bought Together** and **Recently Viewed** cards from `object-cover` to `#FBF7F1` framed `object-contain`.
  4. **Footer Bottom Whitespace (`components/Footer.tsx`)**: Tightened vertical spacing (`pt-10 md:pt-12 pb-16 md:pb-6`, `mt-8 md:mt-10 pt-5`) to balance the desktop copyright row while keeping mobile clearance above the floating WhatsApp widget.
- **Verification**: Re-ran `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run build` (`.next/standalone` = `158M`), `npm run seed`, `npm run test:smoke`, `npm run test:auth-flow`, `npm run test:e2e`, `npm run test:prod` (2,000+ scale benchmark), `npm run test:video` (8 viewports / 24 checks), and visual screenshot verification on `http://127.0.0.1:3000` — ALL PASSED.

## Hero Full-Clarity Fix, Local Demo Video Reels & Final Audit Verification (`2026-12-25`)
- **Status**: Complete & Verified Locally (Not Pushed to Remote/Production)
- **Key Changes**:
  1. **Un-Faded Hero Photography & Admin Contrast Preview (`lib/homepage-sections.ts`, `components/HeroSlider.tsx`, `app/admin/homepage/page.tsx`)**: Added optional `textBackdrop?: 'none' | 'soft'` defaulting to `'none'` so clear campaign imagery never gets dimmed or washed out by an `inset-0` overlay; added per-slide `Text Contrast Treatment` selector and `Live Hero Slide Preview` card in `/admin/homepage`.
  2. **Cache-Poisoning Guard & Mobile Card Badge Polish (`app/page.tsx`, `app/shop/ShopClient.tsx`)**: Moved `try/catch` outside `unstable_cache` in `getSafeHeroSlides()` so transient build/DB failures never cache an empty hero list for 300s; tightened corner badge padding on compact product cards.
  3. **Isolated Local-Only Sample Video Reels (`scripts/generate-local-demo-videos.swift`, `scripts/seed-local-demo-videos.ts`, `.gitignore`, `package.json`)**: Generated 5 vertical `720x1280` H.264 `.mp4` sample reels and `.jpg` posters under `.gitignore`d `public/demo-videos/` from Luxe Moon packaging assets; added strict local-DB & non-production guard in `seed:demo-videos` so sample reels never touch remote/prod DB (`prisma/seed.ts` stays clean).
  4. **Admin Video Table Fit & E2E Robustness (`app/admin/videos/AdminVideosClient.tsx`, `tests/shoppable-video.test.ts`, `tests/shoppable-video-e2e.mjs`)**: Compacted desktop table spacing so all 6 columns (`Actions` + Delete icon) fit inside `1440px` without right clipping; added `textBackdrop` unit tests and modal/tab scoping for populated video tables.
  5. **Audit & Verification Documentation**: Added `COMPLETE_AUDIT_REPORT.md`, `UI_UX_ISSUES.md`, `FUNCTIONALITY_GAP_REPORT.md`, `PERFORMANCE_AUDIT.md`, `SECURITY_AUDIT.md`, `IMPLEMENTATION_PLAN.md`, and `VISUAL_REGRESSION_REPORT.md`.
- **Verification**: Re-ran `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run build`, `npm run seed`, `npm run seed:demo-videos`, `npm run test:smoke`, `npm run test:auth-flow`, `npm run test:e2e`, `npm run test:prod`, and `npm run test:video` (8 viewports / 24 checks) against `http://127.0.0.1:3000` — ALL PASSED.
