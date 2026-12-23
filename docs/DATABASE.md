# Database Architecture & Schema (`docs/DATABASE.md`)

Luxe Moon uses **PostgreSQL 16** accessed exclusively through **Prisma ORM `6.3.0`** (`prisma/schema.prisma`).

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    Category ||--o{ Product : categorizes
    Product ||--o{ OrderItem : ordered_in
    Product ||--o{ Review : reviewed_in
    Product ||--o{ Transformation : featured_in
    Product ||--o{ InventoryLog : tracks_stock
    Product ||--o{ StockAlert : restock_alerts
    Product ||--o{ WishlistItem : saved_in
    User ||--o{ Address : owns
    User ||--o{ Order : places
    User ||--o{ WishlistItem : saves
    Order ||--|{ OrderItem : contains
    Order ||--o{ NotificationLog : logs
    Order ||--o{ InventoryLog : causes
    Coupon ||--o{ Order : discounts
```

*(Standalone singleton/operational tables: `SiteConfig`, `HomepageContent`, `NotificationTemplate`, `BlockedCustomer`, `LoginAttempt`, `ContactMessage`, `AdminAuditLog`.)*

---

## 2. Enums

| Enum | Values |
|---|---|
| `OrderStatus` | `PENDING`, `CONFIRMED`, `SHIPPED`, `DELIVERED`, `RETURN_REQUESTED`, `RETURNED`, `CANCELLED`, `REFUNDED` |
| `OrderSource` | `WEB`, `WHATSAPP`, `ADMIN_MANUAL` |
| `PaymentMethod` | `COD`, `QR_FONEPAY`, `QR_ESEWA` |
| `PaymentVerificationStatus` | `UNPAID`, `PROOF_SUBMITTED`, `MANUAL_VERIFIED`, `PROVIDER_CONFIRMED` |
| `DiscountType` | `PERCENTAGE`, `FIXED` |

---

## 3. Tables, Constraints & Indexes (20 Models)

### 1. `Category`
- **Columns**: `id` (cuid PK), `slug` (unique), `name`, `description` (Text?), `imageUrl`, `isActive` (bool, default true), `isArchived` (bool, default false), `deletedAt` (DateTime?), `createdAt`, `updatedAt`.
- **Indexes**: `[isActive]`, `[isArchived]`, `[isActive, isArchived, deletedAt]`.

### 2. `Product`
- **Columns**: `id` (cuid PK), `slug` (unique), `name`, `description` (Text), `benefits` (Text?), `priceInside` (`Decimal(14,2)`), `priceOutside` (`Decimal(14,2)`), `originalPrice` (`Decimal(14,2)?`), `stock` (Int), `sku` (`String? @unique`), `expiryDate` (`DateTime?`), `categoryId` (FK -> `Category.id`), `images` (`String[]`), `features` (`String[]`), `discountPercent`, `discountStart`, `discountEnd`, `isFeatured`, `isNew`, `isBestSeller`, `totalOrdersCount`, `metaTitle`, `metaDescription`, `isBundle`, `bundleItemIds` (`String[]`), `isDeleted`, `deletedAt`, `isActive`, `isArchived`, `isDraft`, `howToUse` (Text?), `keyIngredients` (Text?), `ingredients` (Text?), `safetyCompliance` (Text?), `netWeight`, `variants` (`Json? @default("[]")`), `faqs` (`Json? @default("[]")`), `createdAt`, `updatedAt`.
- **Indexes**: `[categoryId]`, `[isFeatured]`, `[isNew]`, `[isBestSeller]`, `[isDeleted]`, `[isActive]`, `[isArchived]`, `[isActive, isArchived, isDraft, createdAt]`, `[isActive, isArchived, isDraft, isFeatured, createdAt]`, `[isActive, isArchived, isDraft, totalOrdersCount, createdAt]`, `[categoryId, isActive, isArchived, isDraft, stock]`, `[stock]`, `[expiryDate]`, `[updatedAt]`, `[name]`.

### 3. `User`
- **Columns**: `id` (cuid PK), `name`, `email` (unique), `phone`, `password` (bcrypt hash), `passwordUpdatedAt` (`DateTime?`), `isActive` (default true), `createdAt`, `updatedAt`.
- **Indexes**: `[email]`, `[phone]`, `[name]`, `[createdAt]`.

### 4. `WishlistItem`
- **Columns**: `id` (cuid PK), `userId` (FK -> `User.id` ON DELETE CASCADE), `productId` (FK -> `Product.id` ON DELETE CASCADE), `createdAt`.
- **Constraints & Indexes**: `@@unique([userId, productId])`, `@@index([userId, createdAt])`.

### 5. `Address`
- **Columns**: `id` (cuid PK), `userId` (FK -> `User.id` ON DELETE CASCADE), `label`, `fullName`, `phone`, `province`, `district`, `city`, `address`, `landmark`, `isDefault`, `createdAt`, `updatedAt`.
- **Indexes**: `[userId]`.

### 6. `Order`
- **Columns**: `id` (cuid PK), `customerName`, `email`, `phone`, `province`, `district`, `address`, `landmark`, `notes` (Text?), `isInsideValley` (bool), `status` (`OrderStatus`, default `PENDING`), `rejectionReason`, `trackingNumber`, `courierName`, `adminNotes` (Text?), `userId` (FK -> `User.id` ON DELETE SET NULL), `ipAddress`, `orderSource` (`OrderSource`, default `WEB`), `paymentMethod` (`PaymentMethod`, default `COD`), `paymentReference`, `paymentProofUrl`, `paymentReceived` (bool), `paymentVerificationStatus` (`PaymentVerificationStatus`, default `UNPAID`), `paymentVerifiedAt` (`DateTime?`), `paymentVerifiedBy` (`String?`), `subtotal` (`Decimal(14,2)`), `deliveryFee` (`Decimal(14,2)`), `taxAmount` (`Decimal(14,2)`), `total` (`Decimal(14,2)`), `couponId` (FK -> `Coupon.id` ON DELETE SET NULL), `couponCode`, `couponDiscount` (`Decimal(14,2)?`), `returnReason`, `refundAmount` (`Decimal(14,2)?`), `refundedAt`, `idempotencyKey` (`String? @unique`), `createdAt`, `updatedAt`.
- **Indexes**: `[status]`, `[phone]`, `[createdAt]`, `[couponId]`, `[status, createdAt]`, `[customerName]`, `[userId]`, `[ipAddress, createdAt]`, `[orderSource, createdAt]`, `[paymentMethod]`, `[status, orderSource, createdAt]`, `[paymentReceived, createdAt]`, `[paymentVerificationStatus, createdAt]`, `[isInsideValley, createdAt]`.

### 7. `OrderItem`
- **Columns**: `id` (cuid PK), `orderId` (FK -> `Order.id` ON DELETE CASCADE), `productId` (FK -> `Product.id` ON DELETE RESTRICT), `quantity` (Int), `price` (`Decimal(14,2)`), `variantLabel` (`String?`).

### 8. `InventoryLog`
- **Columns**: `id` (cuid PK), `productId` (FK -> `Product.id` ON DELETE CASCADE), `orderId` (FK -> `Order.id` ON DELETE SET NULL), `delta` (Int), `previousStock` (Int), `newStock` (Int), `reason` (String), `note`, `actorEmail`, `createdAt`.
- **Indexes**: `[productId, createdAt]`, `[orderId]`, `[reason, createdAt]`, `[createdAt]`.

### 9. `Review`
- **Columns**: `id` (cuid PK), `userName`, `address`, `rating` (Int), `comment` (Text), `approved` (default true), `verifiedPurchase`, `isFeatured`, `isHidden`, `isVerified`, `sortOrder`, `ipAddress`, `productId` (FK -> `Product.id` ON DELETE CASCADE), `mediaUrls` (`String[]`), `createdAt`.
- **Indexes**: `[productId]`, `[approved]`, `[isFeatured]`, `[isHidden]`, `[ipAddress, createdAt]`, `[productId, approved, isHidden, createdAt]`, `[approved, isHidden, createdAt]`.

### 10. `Transformation`
- **Columns**: `id` (cuid PK), `customerName`, `story` (Text), `beforeImage`, `afterImage`, `isFeatured`, `sortOrder`, `productId` (FK -> `Product.id` ON DELETE CASCADE), `createdAt`.
- **Indexes**: `[productId]`, `[isFeatured]`, `[productId, createdAt]`.

### 11. `Coupon`
- **Columns**: `id` (cuid PK), `code` (unique), `description`, `discountType` (`DiscountType`), `discountValue` (`Decimal(14,2)`), `appliesToAll`, `applicableProductIds` (`String[]`), `applicableCategoryIds` (`String[]`), `startsAt`, `expiresAt`, `minOrderAmount` (`Decimal(14,2)?`), `maxDiscountAmount` (`Decimal(14,2)?`), `usageLimit` (Int?), `usageCount` (Int), `perUserLimit` (Int? default 1), `isActive`, `isArchived`, `deletedAt`, `createdAt`, `updatedAt`.
- **Indexes**: `[code]`, `[isActive]`, `[expiresAt]`, `[isActive, expiresAt, createdAt]`.

### 12. `NotificationLog`
- **Columns**: `id` (cuid PK), `orderId` (FK -> `Order.id` ON DELETE CASCADE), `type`, `status`, `errorMessage` (Text?), `sentAt`.
- **Indexes**: `[orderId]`, `[orderId, sentAt]`.

### 13. `SiteConfig` (Singleton `id = 1`)
- Store identity (`storeName`, `bannerText`, `logoUrl`, `faviconUrl`, `seoTitle`, `seoDescription`), delivery rules (`deliveryChargeInside`, `deliveryChargeOutside`, `freeDeliveryThreshold`, `codFee`, `expressDeliveryEnabled`, `estimatedDeliveryInside`, `estimatedDeliveryOutside`), global discounts (`globalDiscountPercent`, `globalDiscountStart`, `globalDiscountEnd`, `allowStacking`, `festiveSaleEnabled`), contact & Nepal channels (`contactPhone`, `contactEmail`, `contactAddress`, `whatsappNumber`, `whatsappOrderEnabled`, `whatsappTemplates Json?`, social URLs), QR payment (`qrPaymentEnabled`, `qrPaymentTitle`, `qrPaymentImageUrl`, `qrPaymentInstructions`), rich-text policy CMS (`aboutContent`, `privacyContent`, `termsContent`, `refundContent`, `deliveryContent`), notification toggles, `languageToggleEnabled`, `showStockOnProduct`, `currencyCode` (`NPR`/`USD`), `nprConversionRate`, `taxRatePercent`, `taxIncludedInPrice`.

### 14. `HomepageContent` (Singleton `id = 1`)
- JSON content blocks (`heroSlides`, `banners`, `promotionalImages`, `communityReviews`) + `noticeBarEnabled`, `noticeBarStill`, `noticeBarText`, `heritageSubtitle`, `heritageTitle`, `heritageBody`.

### 15–20. Operational & Restock Tables
- **`StockAlert`**: `id`, `productId` (FK -> `Product.id` ON DELETE CASCADE), `email`, `phone`, `notified` (default false), `notifiedAt` (`DateTime?`), `createdAt` — index `[productId, notified]`.
- **`NotificationTemplate`**: `id`, `name` (unique), `subject`, `body` (Text), `isSMS`, `createdAt`, `updatedAt`.
- **`BlockedCustomer`**: `id`, `phone` (unique), `reason`, `createdAt`.
- **`LoginAttempt`**: `id`, `ip`, `scope`, `success`, `createdAt` — composite index `[ip, createdAt]` (used for DB-backed brute-force and API rate limiting across serverless instances).
- **`ContactMessage`**: `id`, `name`, `email`, `phone`, `subject`, `message` (Text), `isResolved`, `createdAt` — indexes `[createdAt]`, `[isResolved]`, `[isResolved, subject, createdAt]`.
- **`AdminAuditLog`**: `id`, `adminEmail`, `action`, `entityType`, `entityId`, `details` (`Json?`), `createdAt` — indexes `[createdAt]`, `[entityType, entityId]`, `[action, createdAt]`, `[adminEmail, createdAt]`.

---

## 4. Transaction Handling, Soft Deletion & Migrations

- **Transactions**: Checkout (`POST /api/orders`), customer self-cancellation (`POST /api/user/orders/[id]/cancel`), manual admin orders (`createAdminOrder`), order status stock transitions (`updateOrderStatus`), and manual stock adjustments (`adjustProductStock`) run inside `prisma.$transaction(async (tx) => ...)`. Sorted `productId` locking prevents deadlocks under concurrent checkouts.
- **Soft Deletion**: `Product`, `Category`, and `Coupon` preserve order/audit referential integrity using `isArchived`, `isDeleted`, and `deletedAt` flags rather than hard deletes when orders reference them (`OrderItem.product` uses `onDelete: Restrict`).
- **Migrations**: Versioned SQL migrations live under `prisma/migrations/`, including `20261213_enterprise_upgrade/migration.sql` (scale composite indexes & `InventoryLog`), `20261217_whatsapp_templates/migration.sql` (`SiteConfig.whatsappTemplates`), and `20261217_nepal_commerce_polish/migration.sql` (`PaymentVerificationStatus`, `Product.expiryDate`, `Order.paymentVerification*`, and `StockAlert`).
- **Backup & Retention**: PostgreSQL logical backups (`pg_dump --format=custom`) recommended daily in production; `LoginAttempt` records can be pruned on a retention window (e.g., 30 days) while preserving `Order`, `InventoryLog`, and `AdminAuditLog` for financial auditability.
