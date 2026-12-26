# Reliability & Failure-Handling Audit — Luxe Moon Nepal

**Scope:** Transaction atomicity, concurrency safety, error boundaries, stale cache prevention, rate-limiting fail behavior, and degraded-network recovery.

---

## 1. Failure Scenarios Verified & Hardened

| Scenario | Before Audit | Remediation Verified |
|---|---|---|
| Concurrent checkout (`POST /api/orders`) + customer/admin cancellation sharing Product & Coupon | Lock-order inversion (`Coupon -> Product` vs `Product -> Coupon`) | Global lock order standardized (`Order` -> sorted `Product ... FOR UPDATE` -> `Coupon`) across `orders/route.ts`, `cancel/route.ts`, `actions.ts` |
| Concurrent admin order status race in `executeOrderStatusUpdate()` | `statusGuard` ran at end and returned `{ error }` inside `$transaction`, committing prior stock/coupon mutations | Moved `statusGuard` before stock/coupon mutations and threw `CONCURRENT_ORDER_UPDATE` for full PostgreSQL transaction rollback |
| Reactivating a cancelled order with exhausted coupon `usageLimit` | Silent `updateMany` allowed reactivation past `usageLimit` | Explicitly throws `COUPON_CAPACITY_EXCEEDED` when `incremented.count === 0` |
| Transient PostgreSQL error during `getSiteConfig()` / `getPublicLayoutConfig()` | Swallowed inside `unstable_cache`, caching `DEFAULT_SITE_CONFIG` (0% tax) for 300s | Propagates error inside cached function so failed DB reads never populate cache; safe default applied outside `unstable_cache` |
| Failed login / signup / password reset API response | `return;` skipped `setLoading(false)`, locking submit button until browser reload | Wrapped in `try/finally` recovery; verified via Chromium `/login` wrong-password test |
| Failed fetch on `/wishlist` or `/account` | Swallowed errors -> false `"empty wishlist"` or `"Member since NaN"` | Added explicit error banners + Retry buttons and guarded `profile.createdAt` |
| Unhandled DB errors in Admin Review / SiteConfig actions | Uncaught exceptions | Added structured `try/catch` `{ success: false, error }` responses across review actions |
| Broken community video stream or poster URL | Rendered broken media | `<video>` `onError` displays clean fallback overlay (`Preview unavailable`), verified in `test:video` Step 9 |
| Storefront global crash fallback | `app/error.tsx` & `app/api/health/route.ts` | `/api/health` verified returning `200`; `unstable_cache` protected |
