# Visual Regression Report — Luxe Moon Nepal

**Viewports Tested:** `1440×900`, `1366×768`, `1280×800`, `1024×768`, `768×1024`, `430×932`, `390×844`, `360×800`  
**Live Browser Sweep:** `64` public & admin route/viewport checks (`16` public routes + `16` authenticated admin routes at `1440px` and `390px`) plus `24` post-fix checks in `test:video`.

---

## Visual Verification Highlights

1. **Homepage Hero Slider (`1440px`, `390px`):** Full-bleed crisp imagery below header, `#FAF8F5`/`#2E1F15` contrast, centered mobile copy, clear `BUY NOW` CTA, `#campaign-banners` hidden (`0` elements), unblurred transitions.
2. **Loved by the Community Carousel (`1440px`, `390px`):** Outer edge fade (`.lm-track-mask`), card dimming (`opacity-80`), fractional scaling (`scale-[0.9]`), and bottom dark gradient removed; centered card centered accurately on mobile & desktop with symmetric arrow positioning.
3. **Auth Pages (`/login`, `/signup`, `/forgot-password`, `/admin/login`):** Verified visually at `1440×900` and `390×844` — Nano Botox 4-in-1 product showcase aligned cleanly on `/login` & `/signup`; Admin Portal uses dark espresso & gold executive palette with zero pink ambient wash or internal security trivia.
4. **Empty Checkout State (`/checkout`):** Verified visually at `1440×900` (`pub_1440_empty_checkout_fixed.png`) — centered card matching Luxe Moon storefront aesthetic with `Continue Shopping` pill CTA.
5. **Shop, PDP, Contact & Admin Screens:** Uncropped `object-contain` `#FBF7F1` framing on PDP and product cards, bordered Contact inputs, crisp lining numerals, and `0` horizontal overflows (`scrollWidth === innerWidth`) across all `64` initial checks and all `24` post-fix checks.
