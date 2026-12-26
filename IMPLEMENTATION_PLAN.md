# Prioritized Remediation Plan — Luxe Moon Nepal

**Branch:** `luxemoonNepal`  
**Execution Principle:** Incremental fixes preserving all existing working workflows, Nepal localization, schema contracts, and AWS Amplify standalone bundle ceilings.

---

## Executed Phase Matrix

| Phase | Target Fixes | Verification Gate | Outcome |
|---|---|---|---|
| **Phase 1: Security & Concurrency (P0/P1)** | `app/login/page.tsx`, `app/signup/page.tsx` loading recovery + `<Suspense>`; `lib/settings-server.ts` cache safety; lock-order standardization across `/api/orders`, `/cancel`, `actions.ts`; `executeOrderStatusUpdate` atomic rollback; CSRF `assertSameOrigin` on 6 endpoints; SVG script guard; `rate-limit.ts` timezone verification + IP validation; `coupons/validate` bounds; `media-cleanup.ts` reference coverage | `tsc`, `lint`, `test:unit`, Playwright CSRF + `/login` unlock, `test:prod` 429 check | **Completed & Verified** |
| **Phase 2: Storefront Functionality & UX (P1/P2)** | Checkout zone sync & empty-cart UI & province/district inline error; `WhatsAppQuickOrderModal` dynamic ETA & breakdown; `MobileMenuDrawer` + `Navbar` `768px–1023px` tablet breakpoint & `/checkout` sticky bar hide; `CheckoutSummary` duplicate validate fix; `ProductPageClient` in-stock default + `variants: true` on related products; `Providers` `stock: 0` clamp & wishlist error sync; `WishlistPage` count/retry; `AccountPage` `<Suspense>` + Buy Again + receipt + retry; `Footer` hydration year | `test:e2e`, `test:prod`, `test:video`, `pub_1440_empty_checkout_fixed.png` | **Completed & Verified** |
| **Phase 3: Admin Panel Integrity & Mobile UI (P1/P2)** | `ProductCsvModal` + `importProductsCsv` preserve omitted `originalPrice`/`expiryDate` & restore `isDeleted`; `admin/homepage` local `datetime-local` timezone fix; `AdminVideosClient` respect `"Publish on Storefront"`; `AdminOrderTable` `paymentProofUrl` sanitization & refund `0` handling; `AdminTransformationsClient` magic bytes + modal safety + remove unsigned `max_file_size`; mobile table `min-w` & touch actions across admin tables; `/category/[slug]` revalidation | `tsc`, `lint`, `test:video`, 64-pair route sweep | **Completed & Verified** |

---

## Optional Future Backlog (Non-Blocking)
1. Enforced Cloudinary Upload Presets (for server-enforced direct upload byte/duration ceilings inside Cloudinary).
2. Scheduled dependency upgrade PR (`npm audit fix` for dev/transitive packages) with staging smoke verification.
3. Multi-select bulk UI toolbar in `app/admin/products/page.tsx` wired to existing `bulkUpdateProducts` action.
4. Optional `Categories` / `Products` pre-selected label hydration inside `ProductSearchPicker` (`app/admin/homepage/page.tsx`, `AdminCouponsClient.tsx`).
