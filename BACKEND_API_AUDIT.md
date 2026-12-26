# Backend & API Audit — Luxe Moon Nepal

**Scope:** All `35` route handlers under `app/api/**`, Server Actions (`app/admin/actions.ts`), and core backend modules under `lib/**`.

---

## 1. Critical & High Fixes Implemented

1. **Deadlock-Free Global Lock Ordering (`app/api/orders/route.ts`, `app/api/user/orders/[id]/cancel/route.ts`, `app/admin/actions.ts`):**
   - Previously, `POST /api/orders` locked `Coupon` before `Product ... FOR UPDATE`, while customer cancellation and `executeOrderStatusUpdate()` locked `Product` before `Coupon`.
   - Standardized lock ordering across all order transactions (`Order` -> sorted `Product ... FOR UPDATE` -> `Coupon` lock/update).
2. **Transaction Rollback & Capacity Guards (`app/admin/actions.ts`):**
   - `executeOrderStatusUpdate()` now applies `tx.order.updateMany` with `status: order.status` concurrency guard **first** and throws `CONCURRENT_ORDER_UPDATE` or `COUPON_CAPACITY_EXCEEDED` instead of returning `{ error }` inside `$transaction`.
   - Increments/decrements `Product.totalOrdersCount` consistently on customer cancellation and admin status release/reactivation.
3. **Cache Poisoning Prevention (`lib/settings-server.ts`):**
   - `_getSiteConfigReadOnly()` and `_getPublicLayoutConfigReadOnly()` now let database errors propagate so `unstable_cache` (`revalidate: 300`) never caches fallback defaults (`DEFAULT_SITE_CONFIG`); safe fallback happens only in `getSiteConfig()` / `getPublicLayoutConfig()` outside `unstable_cache`.
4. **CSRF & Origin Enforcement:**
   - Added `assertSameOrigin(req)` to `POST /api/admin/logout`, `/api/auth/logout`, `/api/auth/register`, `/api/auth/forgot-password`, `/api/auth/reset-password`, and `/api/stock-alerts`. Verified `403` responses against cross-origin `Origin: https://evil.example.com`.
5. **Input Bounds, Coupon Semantics & Bundle Safety:**
   - Capped `OrderSchema.items` (`.max(50)`), `phone` (`.max(24)`), trimmed `email`, and bounded `ValidateCouponSchema.itemIds` (`.max(50)`).
   - Fixed `perUserLimit === 0` bypass (`perUserLimit >= 0`) in `/api/orders` and `/api/coupons/validate`.
   - Blocked inactive or draft bundle components (`!locked.isActive || locked.isDraft`) during checkout stock locking.
   - Tightened guest idempotency replay ownership in `/api/orders/route.ts` with `(userSession && existingOrder.userId === userSession.userId) || (!existingOrder.userId && existingOrder.phone === normalizedPhone && (!existingOrder.ipAddress || existingOrder.ipAddress === ip))`.
   - Fixed `/api/products` `page <= 1000`, `minPrice`/`maxPrice <= 10_000_000`, and preserved normalized `variants` when `idsParam` is passed.

---

## 2. Residual Backend Notes

- `app/api/upload/route.ts` signs `{ timestamp, folder, allowed_formats }`; direct-to-Cloudinary file size (`max_bytes`) and duration limits are validated client-side unless enforced via a signed Cloudinary Upload Preset on your Cloudinary account.
- Expired product-level discounts where DB `priceInside` was already reduced remain subject to `calculateDiscountedPrice()` logic in `lib/settings.ts` (keep DB sale prices accurate or restore `priceInside` when ending a product promotion).
