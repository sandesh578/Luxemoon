# API Reference (`docs/API_DOCUMENTATION.md`)

All HTTP API endpoints reside under `app/api/**` and return `Cache-Control: private, no-store` headers. Administrative dashboard mutations are split between REST endpoints and authenticated Server Actions in `app/admin/actions.ts`.

---

## 1. Public Storefront & Health Endpoints

| Method | Route | Auth | Purpose | Query / Body Parameters | Response / Errors |
|---|---|---|---|---|---|
| `GET` | `/api/health` | Public | Health & readiness probe | Optional `?db=1` | `200 { status: "ok", db: "connected" | "skipped", ts }` (`503` if DB unreachable) |
| `GET` | `/api/settings` | Public | Public storefront config | None | `200 PublicSiteConfig` |
| `GET` | `/api/categories` | Public | Active non-deleted categories | None | `200 Category[]` |
| `GET` | `/api/products` | Public (Admin if `includeAll=1`) | Catalog list, paginated grid, or search suggestions | `?paginated=1`, `?page`, `?pageSize` (max 100), `?category`, `?q`, `?sort` (`newest`/`price_asc`/`price_desc`/`bestselling`), `?inStock=1`, `?suggest=1`, `?includeAll=1` | `200` array (legacy) or `{ products, totalCount, page, pageSize, totalPages }` |
| `GET` | `/api/products/[id]` | Public / Admin | Single product detail | Path `id` | `200 Product` / `404` |
| `GET` | `/api/reviews` | Public / Admin | Fetch reviews | `?productId=...`, `?all=1` (admin-gated) | `200 Review[]` |
| `POST` | `/api/reviews` | Public (IP rate-limited) | Submit product review | `{ productId, userName, address?, rating (1-5), comment, mediaUrls? }` (validated via `safeHttpUrl` + `review-validation`) | `200 Review` / `400` / `429` |
| `POST` | `/api/stock-alerts` | Public (IP rate-limited) | Register back-in-stock email or Nepal phone alert | `{ productId, contact }` (`contact` validated as email or `+977`/Nepal mobile format) | `201 { success, id }` / `400` / `404` / `429` |
| `POST` | `/api/contact` | Public (IP rate-limited) | Submit customer support message | `{ name, email?, phone, subject, message }` | `200 ContactMessage` / `400` / `429` |
| `POST` | `/api/coupons/validate` | Public (IP rate-limited) | Validate & preview coupon discount | `{ code, subtotal, phone?, items?: [{ productId, quantity, price }] }` | `200 { valid, code, discountType, discountValue, discountAmount, description }` / `400` / `404` / `429` |
| `POST` | `/api/orders` | Public or Customer (IP rate-limited) | Place order (Web or WhatsApp) | `{ customerName, phone, province, district, address, email?, landmark?, notes?, isInsideValley, paymentMethod, paymentReference?, paymentProofUrl?, orderSource?, couponCode?, idempotencyKey?, website? (honeypot), items: [{ productId, quantity, variantLabel? }] }` | `200/201 Order` (`200` bot decoy on honeypot; `400` validation/stock; `403` blacklisted phone; `429` rate limit) |
| `GET` | `/api/orders/track` | Public | Self-service order tracking | `?orderId=...&phone=...` (matches exact order ID or last-8 suffix + normalized phone digits) | `200 { id, status, createdAt, paymentMethod, paymentReceived, total, subtotal, deliveryFee, taxAmount, courierName, trackingNumber, district, province, items }` / `400` / `404` |

---

## 2. Customer Authentication & Account Endpoints

| Method | Route | Auth | Purpose | Parameters / Body | Response / Errors |
|---|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public (Rate-limited) | Register customer account | `{ name, email, phone?, password (>=8) }` | `200 { user }` + sets HttpOnly `user-session` cookie / `400` / `409` / `429` |
| `POST` | `/api/auth/login` | Public (Rate-limited) | Customer login | `{ email, password }` | `200 { user }` + sets `user-session` / `401` / `403` (disabled) / `429` |
| `POST` | `/api/auth/logout` | Any | Clear customer session | None | `200 { success: true }` |
| `GET` | `/api/auth/session` | Public/Session | Check current customer & admin session flags | None | `200 { authenticated, user, isAdmin }` |
| `POST` | `/api/auth/forgot-password` | Public (Rate-limited) | Request password reset email | `{ email }` | `200 { success: true }` (always non-enumerating when valid format; logs token if Resend unconfigured) / `429` |
| `POST` | `/api/auth/reset-password` | Public | Complete password reset | `{ token, password (>=8) }` (sets `passwordUpdatedAt`) | `200 { success: true }` / `400` |
| `POST` | `/api/auth/change-password` | Customer (`user-session`) | Change password when logged in | `{ currentPassword, newPassword (>=8) }` | `200 { success: true }` (updates `passwordUpdatedAt` & re-issues cookie) / `400` / `401` |
| `GET` | `/api/user/profile` | Customer (`user-session`) | Get authenticated user profile | None | `200 UserProfile` / `401` |
| `PATCH` | `/api/user/profile` | Customer (`user-session`) | Update name & phone | `{ name, phone? }` | `200 UserProfile` / `400` / `401` |
| `GET` / `POST` / `DELETE` | `/api/user/addresses` | Customer (`user-session`) | List / create / delete saved Nepal addresses | `POST`: `{ label?, fullName, phone, province, district, city?, address, landmark?, isDefault? }`; `DELETE`: `?id=...` | `200` / `400` / `401` |
| `GET` | `/api/user/orders` | Customer (`user-session`) | List customer orders | Optional `?page`, `?pageSize` | `200 Order[]` / `401` |
| `POST` | `/api/user/orders/[id]/cancel` | Customer (`user-session`) | Cancel own `PENDING` order & restore stock | `{ reason? }` | `200 { success: true, status: "CANCELLED" }` / `400` / `401` / `404` |
| `GET` / `POST` / `DELETE` | `/api/user/wishlist` | Customer (`user-session`) | Read/add/remove customer wishlist items | `POST`: `{ productId }`; `DELETE`: `?productId=...` | `200` (`201` on `POST`) / `400` / `401` / `404` |

