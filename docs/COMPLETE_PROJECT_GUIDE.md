# Luxe Moon Nepal — Complete End-to-End Project Documentation & Engineering Guide

> **Master Reference Document** covering business purpose, complete feature inventory, storefront & admin end-to-end user journeys, configurable WhatsApp commerce engine, full technical architecture, database schema (20 models, 5 enums), REST APIs (35 route handlers) & Server Actions, security controls, 10,000+ dataset scalability & concurrency load metrics, responsive/image engineering, automated testing, and AWS Amplify production deployment.

---

## 1. Project Purpose & Business Domain

**Luxe Moon Nepal** (`luxe-moon-next`) is a full-stack e-commerce platform and operations console built on top of the international `Luxe Moon` (`aws-amplify` `3b8d652`) foundation, engineered specifically for the **Nepal beauty & salon-grade haircare market** (`Nano Botox 4-in-1` Biotin + Keratin shampoo, mask, serum, and 3-step combo kit).

### Core Objectives Solved
1. **Nepal-Native Commerce Localization**:
   - **Dual-Zone Delivery Pricing**: Distinct per-product `priceInside` (Kathmandu Valley) and `priceOutside` (outside-valley / all 77 Nepal districts), automatic zone detection when selecting any Nepal district (`Kathmandu`, `Lalitpur`, `Bhaktapur` vs. outside regions across all 7 provinces), free-delivery threshold (`freeDeliveryThreshold`), COD fees, and estimated delivery windows.
   - **Dual Currency Support**: Instant admin switching between `NPR` and `USD` (`nprConversionRate`), executed atomically across thousands of products and coupons in a single SQL transaction.
   - **Nepal Payment Workflows**: **Cash on Delivery (COD)** alongside zero-fee **Fonepay / eSewa / Khalti QR** payments supporting merchant QR display, transaction reference capture (`paymentReference`), and uploaded screenshot proof (`paymentProofUrl`).
   - **WhatsApp-First Order & Support Funnel**: 1-tap instant WhatsApp ordering, post-checkout WhatsApp confirmation links, floating WhatsApp concierge topics, 1-click admin WhatsApp outreach templates, and an **Admin WhatsApp Message Formats Studio** allowing admins to customize all **12 WhatsApp templates** visually with live preview and dynamic tokens.
2. **Enterprise Operations Console (`/admin`)**:
   - High-speed management console capable of handling **10,000+ products, 10,000+ orders, 10,000+ customers, 10,000+ inventory movements, and 10,000+ audit records** via database-level pagination, debounced server search, composite PostgreSQL indexes, and cursor-streamed CSV exports.
3. **Production Reliability & Security**:
   - Strictly isolated customer vs. admin JWT authentication cookies (`user-session` vs. `session`), database-backed sliding-window IP rate limiting, deterministic row-locked atomic inventory deductions (`WHERE stock >= qty`), duplicate webhook/order prevention (`idempotencyKey`), CWE-1236 CSV formula neutralization, DOMPurify HTML sanitization, and full administrative audit logging.

---

## 2. Technology Stack (Verified from `package.json`)

