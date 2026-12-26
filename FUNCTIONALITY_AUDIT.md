# Functionality Audit — Luxe Moon Nepal

**Scope:** All customer storefront journeys and all administrative dashboard operations verified against source code and automated Playwright/API suites.

---

## 1. Functionality Inventory & Verification Matrix

| Workflow | Status After Audit | Verification Basis |
|---|---|---|
| Homepage Hero Carousel (full-bleed, BUY NOW CTA, mobile image) | **Verified Working** | `HeroSlider.tsx` + 8-viewport `test:video` audit |
| Homepage Community Video & Photo Carousel (play/pause, mute, center focus, cart) | **Fixed & Verified** | Fixed variant modal flow; `test:video` E2E + `1440px`/`390px` visual check |
| Shop Search, Filters, Sorting & Pagination | **Verified Working** | Multi-token search + price bounds + `SortDropdown` tested (`test:e2e`, `/shop` `6ms`) |
| Product Detail Page (gallery, variants, FBT, reviews, stock alerts) | **Fixed & Verified** | Added `variants: true` to related/FBT query; in-stock variant default; CSRF on stock-alerts |
| Cart Drawer & `LocationContext` (Inside vs Outside Valley) | **Fixed & Verified** | Fixed `updateQuantity` `stock: 0` clamp; synchronized Checkout & WhatsApp modal zone defaults |
| Checkout (COD, QR Pay, Coupons, Nepal 7 provinces/77 districts) | **Fixed & Verified** | Empty cart card, double coupon-validate fix, province/district error UI; `test:e2e` + `test:prod` pass |
| Express WhatsApp Quick Order Modal | **Fixed & Verified** | Dynamic delivery ETA from `SiteConfig`, COD/tax line visibility, initial zone sync; `test:e2e` pass |
| Customer Auth (`/login`, `/signup`, `/forgot-password`, `/account`) | **Fixed & Verified** | Fixed permanent loading-lock on failed submit; `<Suspense>` wrappers; Buy Again variant guard; `test:auth-flow` |
| Order Tracking (`/track-order`) & Confirmation (`/order-confirmation/[id]`) | **Verified Working** | Tested in `test:e2e` & `test:prod` |
| Wishlist (`/wishlist` + DB sync) | **Fixed & Verified** | Accurate header count, error/retry UI, fixed `variants` overwrite in `/api/products?ids=...`, rollback dead IDs |
| Admin Auth (`/admin/login`) & RBAC Isolation | **Verified Working** | Customer JWT rejected with `401`/`307` on admin routes (`test:e2e`, `test:prod`) |
| Admin Command Center (`/admin`, orders, manual orders, CSV export) | **Fixed & Verified** | Atomic status guard rollback, `paymentProofUrl` sanitization, refund `0` handling, 2,000+ scale benchmark |
| Admin Video Showcase (`/admin/videos`) | **Fixed & Verified** | `"Publish on Storefront"` checkbox honored on save/publish; `test:video` Steps 1–8 pass |
| Admin Homepage (`/admin/homepage`) | **Fixed & Verified** | Local timezone preserved in `datetime-local` schedule inputs; default campaign banners hidden (`isVisible: false`) |
| Admin Products, CSV Import, Inventory, Categories, Coupons, Reviews, Messages, Settings | **Fixed & Verified** | CSV preserves omitted `originalPrice`/`expiryDate`; `/category/[slug]` revalidated; review `try/catch`; Transformation upload fixed |

---

## 2. Known Secondary Limitations (Non-Blocking)

- `EN` / `ने` toggle translates Client Components (`Navbar`, `Footer`, `CartDrawer`, `Checkout`) immediately, while static ISR Server Components (`/`, `/about`) remain English by design to preserve CloudFront CDN edge caching (`s-maxage=60`).
- `ProductSearchPicker` displays truncated CUIDs until searched when pre-populated with raw IDs in edit screens (`bundleItemIds`, coupon scoping).
- `bulkUpdateProducts` Server Action exists in `app/admin/actions.ts`, while `app/admin/products/page.tsx` does not yet render row multi-select checkboxes.
