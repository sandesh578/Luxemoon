# E-Commerce Functionality Audit (`docs/FEATURE_AUDIT.md`)

Complete feature-by-feature audit of the original codebase versus verified current state after audit fixes and enhancements.

---

## 1. Customer-Facing Storefront Audit

| Feature | Original Status | Audited / Current State & Key Details |
|---|---|---|
| Homepage (`/`) | Working (had nested `<main>` accessibility issue & non-configurable notice marquee) | Fixed nested `<main>` landmark; added `HomepageContent.noticeBarStill` toggle; preserves `#F6EFE7` / `#5C3A21` / `#C7782A` Luxe Moon identity |
| Navigation & Menus (`Navbar`) | Working (lacked global product search & wishlist link) | Added debounced live search bar (`?suggest=1`), Wishlist link + badge counter, Track Order link, zero overlapping mobile bottom bars on `/products/[slug]` |
| Product Listing & Categories (`/shop`, `/category/[slug]`) | Loaded full arrays into client state without DB pagination | Converted to **server-side PostgreSQL pagination** (24 items/page), category filter, search query, sort (`newest`, `price_asc`, `price_desc`, `bestselling`), in-stock filter, wishlist heart toggles |
| Product Search & Suggestions | Missing debounced suggestion endpoint | `GET /api/products?suggest=1&q=...` backed by indexed DB queries |
| Product Details & Variants (`/products/[slug]`) | Missing structured SKU variants & accessible UI polish | Added `Product.variants` JSON variant selector (`variantLabel` carried through Cart, `OrderItem`, Checkout, & Print Invoice), FAQ accordion, key ingredients, WhatsApp quick-order modal |
| Product Reviews & Ratings | Working, but media URLs lacked URL scheme validation & review upload was unauthenticated | Enforced `isSafeHttpUrl` (blocks `javascript:`/`data:`), gated `context=reviews` upload to authenticated customers, added `GET /api/reviews` and verification badges |
| Related Products | Working (manual & category fallback) | Preserved with selective column projection and `isDeleted: false` filtering |
| Wishlist (`/wishlist`) | Missing | Implemented `WishlistItem` DB model, `/api/user/wishlist` REST API, `WishlistContext`, and `/wishlist` storefront page |
| Shopping Cart & Persistence | Working (stored variant-less `productId`) | Keyed cart lines by `productId::variantLabel`, enforces live stock clamping (`maxStock`), dual-zone NPR pricing preview, Inside/Outside Valley quick toggle in `CartDrawer`, discounted line-item math |
| Guest & Registered Checkout (`/checkout`) | Stock decrement race condition on concurrent checkout; missing tax & delivery breakdown columns | Fixed atomic `$queryRaw` stock decrement (`WHERE stock >= qty`) sorted by `productId`, saved `subtotal`/`deliveryFee`/`taxAmount`, address autofill from `/api/user/addresses`, Nepal province/district validation |
| Shipping & Tax Calculation | Shipping working; VAT/Tax field missing | Added `SiteConfig.taxRatePercent` & `taxIncludedInPrice`, stored cleanly on `Order.taxAmount` |
| Coupons & Discounts | Missing category/product scoping checks during checkout; no rate limiting on validation | Added `applicableCategoryIds` & `applicableProductIds` validation in `/api/coupons/validate` & `/api/orders`, conditional atomic `usageCount < usageLimit` update, IP rate limiting |
| Payment Processing | Cash on Delivery + Fonepay/eSewa QR + Proof Screenshot URL | Preserved COD, Fonepay QR, eSewa QR + WhatsApp confirmation flow *(Note: no live card/gateway webhook is configured; QR orders verify via `paymentReference`/`paymentProofUrl` and admin reconciliation)* |
| Order Tracking & History | Missing public order tracker & self-service cancel | Implemented `/track-order` (`GET /api/orders/track?orderId=&phone=`), customer `/account` printable receipt, and `POST /api/user/orders/[id]/cancel` (restores stock + `InventoryLog`) |
| Customer Profile & Password | Working profile/forgot-password, missing logged-in password change | Added `/api/auth/change-password` + `/account` UI form; added `passwordUpdatedAt` JWT revocation on reset/change |
| Email & SMS Notifications | Hardcoded admin recipient on status email & missing `NotificationLog` audit trail | Fixed status emails to route to `order.email`, HTML-escaped template variables, posted SparrowSMS token in form body, logged every attempt to `NotificationLog` |