| Category | Package / Technology | Version | Role in System |
|---|---|---|---|
| **Core Framework** | Next.js (App Router, `output: "standalone"`) | `15.5.29` | Server Components (SSR/SSG/ISR), dynamic Admin pages, REST Route Handlers, Server Actions |
| **UI Runtime** | React & React DOM | `19.2.1` | Interactive storefronts, Context providers, admin workflows |
| **Language** | TypeScript | `5.3.3` | Strict end-to-end static typing |
| **Database & ORM** | PostgreSQL 16 + Prisma (`prisma` / `@prisma/client`) | `6.3.0` | Relational persistence, atomic `$transaction` + `$queryRaw` locks, cursor streaming |
| **Styling & Design** | Tailwind CSS, `@tailwindcss/typography`, `lucide-react`, `framer-motion`, `sonner` | `3.4.1`, `0.5.19`, `0.575.0`, `12.38.0`, `2.0.7` | Warm cream `#F6EFE7` / espresso `#5C3A21` storefront + charcoal `#1C1917` admin theme |
| **Auth & Security** | `jose` (HS256 Edge + Node JWT), `bcryptjs`, `zod`, `isomorphic-dompurify` | `5.2.0`, `3.0.3`, `3.22.4`, `3.0.0` | Stateless signed cookies, DB session revocation, password hashing, input validation, XSS sanitization |
| **Media & Rich Text** | `cloudinary`, `next-cloudinary`, `react-dropzone`, `sharp`, `@tiptap/react` | `2.9.0`, `6.17.5`, `15.0.0`, `0.34.5`, `3.20.0` | Signed direct-to-Cloudinary uploads, responsive WebP/AVIF resizing, WYSIWYG CMS editor |
| **Notifications** | `resend` + SparrowSMS REST API | `3.1.0` | Transactional customer emails (`order.email`) & Nepal SMS alerts with `NotificationLog` |
| **QA & Load Tools** | `playwright-core`, `ts-node`, Node `assert/strict` | `1.65.1`, `10.9.2` | Unit tests, auth smoke, headless Chromium E2E, 10K data seed & 500-user load tester |
| **Deployment** | AWS Amplify + CloudFront (`amplify.yml`, `next.config.ts`) | — | Standalone SSR compute + edge HTML ISR caching |

---

## 3. Complete Feature Inventory & End-to-End Workflows

### A. Customer Storefront Features (`20` Pages)

1. **Homepage (`/`)**:
   - Server-rendered Hero Slider (`HeroSlider.tsx`: responsive `360px` mobile height -> `aspect-video` laptop stage, mobile scrim contrast, multi-slide dots & arrows, priority LCP preloading).
   - Trust strip (`Cash on Delivery • 1-2 days Valley`, `Instant WhatsApp Ordering`, authentic guarantee).
   - Brand Heritage block (editable via Admin CMS + sanitized HTML).
   - 3-Step Nanoplastia Showcase with `Step 1/2/3` badges, discount badges, and quick-add buttons.
   - Featured Products & New Arrivals grids (`grid-cols-2 lg:grid-cols-4`, `quality={85}`), Campaign Banners, Community Video/Photo Transformations Slider (`CommunitySlider.tsx`), Nepal Concierge CTA block (reading configurable `conciergeHeroOrder` WhatsApp template), and Values Grid.
2. **Product Discovery & Catalog (`/shop`, `/category/[slug]`, `Navbar`)**:
   - Global **Navbar Live Search Bar** with debounced suggestions (`GET /api/products?suggest=1&q=...`).
   - `/shop` & `/category/[slug]` backed by **server-side PostgreSQL pagination (`24` products/page)**, category filter pills, text search (`name`, `slug`, `sku`), sort (`newest`, `price_asc`, `price_desc`, `bestselling`), and `In Stock Only` filter.
   - Instant Wishlist heart toggles synced with server (`/api/user/wishlist`) for signed-in users.
3. **Product Detail Experience (`/products/[slug]`)**:
   - High-resolution image gallery (`quality={85}`) + thumbnail switcher + embedded video support.
   - **Product Variants** (`Product.variants` JSON): Selectable variants (`name`, optional `priceInside`, `priceOutside`, `sku`, `stock`) passed accurately through Cart -> Checkout -> OrderItem -> Admin Print Invoice.
   - Dynamic Inside/Outside Valley NPR pricing display, active discount badges, optional stock badge (`showStockOnProduct`), tabbed descriptions (`Benefits`, `Ingredients`, `How to Use`, `Who Its For`, `FAQ`), Before/After transformations, verified customer reviews (`ProductReviewsSection.tsx`), and sticky mobile `ADD • Price` + `WhatsApp` CTA bar.
   - **"Ask on WhatsApp"** & **"Order Instantly on WhatsApp"** modal (`WhatsAppQuickOrderModal.tsx`) using customizable `productInquiry` & `orderSlip` templates.
