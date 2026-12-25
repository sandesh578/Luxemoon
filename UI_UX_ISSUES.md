# Luxe Moon Nepal — UI/UX Issues & Visual Inspection Register

**Date**: 2026-12-25  
**Inspected Viewports**: `1440x900`, `1366x768`, `1280x800`, `1024x768`, `768x1024`, `430x932`, `390x844`, `360x800`

---

## 1. Visual Issues Observed (Screenshot & DOM Verified)

| ID | Screen / Component | Visual Issue Observed | Root Cause | Fix Status / Action |
|---|---|---|---|---|
| UI-01 | `HeroSlider.tsx` (Desktop Slide 2 & Mobile Slide 1) | Translucent gradient overlay (`inset-0 ... via-[#1C120C]/45` and `from-[#FBF7F1]/90 via-[#FBF7F1]/35`) dims/fades parts of clear hero photography (especially bottle pedestals on mobile and box art edge on Slide 2) | Unconditional full-bleed `inset-0` scrim on every slide | **Phase 1**: Default `textBackdrop` to `'none'` (100% un-faded crisp image, clean text-shadow on dark text), and restrict optional `'soft'` backdrop to a compact text-column feather (`max-w-lg`) never touching the product area |
| UI-02 | `CommunitySlider.tsx` (Homepage Showcase) | Without published videos in local DB, fallback slides show cropped static product boxes (`OTOX`, `NO BOTOX`) with zero actual video motion or mute/play verification in visual review | Fallback cards reuse static square packshots inside `aspect-[9/16]` and `ShoppableVideo` has `0` seeded local demo entries | **Phase 2**: Generate 5 clean 9:16 Luxe Moon sample MP4 videos + matching `9:16` posters locally (dev-only `.gitignore`d) so the carousel displays crisp uncropped portrait reels with working playback controls |
| UI-03 | `app/page.tsx` & `app/shop/ShopClient.tsx` | Mobile (`390px`) top-left `Offer`/`NEW` badges sit slightly close to baked-in product packaging titles on tight cards | `p-1` inner margin with absolute badge top-3/top-4 on small cards | **Phase 4**: Refine compact badge sizing (`text-[9px] px-2 py-0.5` on mobile) and generous top card padding (`pt-3`/`p-2`) so studio text stays readable |
| UI-04 | `app/wishlist/page.tsx` (`6bf5ec8`) | `My Wishlist (0)` rendered `0` like lowercase `o`; card images cropped tops | Oldstyle numerals in `Playfair Display`; `object-cover` on `bg-stone-100` | **Fixed in `6bf5ec8`** — added lining numerals (`font-variant-numeric: lining-nums tabular-nums`) in `globals.css` and `#FBF7F1` `object-contain` card framing |
| UI-05 | `app/shop/ShopClient.tsx` & `SortDropdown.tsx` (`6f84015`) | Search input collapsed to magnifying glass icon (`~38px`) next to price/stock/sort pills; `SortDropdown` chevron floated right outside select border | `flex-initial` shrink & `lg:w-auto` on `<select>` inside `flex-1` wrapper | **Fixed in `6f84015`** — rebuilt responsive 2-tier toolbar & fixed `w-full` on `<select>` (`395px` desktop / `328px` mobile search width verified) |
| UI-06 | `components/Footer.tsx`, `admin/products/page.tsx`, `ProductPageClient.tsx` (`6bf5ec8`) | Trailing dark footer space; cropped bottle tops in `/admin/products` & PDP "Frequently Bought Together" | `pb-10` footer bottom & `object-cover` on studio packshots | **Fixed in `6bf5ec8`** — tightened footer padding & switched cards to `#FBF7F1` `object-contain` |
| UI-07 | `app/admin/homepage/page.tsx` | Admin Hero Slide editor lacks live slide preview card and `textBackdrop` toggle | Feature absent in Hero editor UI | **Phase 3**: Add compact live slide preview + `textBackdrop` selector matching `HeroSlider` styling |
