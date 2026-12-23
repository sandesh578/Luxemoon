# System Architecture (`docs/ARCHITECTURE.md`)

This document describes the verified production architecture of the Luxe Moon platform across frontend, backend, database, security, order lifecycle, and deployment layers.

---

## 1. High-Level Architecture

```mermaid
flowchart TB
    subgraph Client ["Client Layer (Browser)"]
        StoreUI["Storefront React 19 UI + Providers Context (Cart, Wishlist, Config, Language)"]
        AdminUI["Admin Console UI (Command Center, Inventory, Orders, Analytics)"]
    end

    subgraph Edge ["Next.js Edge & CloudFront CDN"]
        CDN["CloudFront Cache (s-maxage=60s storefronts, private no-store for /admin, /account, /api)"]
        MW["middleware.ts (jose JWT role verification on /admin & /account)"]
    end

    subgraph Server ["Next.js 15.5.29 Standalone Node Server"]
        RSC["Server Components (SSR / SSG / ISR)"]
        SA["Admin Server Actions (app/admin/actions.ts)"]
        API["33 REST Route Handlers (app/api/**)"]
        Lib["Domain Services (lib/*)"]
    end

    subgraph Data ["Data & External Services"]
        PG["PostgreSQL 16 (Prisma 6 ORM, 18 tables, composite indexes)"]
        Cloud["Cloudinary Signed Upload & Delivery"]
        Notify["Resend Email + SparrowSMS + WhatsApp Deep Links"]
    end

    StoreUI -->|"GET/POST"| CDN
    AdminUI -->|"POST Server Actions / Fetch"| CDN
    CDN --> MW
    MW --> RSC
    MW --> SA
    MW --> API
    RSC --> Lib
    SA --> Lib
    API --> Lib
    Lib --> PG
    API -.->|"Signed Signatures"| Cloud
    Lib -.->|"Async Best-Effort"| Notify
```

---

## 2. Frontend Architecture

- **Framework**: Next.js `15.5.29` App Router (`react@19.2.1`), compiled to `output: "standalone"`.
- **Server vs. Client Component Boundaries**:
  - Public catalog routes (`/`, `/shop`, `/category/[slug]`, `/products/[slug]`, `/track-order`, policy pages) render data on the server (`lib/storefront-products.ts`, `lib/settings-server.ts`) and hydrate minimal interactive Client Components (`ShopClient`, `ProductPageClient`, `ProductReviewsSection`, `CartDrawer`, `Navbar`).
  - Admin routes (`app/admin/**`) use dynamic Server Components (`export const dynamic = 'force-dynamic'`) to fetch initial KPIs and initial page-1 slices (capped at 25–50 rows), handing paginated filtering/search over to Client Components (`AdminOrderTable`, `InventoryClient`, `ProductSearchPicker`, `AdminCouponsClient`).
- **Global Client State (`components/Providers.tsx`)**:
  - `ConfigContext`: Hydrated SSR `PublicSiteConfig` (store name, currency `NPR`/`USD`, conversion rate, delivery rates, free delivery threshold, WhatsApp & QR settings, language/stock feature flags).
  - `CartContext`: Persisted in `localStorage` (`luxemoon_cart_v1`), keyed by `${productId}::${variantLabel || ''}`, enforcing stock clamping (`maxStock`), dual-zone pricing (`priceInside` vs `priceOutside`), and server coupon discounts.
  - `WishlistContext`: Loads `/api/user/wishlist` when customer session is present, falling back cleanly for guests and syncing mutations optimistically + via API.
  - `LanguageContext`: `en` / `ne` toggle stored via cookie/state without duplicating routes.
- **Design System**:
  - **Storefront**: `#F6EFE7` warm cream canvas, `#5C3A21` espresso serif headings (`Cormorant Garamond` / editorial serif + crisp sans body), `#C7782A` / `#B45309` amber-gold CTAs.
  - **Admin Console**: High-contrast `#1C1917` charcoal sidebar with `#FAF9F6` stone cards, tabular numbers (`tabular-nums`), semantic status badges, sticky table controls, and accessible modals (`ConfirmModal`).

---

## 3. Backend & API Architecture

- **Route Handlers (`app/api/**`)**: Every HTTP mutation and read API validates inputs with `zod` (or explicit strict type checks), returns consistent error JSON (`{ error }` with 400/401/403/404/409/429/500), and forces `Cache-Control: private, no-store` via `next.config.ts`.
- **Server Actions (`app/admin/actions.ts`)**: Admin mutations execute directly via typed Server Actions protected by `verifyAdmin()`, Zod schema validation, DB transactions, cache path revalidation (`revalidatePath`), and `recordAdminAuditLog`.
- **Logging (`lib/logger.ts`)**: Structured JSON logs emitted with operation name, duration (`durationMs`), and non-PII context, never logging passwords, JWT secrets, or tokens.
- **Caching Strategy**:
  - Public HTML pages use CDN `Cache-Control: public, s-maxage=60..3600, stale-while-revalidate=...` in `next.config.ts`.
  - Site settings (`lib/settings-server.ts`) and category lists use short server-side caching (`unstable_cache` / `revalidatePath` invalidation when admin updates config/categories).
  - `/api/*`, `/admin/*`, `/account/*`, and `/checkout/*` explicitly disable CDN caching (`private, no-store`).