4. **Shopping Cart (`CartDrawer.tsx`) & Checkout (`/checkout`)**:
   - Cart keyed by `${productId}::${variantLabel || ''}`, clamped automatically against live stock bounds (`maxStock`), showing Inside/Outside Valley zone toggle and discounted line totals.
   - **Checkout (`/checkout`)**:
     - Saved address autofill for authenticated customers (`/api/user/addresses`).
     - Cascading Nepal **7 Provinces -> 77 Districts** validation (`lib/region-data.ts`).
     - Live subtotal, coupon discount preview (`POST /api/coupons/validate`), delivery fee (with free-delivery threshold), optional tax/VAT breakdown (`taxRatePercent`, `taxIncludedInPrice`), and COD / Fonepay QR / eSewa QR payment options + screenshot uploader.
     - Sends unique `idempotencyKey` and hidden anti-spam honeypot `website`.
5. **Order Confirmation (`/order-confirmation/[id]`) & Self-Service Order Tracking (`/track-order`)**:
   - Shows confirmed summary, Nepal time timestamps (`Asia/Kathmandu`), printable view, and 1-tap **"Confirm via WhatsApp"** deep link formatted by the admin's `orderSlip` template.
   - Public `/track-order` matches exact Order ID (or 8-char reference suffix) + normalized phone number via `GET /api/orders/track` to show status timeline, courier, tracking ID, and payment state without leaking customer PII.
6. **Wishlist (`/wishlist`) & Customer Account (`/login`, `/signup`, `/forgot-password`, `/account`)**:
   - **Product Detail (`/products/[slug]`), Cart & Saved-Bag Reminders**:
     - Variant selectors, **Frequently Bought Together** quick companion bundle (`+ Add Both to Bag`), **Back-in-Stock** notification form (`POST /api/stock-alerts`) when out of stock, verified-purchase customer reviews, and persistent Cart Drawer (`CartDrawer.tsx`) showing stock caps and a dismissible saved-bag reminder after 30 minutes of inactivity.
   - **Checkout Clarity (`/checkout`, `/order-confirmation/[id]`)**:
     - Clear separation between **Proof Submitted — Pending Store Verification** (`PROOF_SUBMITTED`) on QR screenshot uploads vs. admin **Manual Verified** (`MANUAL_VERIFIED`) and **Provider Confirmed** (`PROVIDER_CONFIRMED`) states—uploaded QR proofs never auto-mark an order paid.
   - Customer registration, login, forgot/reset password, **logged-in Change Password (`/api/auth/change-password`)**, saved Nepal addresses (`isDefault`), full order history with **1-click Buy Again**, **printable receipts**, and **self-service `PENDING` order cancellation** (`POST /api/user/orders/[id]/cancel`), which restores inventory and creates `InventoryLog` rows atomically.
7. **Policy & Contact Pages (`/about`, `/contact`, `/delivery-policy`, `/privacy`, `/refund-policy`, `/terms`)**:
   - CMS-driven HTML content sanitized via `DOMPurify`, plus validated support inquiry form (`POST /api/contact`) and direct WhatsApp greeting link.

---

### B. Admin Operations Console Features (`/admin`, `20` Pages)

1. **Command Center Dashboard (`/admin`)**:
   - Real-time KPI summary cards (`Total Orders`, `Pending Verification`, `Active Packed/Shipped`, `Delivered`), `Confirmed Sales` spotlight, `Payment Receivables` (`Pending Payments` & `COD Pending`), `Best-Selling Products` (`Top 4`), Quick Actions (`Pending`, `Update Inventory`, `Add Product`, `Manual Order`), `Order Channels` split (`WhatsApp`, `Web`), `Nepal Delivery Split` (`Inside Valley` vs. `Outside Valley`), interactive **7D / 14D / 30D Sales Velocity** bar chart (`RevenueChart.tsx`), and **Low Stock Watch** monitor.
   - **High-Scale Order Table (`AdminOrderTable.tsx`)**:
     - Server-paginated (`25 / 50 / 100` per page), day-grouped accordions, debounced search, multi-facet filters (Status pill tabs, Channel, Payment Verification / Received Status including `PROOF_SUBMITTED`, Valley Zone, Sort, Start/End Date), bulk status updates, and cursor-streamed **Export CSV**.
     - Expanded Order Row: Visual **4-step Order Journey Timeline** (`Placed` -> `Confirmed` -> `Shipped` -> `Delivered`), linked `InventoryLog` stock movements, optimistic-locked Status selector (`PENDING`, `CONFIRMED`, `SHIPPED`, `DELIVERED`, `RETURN_REQUESTED`, `RETURNED`, `CANCELLED`, `REFUNDED`), explicit `Verify Payment` vs. `Unverify` toggle (recording `paymentVerifiedAt` & `paymentVerifiedBy`), **1-click WhatsApp Customer outreach buttons** (`WA: Confirm`, `WA: Dispatched`, `WA: Delivered`, `WA: QR Reminder`, `WA: Ask Review`), standalone **Save Tracking** (`courierName` + `trackingNumber`), internal notes, notification log viewer + manual `Resend`, payment proof preview modal, and dual printable **Packing Slip** & **Tax Invoice**.