---

## 3. Media Upload Endpoints

| Method | Route | Auth | Purpose | Parameters / Body | Response / Errors |
|---|---|---|---|---|---|
| `POST` | `/api/upload` | Customer (`context=reviews`) or Admin (`products`/`logos`) | Issue signed Cloudinary upload parameters | `{ context: "products" | "reviews" | "logos", assetType: "image" | "video" }` (`svg` forbidden in customer uploads) | `200 { signature, timestamp, apiKey, cloudName, folder, allowedFormats, maxFileSize, resourceType }` / `401` / `429` / `500` |
| `POST` | `/api/upload/delete` | Admin (`session`) | Destroy uploaded Cloudinary asset | `{ publicId, resourceType?: "image" | "video" }` (`publicId` must start with `luxemoon/`) | `200 { success: true }` / `400` / `401` / `500` |

---

## 4. Admin REST Endpoints & Server Actions

### Admin REST Endpoints
| Method | Route | Auth | Purpose | Parameters / Response |
|---|---|---|---|---|
| `POST` | `/api/admin/login` | Public (IP Rate-limited) | Admin sign-in | `{ email, password }` -> sets HttpOnly `session` (`role: 'admin'`) / `401` / `429` |
| `POST` | `/api/admin/logout` | Any | Clear admin `session` cookie | `200 { success: true }` |
| `GET` | `/api/admin/orders` | Admin (`session`) | Paginated, sorted, filtered order feed | `?page`, `?pageSize` (max 100), `?status`, `?source`, `?payment` (`received`/`pending`/`PROOF_SUBMITTED`/method), `?zone`, `?sort`, `?search`, `?startDate`, `?endDate` |
| `GET` | `/api/admin/orders/[id]` | Admin (`session`) | Single order full detail + notifications + stock logs | Path `id` -> `200 OrderDetail` / `404` |
| `GET` | `/api/admin/orders/export` | Admin (`session`) | Streamed CSV export of filtered orders | Same filter params as `/api/admin/orders`; streams `text/csv` in 500-row batches with CWE-1236 neutralization |
| `GET` | `/api/admin/products/export` | Admin (`session`) | Streamed CSV export of catalog products | Optional `?q`, `?status`, `?stock`; streams `text/csv` in 500-row batches |
| `GET` | `/api/admin/inventory/export` | Admin (`session`) | Streamed CSV export of inventory ledger (`InventoryLog`) | Streams `text/csv` in 500-row batches |
| `GET` | `/api/admin/users/export` | Admin (`session`) | Streamed CSV export of registered users (`User`) | Optional `?q`; streams `text/csv` in 500-row batches |
| `GET` | `/api/admin/audit/export` | Admin (`session`) | Streamed CSV export of `AdminAuditLog` | Optional `?q`, `?action`, `?admin`; streams `text/csv` in 500-row batches |
| `POST` / `PATCH` / `DELETE` | `/api/categories`, `/api/categories/[id]` | Admin (`session`) | Create / update / archive-delete categories | Zod-validated category payloads (`401` unauthenticated) |
| `POST` / `PATCH` / `DELETE` | `/api/products`, `/api/products/[id]` | Admin (`session`) | Create / update / soft-delete products | Zod-validated product payloads (`401` unauthenticated) |

### Key Admin Server Actions (`app/admin/actions.ts`, all guarded by `verifyAdmin()` + `recordAdminAuditLog`)
- **Orders**: `updateOrderStatus` (optimistic locking via `updatedAt`, stock restore/reactivation + `InventoryLog`, coupon decrement on cancel, notifications), `saveOrderTracking`, `bulkUpdateOrderStatus`, `togglePaymentReceived` (returns new `updatedAt`), `updateAdminNotes` (returns new `updatedAt`), `createAdminOrder`, `resendNotification`.
- **Products & Inventory**: `createProduct`, `updateProduct`, `softDeleteProduct`, `restoreProduct`, `permanentDeleteProduct`, `adjustProductStock` (transactional stock adjustment + `InventoryLog`), `bulkUpdateProducts`, `importProductsCsv` (batch upsert up to 500 rows), `markStockAlertNotified`.
- **Catalog, Marketing & Operations**: `createCategory`, `updateCategory`, `softDeleteCategory`, `restoreCategory`, `createCoupon`, `updateCoupon`, `toggleCouponActive`, `duplicateCoupon`, `softDeleteCoupon`, `restoreCoupon`, `permanentDeleteCoupon`, `moderateReview`, `bulkModerateReviews`, `toggleMessageResolved`, `bulkUpdateMessages`, `toggleUserActive`, `blockCustomer`, `unblockCustomer`, `saveTransformation`, `deleteTransformation`, `updateSiteConfig` (uses bulk SQL rounding on currency switch instead of N+1 loops), `updateHomepageContent`.

### Noted API Behavior
- `POST /api/orders` intentionally returns `HTTP 200` with a synthetic `bot-*` payload when the hidden `website` honeypot field is filled so automated spam bots do not retry immediately.
- Legacy `GET /api/products` without `?paginated=1` caps results to 100 items to prevent accidental unbounded payloads on external callers.