---

## 4. Authentication & Authorization Architecture

Two strictly isolated cookie/JWT realms exist (`lib/auth.ts` + `lib/auth-edge.ts`):

1. **Admin Realm (`cookie: session`)**:
   - Claims: `{ role: 'admin', email }`, signed with HMAC-SHA256 (`HS256`) using `JWT_SECRET` (validated `>= 32` chars at boot/call time; no hardcoded fallback).
   - Login (`POST /api/admin/login`): Validates against `ADMIN_EMAIL` and `ADMIN_PASSWORD` (constant-time timing-safe check), rate-limited via PostgreSQL `LoginAttempt` (`scope = 'admin_login'`, 5 failures per 15 min per IP).
   - Edge verification (`middleware.ts`): Redirects unauthenticated or non-admin cookies on `/admin/*` (except `/admin/login`) cleanly.
   - Deep server enforcement: `verifyAdmin()` throws/blocks in every Server Action and admin API handler, returning `401 Unauthorized` if a customer cookie is replayed as `session`.

2. **Customer Realm (`cookie: user-session`)**:
   - Claims: `{ role: 'user', userId, email, name, issuedAtMs }`, signed with `HS256`.
   - Login/Register (`POST /api/auth/login`, `POST /api/auth/register`): `bcryptjs` (cost 10–12) password hashing, DB rate limits via `LoginAttempt`, active-account check (`user.isActive`).
   - Session revocation (`lib/auth.ts` `getUserSession`): Queries `User.isActive` and `User.passwordUpdatedAt` on the database so suspended users and sessions issued before a password reset or `/api/auth/change-password` are immediately invalidated.

---

## 5. Order Processing, Inventory & Notification Architecture

```mermaid
sequenceDiagram
    participant C as Customer / Checkout
    participant API as POST /api/orders
    participant DB as PostgreSQL ($transaction)
    participant N as Notification Service

    C->>API: Submit items, address, zone, paymentMethod, couponCode, idempotencyKey
    API->>API: Honeypot check, Zod validate, IP rate-limit check, Blacklist phone check
    API->>DB: Lookup idempotencyKey (return existing 200 if duplicate)
    API->>DB: BEGIN TRANSACTION
    DB->>DB: Resolve active products, variants, bundles, zone pricing & VAT/delivery rules
    DB->>DB: Sorted productIds atomic stock decrement (WHERE stock >= qty)
    DB->>DB: Validate coupon rules & conditional atomic increment (usageCount < usageLimit)
    DB->>DB: Create Order, OrderItem[], InventoryLog (ORDER_PLACED), increment totalOrdersCount
    DB-->>API: COMMIT Order
    API-->>C: 201 Created (or 200 JSON { id, total, subtotal, deliveryFee, taxAmount, couponDiscount })
    API-)N: Best-effort Email (Resend) & SMS (SparrowSMS) + NotificationLog
```

**Order Lifecycle & Stock Guarantees**:
- Stock is reserved atomically on order creation (`PENDING` / `CONFIRMED` / `SHIPPED` / `DELIVERED` hold stock).
- Transitioning an order to `CANCELLED`, `RETURNED`, or `REFUNDED` (either via customer self-service `POST /api/user/orders/[id]/cancel` while `PENDING`, or via Admin `updateOrderStatus` / `bulkUpdateOrderStatus`) atomically restores all item & bundle component stocks inside a database transaction and appends an `InventoryLog` entry.
- Reactivating a previously released order (`CANCELLED`/`RETURNED` -> `CONFIRMED`/`PENDING`) re-checks and atomically deducts stock, aborting cleanly with `INSUFFICIENT_STOCK_REACTIVATE` if stock is exhausted.
- Notifications are template-driven (`NotificationTemplate`) with HTML-escaped substitutions (`lib/notifications.ts`) targeting the customer's `order.email` and `order.phone`, recording every dispatch attempt in `NotificationLog`.

---

## 6. Deployment Architecture (AWS Amplify)

- **Build (`amplify.yml`)**: Node 20 -> `npm install` -> `npx prisma generate` -> dumps allowed environment keys to `.env.production` -> runs `npm run build` (`next build && node scripts/prepare-standalone.js`) -> copies `.next/standalone` assets + `.env*`.
- **Standalone Trace Includes (`next.config.ts`)**: Explicitly includes Prisma query engines (`node_modules/.prisma/client/**/*`, `@prisma/client/**/*`, `prisma/schema.prisma`) so AWS Amplify compute functions execute Prisma natively without missing-engine errors.
- **Health Checks**: `GET /api/health` (shallow liveness) and `GET /api/health?db=1` (verifies live `SELECT 1` connection to PostgreSQL).