2. **Inventory Control, Batch Expiry & Restock Requests (`/admin/inventory`)**:
   - Tab 1 (**Stock Levels & Alerts**): Searchable, filterable SKU & stock-level console (`All`, `Low Stock <= 5`, `Out of Stock`, `Expiring <= 60d`), KPI cards, inline **Batch Expiry (`expiryDate`)** indicator, and modal-driven **Adjust Stock** (`adjustProductStock`) writing deterministic adjustments + audit trails.
   - Tab 2 (**Inventory Movement Ledger (`InventoryLog`)**): Full paginated ledger tracking every `ORDER_PLACED`, `ORDER_CANCELLED`, `ORDER_RETURNED`, and `MANUAL_ADJUSTMENT` with delta, previous/new stock, actor email, and timestamp, plus `/api/admin/inventory/export` CSV stream.
   - Tab 3 (**Back-in-Stock Requests (`StockAlert`)**): Lists customer email/phone restock signups per product with 1-click **Mark Notified** (`markStockAlertNotified`).
3. **Products, Variants & CSV Import/Export (`/admin/products`, `new`, `[id]`)**:
   - Server-paginated product list with search, status/stock filters, bulk pricing/status updates (`bulkUpdateProducts`), archive/restore, **Import / Export CSV** (`ProductCsvModal.tsx` supporting cursor-streamed `/api/admin/products/export` and batch CSV upsert via `importProductsCsv`), batch `expiryDate`, rich HTML details, structured **Variants** builder, bundle assembly via debounced `ProductSearchPicker` (12 results/query—never loads 10K products into `<select>`), and SEO metadata.
   - **Customer CRM (`/admin/users`, `/admin/users/[id]`)**: Repeat-buyer (`>= 2` orders) badges, `Last Purchase` summary card, lifetime spend, order history, and 1-click **WhatsApp Customer** outreach buttons.
4. **Categories (`/admin/categories`), Coupons (`/admin/coupons`), Transformations (`/admin/transformations`)**:
   - Full CRUD, soft archive/restore, coupon `PERCENTAGE`/`FIXED` limits, `usageLimit`, `perUserLimit`, `applicableCategoryIds` & `applicableProductIds` (`ProductSearchPicker`), and server pagination/search.
5. **Manual Order Entry (`/admin/orders/new`)**:
   - Staff creates WhatsApp/phone orders cleanly using debounced `ProductSearchPicker`, Nepal province/district zone detection, COD/QR payment selection, atomic bundle stock decrement, and `InventoryLog` capture.
6. **Reviews (`/admin/reviews`), Messages (`/admin/messages`), Users (`/admin/users`, `[id]`), Blacklist (`/admin/customers`)**:
   - Paginated & searchable queues, bulk approve/hide/resolve actions, **1-click WhatsApp Inquiry Reply** in Messages (using `adminInquiryReply` template), customer suspend/activate toggle (`toggleUserActive`, immediately blocking future requests), user CSV export, and phone-number checkout blocking.
