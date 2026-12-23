# Luxe Moon Nepal — Enterprise E-Commerce Platform

Production-grade full-stack e-commerce storefront, WhatsApp commerce engine, and high-scale administrative console for **Luxe Moon** (`luxe-moon-next`), tailored for the Nepal luxury haircare & beauty market (NPR currency, 7 provinces & 77 districts, WhatsApp instant concierge checkout, Fonepay/eSewa QR verification, Cash on Delivery, Resend email, and SparrowSMS alerts).

---

## Documentation Suite

| Document | Description |
|---|---|
| **[COMPLETE_PROJECT_GUIDE.md](docs/COMPLETE_PROJECT_GUIDE.md)** | **Single-file Master Documentation** covering complete purpose, features, workflows, architecture, DB, APIs, security, 10K benchmarks & deployment |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, request lifecycle, Next.js App Router boundaries, auth & order processing |
| [FEATURE_AUDIT.md](docs/FEATURE_AUDIT.md) | Complete audit of original, enhanced, newly implemented, and deferred features |
| [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | Full reference for all 35 HTTP route handlers and administrative Server Actions |
| [DATABASE.md](docs/DATABASE.md) | PostgreSQL 16 + Prisma 6 schema, 20 models, 5 enums, indexes, ER diagram & migrations |
| [SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) | Security audit findings, P0–P2 remediations, RBAC, concurrency guards & dependency scan |
| [PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md) | 10,000+ record query benchmarks, bundle weights, caching & optimization engineering |
| [LOAD_TEST_REPORT.md](docs/LOAD_TEST_REPORT.md) | Verified 10,000-row dataset seeding & progressive 10–500 concurrent user load results |
| [TESTING.md](docs/TESTING.md) | Unit, auth smoke, Playwright browser E2E, and 2K/10K scale test suites & execution guide |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Local setup, PostgreSQL setup, AWS Amplify standalone deployment & operations runbook |

---

## A. Project Overview

### Business Purpose & Capabilities
Luxe Moon operates a curated Korean botanical and keratin haircare e-commerce storefront serving customers across Inside Kathmandu Valley and Nationwide (Outside Valley) regions of Nepal:

- **Storefront & Discovery**: Bilingual-ready (English / Nepali toggle), dual-zone dynamic NPR/USD pricing (`priceInside`, `priceOutside`), server-paginated `/shop` and `/category/[slug]` catalogs (24 items/page), debounced navbar search suggestions, variant selection, Frequently Bought Together companion bundle add, Back-in-Stock email/mobile alert requests (`POST /api/stock-alerts`), stock-clamped persistent cart drawer with 30-minute saved-bag reminder, 1-click Buy Again from account history, customer wishlists, product reviews with verified-purchase badges, before/after transformations, and public self-service order tracking (`/track-order`).
- **Nepal-First Checkout & Payments**:
  - Guest and registered-user checkout with saved address autofill.
  - Region/province/district validation across Nepal's 7 provinces & 77 districts (`lib/region-data.ts`).
  - Dual pricing (`priceInside` vs `priceOutside`), threshold-based delivery calculation, optional VAT/tax calculation (`taxRatePercent`, `taxIncludedInPrice`), and scoped coupons (`PERCENTAGE`/`FIXED`, `appliesToAll`, `applicableCategoryIds`, `applicableProductIds`, `perUserLimit`, `usageLimit`).
  - Cash on Delivery (COD), Fonepay QR, eSewa QR (with clear separation between `PROOF_SUBMITTED` customer screenshot/reference submission and admin `MANUAL_VERIFIED` reconciliation), and Express WhatsApp One-Tap ordering.
- **Enterprise Admin Console (`/admin`)**:
  - Real-time Command Center with KPI metrics (`Pending Payments`, `COD Pending`, `Best-Selling Products`, quick actions), interactive `7D / 14D / 30D` sales velocity chart, visual **Order Journey Timeline**, server-paginated & multi-filter order management (status, source, payment verification status, valley zone, date range, debounced search, bulk status updates, printable Packing Slip & Tax Invoice, return/refund workflows, manual order creation via debounced `ProductSearchPicker`), and 12 customizable WhatsApp templates (`/admin/settings`).
  - Dedicated Inventory Control, Batch `expiryDate` alerts (`<= 60d`), Back-in-Stock Requests queue (`StockAlert`) & Stock Ledger (`/admin/inventory`), Product & Variant CRUD with CSV Import/Export (`/admin/products`), Categories (`/admin/categories`), Coupons (`/admin/coupons`), Reviews Moderation (`/admin/reviews`), Contact Messages (`/admin/messages`), Transformations (`/admin/transformations`), Customer CRM with Repeat Buyer & Last Purchase insights (`/admin/users`), Homepage CMS (`/admin/homepage`), Settings (`/admin/settings`), and Server-Paginated Audit Log (`/admin/audit`).
  - Cursor-streamed CSV exports with formula-injection neutralization (CWE-1236) for orders, products, inventory logs, users, and audit logs.

### User Roles
1. **Guest Customer**: Browse catalog, search, filter, use cart drawer, checkout (COD / QR / WhatsApp), submit contact inquiries, track orders by Order ID + Phone.
2. **Registered Customer (`role: 'user'`)**: Everything above plus `/account` profile, password changes, saved addresses, persistent server-synced wishlist (`/wishlist`), order history & printable receipts, self-service `PENDING` order cancellation (restoring stock atomically), and authenticated review media uploads.
3. **Administrator (`role: 'admin'`)**: Authenticated against `ADMIN_EMAIL` / `ADMIN_PASSWORD` env credentials (cookie `session`, HMAC-SHA256 HS256 JWT verified both at Edge middleware and Node Server Actions/API routes).

---

## B. Technology Stack

Verified directly from `package.json` and active project configuration:

| Layer | Technology & Version | Purpose & Location |
|---|---|---|
| Framework | **Next.js `15.5.29`** (App Router, `output: "standalone"`) | SSR/SSG/ISR storefront, dynamic `/admin`, Route Handlers, Server Actions |
| UI Runtime | **React `19.2.1`**, **React DOM `19.2.1`**, **TypeScript `5.3.3`** | Type-safe React Server & Client Components |
| Database & ORM | **PostgreSQL 16** + **Prisma `6.3.0`** (`@prisma/client` `6.3.0`) | Relational storage, parameterized queries, atomic transactions, cursor streaming |
| Styling & UI | **Tailwind CSS `3.4.1`**, `@tailwindcss/typography`, `lucide-react` `0.575.0`, `framer-motion` `12.38.0`, `sonner` `2.0.7` | Editorial design system (`#F6EFE7` / `#5C3A21` / `#C7782A`) & charcoal admin console |
| Rich Text & Media | `@tiptap/react` `3.20.0`, `next-cloudinary` `6.17.5`, `cloudinary` `2.9.0`, `react-dropzone` `15.0.0`, `sharp` `0.34.5` | Admin rich-text descriptions & signed Cloudinary image/video uploads |
| Validation & Security | `zod` `3.22.4`, `jose` `5.2.0`, `bcryptjs` `3.0.3`, `isomorphic-dompurify` `3.0.0` | Payload validation, Edge+Node HS256 JWT cookies, password hashing, HTML XSS sanitization |
| Notifications | `resend` `3.1.0` + SparrowSMS HTTP POST API (`lib/notifications.ts`) | Transactional emails & SMS status alerts logged to `NotificationLog` |
| Testing | `ts-node` `10.9.2`, `playwright-core` `1.65.1`, Node `node:assert/strict` | Unit tests, auth smoke checks, headless Chromium E2E, 10K concurrency load runner |
| Hosting & Edge | **AWS Amplify** (`amplify.yml`, CloudFront CDN `s-maxage` headers in `next.config.ts`) | Serverless standalone deployment with edge HTML/ISR caching |

*(No Redis, Celery/BullMQ, or third-party card gateway is currently present; rate limiting uses PostgreSQL `LoginAttempt` and transactional notifications log to `NotificationLog`.)*

---

## C. System Architecture

```mermaid
flowchart LR
    Customer["Customer / Admin Browser"] -->|"HTTPS + Cookies (session / user-session)"| CDN["CloudFront / Next.js Edge Middleware"]
    CDN -->|"Public SSG/ISR (s-maxage=60s)"| StorePages["Storefront App Router Pages"]
    CDN -->|"JWT Role Check (/admin, /account)"| AdminPages["Admin & Account Pages / Server Actions"]
    Customer -->|"/api/* (Cache-Control: no-store)"| ApiRoutes["Next.js Route Handlers (Zod + Auth + Rate Limit)"]
    StorePages --> LibLayer["Business Services (lib/*)"]
    AdminPages --> LibLayer
    ApiRoutes --> LibLayer
    LibLayer -->|"Prisma Client ($transaction, $queryRaw locks)"| Postgres["PostgreSQL 16 (20 Models, Composite Indexes)"]
    LibLayer -.->|"Signed Upload / Media"| Cloudinary["Cloudinary API"]
    LibLayer -.->|"Async Notifications"| Messaging["Resend Email & SparrowSMS + WhatsApp Links"]
```

**Request Lifecycle**:
`Browser -> Edge Middleware (middleware.ts verifies session/user-session via lib/auth-edge.ts) -> Route Handler or Server Component/Action (re-verifies getUserSession() / verifyAdmin() against DB & passwordUpdatedAt) -> Zod Schema Validation & DB Rate Limiting -> PostgreSQL via PrismaClient ($transaction / atomic conditional UPDATE) -> Structured JSON or React Stream -> Browser`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed subsystem diagrams and [docs/DATABASE.md](docs/DATABASE.md) for the full ER diagram.

---

## D. Folder Structure

```text
Luxemoon/
├── app/
│   ├── admin/                  # Admin console (/admin, products, categories, coupons, inventory, orders/new, reviews, messages, transformations, users, customers, audit, homepage, settings, actions.ts)
│   ├── api/                    # 35 REST route handlers (admin/*, auth/*, user/*, products/*, categories/*, orders/*, stock-alerts, coupons/validate, reviews, contact, upload/*, health, settings)
│   ├── account/, checkout/, shop/, products/[slug]/, category/[slug]/, track-order/, wishlist/, login/, signup/, forgot-password/, order-confirmation/[id]/
│   └── page.tsx, layout.tsx, globals.css, robots.ts, sitemap.ts
├── components/                 # Storefront UI (Navbar, CartDrawer, Providers, CommunitySlider, WhatsAppQuickOrderModal, checkout/*, products/*, admin/*, ui/*)
├── lib/                        # Core domain modules (auth.ts, auth-edge.ts, prisma.ts, rate-limit.ts, csv.ts, decimal.ts, currency.ts, nepal-time.ts, region-data.ts, nepal-validation.ts, review-validation.ts, sanitize-admin-html.ts, notifications.ts, whatsapp.ts, storefront-products.ts, admin-orders.ts, audit.ts, settings-server.ts, logger.ts)
├── prisma/
│   ├── schema.prisma           # 20 models, 5 enums, composite indexes
│   ├── seed.ts                 # Core Luxe Moon catalog & site defaults
│   └── migrations/             # 9 SQL migrations (through 20261217_nepal_commerce_polish)
├── scripts/                    # prepare-standalone.js, seed-scale-10k.ts, load-test.mjs, seed-premium.ts
├── tests/                      # review-validation.test.ts, nepal-commerce.test.ts, auth-flow.smoke.js, e2e-browser.mjs, prod-grade-e2e.mjs
├── docs/                       # 9 deep technical audit, architecture, database, API, security & benchmark reports
├── next.config.ts              # Standalone output, Prisma trace includes, security & Cache-Control headers
└── amplify.yml                 # AWS Amplify CI/CD build & standalone artifact configuration
```

---

## E. Database Summary

PostgreSQL 16 managed via Prisma (`prisma/schema.prisma`):
- **Core Entities**: `Category`, `Product` (supports JSON `variants`, `expiryDate`, bundles via `bundleItemIds`, soft flags `isDeleted`/`isArchived`/`isDraft`, composite storefront/admin indexes), `User`, `Address`, `WishlistItem`, `Order` (tracks `subtotal`, `deliveryFee`, `taxAmount`, `couponDiscount`, `total`, `orderSource`, `paymentMethod`, `paymentVerificationStatus`, `paymentVerifiedAt`, `paymentVerifiedBy`, `status`, `returnReason`, `refundAmount`, `idempotencyKey`), `OrderItem`, `InventoryLog`, `StockAlert`, `Review`, `Transformation`, `Coupon`, `NotificationLog`, `SiteConfig`, `HomepageContent`, `NotificationTemplate`, `BlockedCustomer`, `LoginAttempt`, `ContactMessage`, `AdminAuditLog`.
- **Concurrency & Safety**: Atomic stock deduction (`UPDATE "Product" SET stock = stock - qty WHERE id = $1 AND stock >= $qty RETURNING stock`) inside ordered `$transaction` loops prevents negative stock races; atomic coupon `usageCount < usageLimit` updates prevent oversubscribed promo redemptions; duplicate orders rejected via `Order.idempotencyKey @unique`.

See [docs/DATABASE.md](docs/DATABASE.md) for full column mappings, indexes, and the Mermaid ER diagram.

---

## F. API Summary

All endpoints return JSON (`Cache-Control: private, no-store`), validate payloads with Zod / strict parsers, and enforce backend auth on protected routes:
- **Public Storefront APIs**: `GET /api/health`, `GET /api/products`, `GET /api/categories`, `GET /api/settings`, `GET /api/reviews`, `POST /api/reviews`, `POST /api/stock-alerts`, `POST /api/contact`, `POST /api/coupons/validate`, `POST /api/orders`, `GET /api/orders/track`, `POST /api/upload` (`context=reviews` requires user session; `products`/`logos` require admin session).
- **Customer Auth & Account APIs**: `POST /api/auth/{register,login,logout,forgot-password,reset-password,change-password}`, `GET /api/auth/session`, `GET/PATCH /api/user/profile`, `GET/POST/DELETE /api/user/addresses`, `GET /api/user/orders`, `POST /api/user/orders/[id]/cancel`, `GET/POST/DELETE /api/user/wishlist`.
- **Admin APIs**: `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/orders`, `GET /api/admin/orders/[id]`, cursor-streamed CSV exports (`GET /api/admin/{orders,products,inventory,users,audit}/export`), plus `POST/PATCH/DELETE` mutations on `/api/products*`, `/api/categories*`, `/api/upload*`, and `app/admin/actions.ts` Server Actions.

See [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) for full schemas, auth rules, and response codes.

---

## G. Setup, Test, Benchmark & Deployment Commands

### Prerequisites
- Node.js **20.x** (matching `.env.example` / `amplify.yml`)
- **PostgreSQL 16** running locally (`postgresql://admin:admin@localhost:5432/luxemoon`) or remote Postgres/RDS URL
- Google Chrome / Chromium (optional, required only for `test:e2e` and `test:prod`)

### Local Installation & Setup
```bash
# 1. Install dependencies & generate Prisma Client
npm install
npx prisma generate

# 2. Configure environment (.env from .env.example)
cp .env.example .env
# Edit DATABASE_URL, JWT_SECRET (>=32 chars), ADMIN_EMAIL, ADMIN_PASSWORD

# 3. Push schema (or apply migrations) & seed starter catalog
npx prisma db push
npm run seed

# 4. Run development server (http://127.0.0.1:3000)
npm run dev
```

### Verification, 10K Scale Benchmark & Load Testing
```bash
# Static checks & unit tests
npm run typecheck
npm run lint
npm run test:unit

# Production standalone build + launch
npm run build
PORT=3000 HOSTNAME=127.0.0.1 npm run start

# Functional & E2E verification against running server
TEST_BASE_URL=http://127.0.0.1:3000 npm run test:auth-flow
TEST_BASE_URL=http://127.0.0.1:3000 npm run test:e2e
TEST_BASE_URL=http://127.0.0.1:3000 npm run test:prod

# Seed 10,000 products, users, orders, inventory logs & audit logs, run 10-500 concurrency load test, then clean up
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts
TEST_BASE_URL=http://127.0.0.1:3000 node scripts/load-test.mjs
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts --clean
npm run seed
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for AWS Amplify build steps, required environment variables, database migration workflow, and troubleshooting.