---

## 2. Admin Console Audit (`/admin`)

| Area | Original Status | Audited / Current State & Key Details |
|---|---|---|
| Command Center Dashboard (`/admin`) | Fast KPIs, but `AdminOrderTable` had optimistic lock conflict after payment toggle & `router.refresh()` wiped client filters | Synced `updatedAt` returned by `togglePaymentReceived` & `updateAdminNotes`; guarded `useEffect([initialOrders])` from overwriting active filtered/paginated queries; added date range & multi-facet server filters |
| Order Operations (`AdminOrderTable`) | Had basic Packing Slip print & WhatsApp templates | Added dual printable **Packing Slip** & **Tax Invoice**, standalone **Save Tracking** action, `paymentProofUrl` screenshot link, Return/Refund status workflows (`RETURN_REQUESTED`, `RETURNED`, `REFUNDED`), bulk status updates, cursor-streamed CSV export |
| Manual Order Creation (`/admin/orders/new`) | Loaded full product list into HTML `<select>` (unscalable at 10K products) | Replaced `<select>` with debounced server-searching `ProductSearchPicker`; added bundle component stock decrement & `InventoryLog` |
| Product & Variant Management (`/admin/products`) | Loaded full catalogs in pickers; `createProduct`/`updateProduct` had pricing bug & unindexed pagination | Converted to DB pagination (`25/page`), added `Product.variants` editor, `ProductSearchPicker` for bundles, `bulkUpdateProducts`, soft-archive & restore, SEO fields (`metaTitle`, `metaDescription`) |
| Inventory Management (`/admin/inventory`) | Missing dedicated view & movement ledger | Built `/admin/inventory` with stock levels, low-stock alerts (`stock <= 5`), `adjustProductStock` modal, and 10K-paginated `InventoryLog` audit ledger + `/api/admin/inventory/export` CSV |
| Customer & Blacklist Management (`/admin/users`, `/admin/customers`) | Missing active/suspend toggle & user CSV export | Added `toggleUserActive` (suspends user + invalidates session), DB search/pagination, detail view `/admin/users/[id]`, CSV export (`/api/admin/users/export`), phone blacklist enforcement (`403` at checkout) |
| Coupons, Categories, Reviews, Messages, Transformations | Several pages lacked pagination, search, bulk moderation, or category scoping | Added server pagination + search (`coupons`, `reviews`, `messages`), category/product coupon scoping (`ProductSearchPicker`), bulk review & message moderation, Zod schema validation |
| Audit Trail (`/admin/audit`) | Hardcoded `take: 100` (could not browse >100 events) | Converted to DB-paginated, searchable, action-filtered view handling 10,000+ rows + cursor-streamed CSV export (`/api/admin/audit/export`) |
| Settings & CMS (`/admin/settings`, `/admin/homepage`) | N+1 loop on currency switch | Replaced currency conversion loop with single bulk SQL `UPDATE`, added tax controls, real `Sign Out Admin` endpoint (`/api/admin/logout`), preserved Rich Text sanitization |

---

## 3. Known Deferred / Out-of-Scope Items
- **Automated Payment Gateway Webhooks (Khalti / eSewa OAuth Server-to-Server)**: Checkout supports QR codes + transaction reference + screenshot proof; real-time automated eSewa/Khalti API callback verification was not present originally and requires merchant API keys if added later.
- **CSV Bulk Product Import UI**: Admin supports bulk price/status/stock updates (`bulkUpdateProducts`) and manual/API product creation, as well as streamed exports (`orders`, `inventory`, `users`, `audit`); CSV bulk *upload* parser UI is not yet added.
- **Automated Background Job Queue (BullMQ/SQS)**: Emails/SMS run as best-effort async promises with `NotificationLog` persistence and manual `resendNotification` retry rather than a separate worker daemon, keeping AWS Amplify deployment free of Redis/worker infrastructure.