7. **Audit Log (`/admin/audit`), Homepage CMS (`/admin/homepage`), Settings (`/admin/settings`)**:
   - Server-paginated `AdminAuditLog` searchable by admin email, action, or entity ID + streamed `/api/admin/audit/export` CSV.
   - Store Settings across **7 tabs**:
     - `Brand` (store name, logo, favicon, currency `NPR`/`USD` with bulk SQL conversion, stock/language toggles)
     - `SEO` (meta title & description)
     - `Contact & Social` (phone, email, WhatsApp number, instant WA toggle, social URLs, Fonepay/eSewa QR image & toggle)
     - **`WhatsApp Formats`** (visual editor for all 12 storefront & admin WhatsApp templates, variable insert pills, Reset defaults, and live WhatsApp chat-bubble preview)
     - `Delivery` (inside/outside charges, free threshold, COD fee, estimates, global discount schedule, tax/VAT rate & inclusive toggle)
     - `Content Pages` (TipTap rich editors for Footer, About, Privacy, Terms, Delivery, Refund policies)
     - `Notifications` (Email & SMS master switches).

---

## 4. End-to-End System Architecture

```mermaid
flowchart TB
    Browser["Customer / Admin Browser (Desktop & Mobile)"]
    CDN["AWS CloudFront / Next.js Headers (s-maxage=60s Storefront, private no-store for API/Admin/Account)"]
    MW["middleware.ts (Edge HS256 JWT Check on /admin/* & /account/*)"]
    SSR["Next.js 15.5.29 Standalone Server (App Router SSR / SSG / ISR / Server Actions / 33 APIs)"]
    Lib["Domain Layer (auth, prisma, rate-limit, whatsapp, notifications, csv, region-data, nepal-time)"]
    PG["PostgreSQL 16 (18 Models, Composite Indexes, $transaction + Atomic Row Locks)"]
    Ext["External Services (Cloudinary Signed Upload, Resend Email, SparrowSMS, WhatsApp wa.me)"]

    Browser --> CDN --> MW --> SSR --> Lib --> PG
    Lib -.-> Ext
```

### Complete Request Lifecycles
- **Public Storefront Browse (`/`, `/shop`, `/products/[slug]`)**:
  `Browser -> CloudFront (ISR s-maxage=60, stale-while-revalidate=300) -> Server Component -> Prisma Indexed Query / unstable_cache -> Streamed HTML + Minimal React Context Hydration`
- **Customer Authenticated Request (`/account`, `/api/user/*`, `/api/auth/change-password`)**:
  `Browser (HttpOnly user-session cookie) -> Edge middleware.ts JWT role === 'user' check -> API Handler / Server Component calls getUserSession() -> Queries DB User.{isActive, passwordUpdatedAt} -> Authorized Prisma Action -> JSON Response`
- **Transactional Checkout Flow (`POST /api/orders`)**:
  `Client Submit -> Honeypot check -> Zod Schema Validation -> DB IP Rate-Limit (LoginAttempt) -> Phone Blacklist Check -> Idempotency Lookup -> BEGIN TRANSACTION -> Product/Variant/Bundle Lookup -> Sorted productId Atomic Stock Decrement (WHERE stock >= qty) -> Coupon Eligibility & Conditional Usage Increment -> Create Order + OrderItem[] + InventoryLog[] -> COMMIT -> Async Email/SMS Dispatch (NotificationLog) -> 200 Order JSON`
- **Admin Operation (`app/admin/actions.ts` or `/api/admin/*`)**:
  `Admin Browser (HttpOnly session cookie) -> Edge middleware.ts role === 'admin' check -> verifyAdmin() server enforcement -> Zod validation -> Optimistic Lock (updatedAt) + DB Transaction + InventoryLog -> recordAdminAuditLog() -> revalidatePath/revalidateTag`

---

## 5. Database Architecture & Schema Summary (`20` Models, `5` Enums)

Managed via [prisma/schema.prisma](file:///Users/sandeshparajuli/.gemini/antigravity/scratch/Luxemoon/prisma/schema.prisma) across `9` migrations (latest: `20261213_enterprise_upgrade`, `20261217_whatsapp_templates`, and `20261217_nepal_commerce_polish`):

```mermaid
erDiagram
    Category ||--o{ Product : categorizes
    Product ||--o{ OrderItem : ordered_in
    Product ||--o{ InventoryLog : logs_stock
    Product ||--o{ Review : reviewed_in
    Product ||--o{ Transformation : shown_in
    Product ||--o{ WishlistItem : saved_in
    User ||--o{ Address : owns
    User ||--o{ Order : places
    User ||--o{ WishlistItem : bookmarks
    Order ||--|{ OrderItem : contains
    Order ||--o{ InventoryLog : references
    Order ||--o{ NotificationLog : emits
    Coupon ||--o{ Order : applies_to
```

### Models Inventory
1. **`Category`**: `slug`, `name`, soft archive/delete flags (`isActive`, `isArchived`, `deletedAt`), composite index `[isActive, isArchived, deletedAt]`.
2. **`Product`**: `Decimal(14,2)` pricing (`priceInside`, `priceOutside`, `originalPrice`), `stock`, `sku`, `expiryDate`, `variants Json?`, `bundleItemIds String[]`, soft flags (`isDeleted`, `isActive`, `isArchived`, `isDraft`), `totalOrdersCount`, `15` single & composite indexes (including `@@index([expiryDate])`) supporting storefront & 10K admin scans.
3. **`User`**: `email` (unique), bcrypt `password`, `passwordUpdatedAt` (session invalidation), `isActive`, search indexes (`[email]`, `[phone]`, `[name]`, `[createdAt]`).
4. **`WishlistItem`**: `@@unique([userId, productId])`, cascade deletes.
5. **`Address`**: Per-customer saved Nepal addresses (`province`, `district`, `city`, `address`, `landmark`, `isDefault`).
6. **`Order`**: `OrderStatus` (`PENDING`, `CONFIRMED`, `SHIPPED`, `DELIVERED`, `RETURN_REQUESTED`, `RETURNED`, `CANCELLED`, `REFUNDED`), `OrderSource` (`WEB`, `WHATSAPP`, `ADMIN_MANUAL`), `PaymentMethod` (`COD`, `QR_FONEPAY`, `QR_ESEWA`), `PaymentVerificationStatus` (`UNPAID`, `PROOF_SUBMITTED`, `MANUAL_VERIFIED`, `PROVIDER_CONFIRMED`), `paymentVerifiedAt`, `paymentVerifiedBy`, `subtotal`, `deliveryFee`, `taxAmount`, `total`, `couponDiscount`, `returnReason`, `refundAmount`, `idempotencyKey @unique`, `14` indexes for multi-filter admin pagination.
7. **`OrderItem`**: `orderId` (Cascade), `productId` (Restrict), `quantity`, `price`, `variantLabel`.
8. **`InventoryLog`**: Complete stock ledger (`delta`, `previousStock`, `newStock`, `reason`, `note`, `actorEmail`, indexed `[productId, createdAt]`, `[reason, createdAt]`).
9. **`StockAlert`**: Customer email/Nepal phone restock requests (`productId`, `email`, `phone`, `notified`, `notifiedAt`), indexed `[productId, notified]`.
10. **`Review`**: Ratings (`1–5`), `approved`, `verifiedPurchase`, `isFeatured`, `isHidden`, `mediaUrls`, indexed for storefront & pending moderation tabs.
11. **`Transformation`**: Before/after customer stories tied to `Product`.
12. **`Coupon`**: `PERCENTAGE` / `FIXED`, `appliesToAll`, `applicableProductIds`, `applicableCategoryIds`, `startsAt`, `expiresAt`, `usageLimit`, `usageCount`, `perUserLimit`.
13. **`NotificationLog`**: Records every Email (`Resend`) and SMS (`SparrowSMS`) attempt & error per `Order`.
14. **`SiteConfig` (Singleton `id=1`)**: Brand, currency (`NPR`/`USD`), conversion rate, delivery zones, tax/VAT settings, QR config, CMS policies, notification switches, `whatsappNumber`, `whatsappOrderEnabled`, `whatsappTemplates Json?`.
15. **`HomepageContent` (Singleton `id=1`)**: `heroSlides`, `banners`, `promotionalImages`, `communityReviews`, `noticeBarEnabled`, `noticeBarStill`, `heritageTitle/Body`.
16. **`NotificationTemplate`**, **`BlockedCustomer`**, **`LoginAttempt`**, **`ContactMessage`**, **`AdminAuditLog`**: Email/SMS templates, phone blacklist, DB rate-limiting windows, support queue, and immutable admin operation trails.

---

## 6. REST APIs (`35` Route Handlers) & Server Actions

- **Public Storefront APIs**: `GET /api/health` (`?db=1`), `GET /api/settings`, `GET /api/categories`, `GET /api/products` (`paginated=1`, `suggest=1`, filters), `GET /api/products/[id]`, `GET/POST /api/reviews`, `POST /api/stock-alerts` (rate-limited email/Nepal mobile validation), `POST /api/contact`, `POST /api/coupons/validate`, `POST /api/orders`, `GET /api/orders/track`.
- **Customer Auth & Self-Service**: `POST /api/auth/{register,login,logout,forgot-password,reset-password,change-password}`, `GET /api/auth/session`, `GET/PATCH /api/user/profile`, `GET/POST/DELETE /api/user/addresses`, `GET /api/user/orders`, `POST /api/user/orders/[id]/cancel`, `GET/POST/DELETE /api/user/wishlist`.
- **Media Upload**: `POST /api/upload` (`context=reviews` requires customer session + strips SVG; `products`/`logos` require admin session), `POST /api/upload/delete` (admin-only, scoped to `luxemoon/` prefix).
- **Admin Endpoints**: `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/orders`, `GET /api/admin/orders/[id]`, cursor-streamed CSV exports (`GET /api/admin/{orders,products,inventory,users,audit}/export`), `POST/PATCH/DELETE /api/products*`, `/api/categories*`, plus typed Server Actions in [app/admin/actions.ts](file:///Users/sandeshparajuli/.gemini/antigravity/scratch/Luxemoon/app/admin/actions.ts).

---

## 7. Security Controls & Compliance Summary

- **Strict Role Separation**: Customer `user-session` cookies cannot authenticate admin routes (`401` API / `307` page redirect); Edge middleware checks signatures and backend handlers re-verify `verifyAdmin()` or DB-backed `getUserSession()` (`isActive` & `passwordUpdatedAt`).
- **Concurrency Safety**: Sorted multi-item `productId` row updates (`stock >= qty`) prevent deadlocks and negative inventory; conditional coupon updates (`usageCount < usageLimit`) prevent promotional over-redemption.
- **Injection & XSS Prevention**: Zod validation on APIs, Prisma parameterized queries, `DOMPurify` allowlist on CMS HTML, URL protocol validation (`http`/`https` or relative `/` paths only), SVG removal on customer review uploads, and `escapeCsvCell` prefixing `= + - @ \t \r` with `'` on all exported CSVs.
- **HTTP Hardening (`next.config.ts`)**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `poweredByHeader: false`, and `private, no-store` on `/api`, `/admin`, `/account`, `/checkout`.
- **Dependency Status**: Upgraded `next` & `eslint-config-next` to `15.5.29`. `npm audit --omit=dev` reports `32` transitive advisories (`1` critical `cross-spawn`, `24` high, `7` moderate inside nested packages such as `@tiptap/core`, `@prisma/config`, `next-cloudinary`) with no shell execution reachable from user inputs.

---

## 8. Performance & 10,000-Record Load Test Results

### Production Bundle & Memory
- **Shared First Load JS**: `103 KB` (`/` `135 KB`, `/shop` `123 KB`, `/products/[slug]` `140 KB`, `/checkout` `132 KB`, `/admin` `138 KB`, `/admin/settings` `147 KB`, `/admin/inventory` `121 KB`).
- **Standalone RSS Memory post 10K load**: `434,672 KB` (~`424.5 MB`); PostgreSQL active connections: `22`.

### Verified 10K Scale & Concurrency Results
Executed cleanly via [scripts/seed-scale-10k.ts](file:///Users/sandeshparajuli/.gemini/antigravity/scratch/Luxemoon/scripts/seed-scale-10k.ts) and [scripts/load-test.mjs](file:///Users/sandeshparajuli/.gemini/antigravity/scratch/Luxemoon/scripts/load-test.mjs) against standalone Next.js + PostgreSQL 16 with **10,004 products, 10,002 users, 10,003 orders, 10,024 inventory logs, 10,003 audit logs** active *(run prior to the final `whatsappTemplates` & mobile hero CSS additions; post-final-edit `test:prod` 2,000-order scale benchmark also passed cleanly with `GET /` 5 ms, `GET /shop` 10 ms, `GET /admin` 14 ms, 2K CSV 35 ms)*:

- **Single-Endpoint 10K Timings**: `GET /` `5.0 ms` | `GET /shop` `6.9 ms` | `GET /shop?page=25&q=Keratin` `36.0 ms` | `GET /api/products?suggest=1` `11.9 ms` | `GET /admin` `27.5 ms` | `GET /admin/inventory?tab=ledger&page=20` `5.9 ms` | `GET /admin/audit?page=20` `7.3 ms` | `GET /api/admin/orders/export` (10,003 rows, 2.54 MB) `341.3 ms`.
- **Concurrent Load Mix (`10` to `500` concurrent workers)**:
  - `10` concurrent (`100` reqs): `433.2 req/s` | avg `22.2 ms` | P95 `66.6 ms` | **0% errors**
  - `50` concurrent (`250` reqs): `541.7 req/s` | avg `89.3 ms` | P95 `265.3 ms` | **0% errors**
  - `100` concurrent (`400` reqs): `564.3 req/s` | avg `171.7 ms` | P95 `547.1 ms` | **0% errors**
  - `250` concurrent (`500` reqs): `576.6 req/s` | avg `356.2 ms` | P95 `838.4 ms` | **0% errors**
  - `500` concurrent (`500` reqs): `616.9 req/s` | avg `456.9 ms` | P95 `802.4 ms` | **0% errors**

---

## 9. Setup, Verification & Deployment Commands

```bash
# Local Setup
npm install
npx prisma generate
cp .env.example .env          # Set DATABASE_URL, JWT_SECRET (>=32 chars), ADMIN_EMAIL, ADMIN_PASSWORD
npx prisma db push            # Or `npx prisma migrate deploy` for versioned rollout
npm run seed

# Development & Production Standalone Build
npm run dev
npm run build && PORT=3000 HOSTNAME=127.0.0.1 npm run start

# Complete Verification Suite (run tests with live server on port 3000)
npm run typecheck
npm run lint
npm run test:unit
TEST_BASE_URL=http://127.0.0.1:3000 npm run test:auth-flow
TEST_BASE_URL=http://127.0.0.1:3000 npm run test:e2e
TEST_BASE_URL=http://127.0.0.1:3000 npm run test:prod

# 10K Scale Seeding & Concurrency Benchmark
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts
TEST_BASE_URL=http://127.0.0.1:3000 node scripts/load-test.mjs
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts --clean
npm run seed
```

---

## 10. Known Constraints & Production Checklist

1. **Runtime Keys**: Configure `RESEND_API_KEY`, `SPARROW_SMS_TOKEN`, `CLOUDINARY_*`, `JWT_SECRET` (`>= 32` chars), and pooled PostgreSQL URL (`RDS Proxy` / `PgBouncer` in serverless production). Add `SPARROW_SMS_TOKEN` to `amplify.yml` before deploying live SMS on AWS Amplify.
2. **Payment Verification Mode**: Checkout validates prices, discounts, taxes, delivery fees, and atomic stock server-side, supporting COD, WhatsApp ordering, and Fonepay/eSewa QR verification via `paymentReference`/`paymentProofUrl` reconciled by admins (automated Khalti/eSewa OAuth server webhooks are not configured).
3. **`test:smoke` Script Note**: Inline `npm run test:smoke` in `package.json` hits `/bin/sh` quoting expansion on `${base}`; all equivalent & deeper checks pass cleanly via `test:auth-flow`, `test:e2e`, and `test:prod`.
4. **Core Web Vitals**: Remote Lighthouse mobile throttling metrics (`LCP`, `CLS`, `INP`) should be measured against your live AWS Amplify / CloudFront domain after deployment.
