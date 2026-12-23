# Performance Engineering Report (`docs/PERFORMANCE_REPORT.md`)

All metrics below were measured directly against the production **Next.js `15.5.29` standalone build** (`NODE_ENV=production`) backed by local **PostgreSQL 16** with **10,004 products, 10,002 users, 10,003 orders, 10,024 inventory logs, and 10,003 admin audit logs** active in the database.

---

## 1. Key Performance Bottlenecks Eliminated

1. **Unbounded Catalog Loading (`/shop`, `/category/[slug]`, `/admin/orders/new`, `/admin/coupons`, `/admin/products/[id]`)**:
   - *Before*: Storefront shop and admin forms fetched full `Product[]` arrays into browser/SSR memory, which would stall rendering and blow up RSC JSON payloads at 10,000 products.
   - *After*: Storefront `/shop` & `/category/[slug]` perform server-side PostgreSQL pagination (`24` products/page) with selective field projection (`select`). Admin pickers use debounced `ProductSearchPicker` (`12` results/query via `/api/products?paginated=1&includeAll=1`).
2. **N+1 Currency Conversion Loop (`updateSiteConfig` in `app/admin/actions.ts`)**:
   - *Before*: Switching between USD and NPR looped over every product row and executed individual `prisma.product.update()` queries.
   - *After*: Single parameterized atomic `UPDATE "Product"` + `UPDATE "SiteConfig"` inside `prisma.$transaction`, scaling to 10,000+ products in one round trip.
3. **Unpaginated Admin Audit Log (`/admin/audit`) & Unstreamed CSV Exports**:
   - *Before*: `/admin/audit` capped blindly at `take: 100` (hiding history); `/api/admin/orders/export` buffered all rows in JS memory before response.
   - *After*: All admin tables (`/admin`, `/admin/products`, `/admin/inventory`, `/admin/users`, `/admin/coupons`, `/admin/reviews`, `/admin/messages`, `/admin/audit`) execute DB-level pagination, filtering, and search; all 4 export endpoints stream CSV in 500-row cursor chunks.
4. **Missing Scale Indexes**:
   - Added composite PostgreSQL indexes in `prisma/schema.prisma` (`migration 20261213_enterprise_upgrade`) covering storefront active+sorted product scans, order channel/payment/date filters, `InventoryLog` ledgers, `Coupon` active/expiry queries, and `AdminAuditLog` searches.

---

## 2. Measured Response Times at 10,000+ Records

Test condition: Local Mac host, standalone server (`node .next/standalone/server.js` on port `3099`), PostgreSQL 16 warm pool (`22` active connections observed), single-client timing via `scripts/load-test.mjs` while database held 10K+ records per major table:

| Endpoint / Page | Target | Measured Time (10K+ Rows) | Payload Size | Status |
|---|---:|---:|---:|---|
| `GET /` (Storefront Homepage) | < 2,000 ms | **5.0 ms** | 152.5 KB | Pass |
| `GET /shop` (10K products, page 1) | < 1,000 ms | **6.9 ms** | 56.9 KB | Pass |
| `GET /shop?page=25&q=Keratin` (10K deep search) | < 500 ms | **36.0 ms** | 107.8 KB | Pass |
| `GET /api/products?suggest=1&q=Scale` (Search suggest) | < 200 ms | **11.9 ms** | 1.5 KB | Pass |
| `GET /admin` (10K orders Command Center) | < 2,000 ms | **27.5 ms** | 199.1 KB | Pass |
| `GET /api/admin/orders?page=40&source=WHATSAPP` | < 500 ms | **9.9 ms** | 16.2 KB | Pass |
| `GET /api/admin/orders?search=SCALE10K_Order_9999` | < 500 ms | **15.6 ms** | 0.7 KB | Pass |
| `GET /api/admin/orders/export` (10,003 rows streamed CSV) | N/A (Stream) | **341.3 ms** | 2,539.5 KB | Pass |
| `GET /admin/products?page=20` | < 1,000 ms | **17.7 ms** | 135.1 KB | Pass |
| `GET /admin/inventory?page=20` | < 1,000 ms | **10.2 ms** | 62.8 KB | Pass |
| `GET /admin/inventory?tab=ledger&page=20` (10K+ logs) | < 1,000 ms | **5.9 ms** | 66.3 KB | Pass |
| `GET /admin/users?page=20` (10K+ customers) | < 1,000 ms | **10.7 ms** | 127.0 KB | Pass |
| `GET /admin/audit?page=20` (10K+ audit rows) | < 1,000 ms | **7.3 ms** | 78.8 KB | Pass |
| `GET /admin/coupons` | < 1,000 ms | **4.3 ms** | 35.1 KB | Pass |
| `GET /admin/transformations` | < 1,000 ms | **3.6 ms** | 33.6 KB | Pass |

---

## 3. Frontend Bundle & Resource Footprint

Measured directly from `npm run build` (`Next.js 15.5.29`):
- **Shared First Load JS across all routes**: **103 KB** (`chunks/1255` 46.6 KB + `chunks/4bd1` 54.2 KB + 2.26 KB shared)
- **Middleware Edge Bundle**: **39.5 KB**
- **Key Route First Load JS**:
  - `/` (Storefront Home, ISR 5m): **135 KB** (`7.08 KB` route JS)
  - `/shop` (Server-paginated catalog): **123 KB** (`4.52 KB` route JS)
  - `/products/[slug]` (SSG + ISR 5m): **140 KB** (`11.7 KB` route JS)
  - `/checkout`: **132 KB** (`9.09 KB` route JS)
  - `/admin` (Command Center): **136 KB** (`13.3 KB` route JS)
  - `/admin/inventory`: **121 KB** (`4.87 KB` route JS)
  - `/admin/users`, `/admin/audit`, `/admin/customers`: **107 KB** (`181 B` client JS — predominantly Server-rendered!)
- **Server Runtime Memory & DB Pool (observed post 10K load test)**:
  - Next.js Standalone Node Process (`PID 4504`): **434,672 KB (~424.5 MB RSS)**
  - PostgreSQL Database Connections (`pg_stat_activity`): **22**
- **Notice**: Core Web Vitals (`LCP`, `CLS`, `INP`) in remote browser environments were not separately profiled via Lighthouse in this local headless run; Next.js `next/font` self-hosting, `next/image` with `qualities: [60, 75, 85]`, and CDN `s-maxage=60` headers are active by configuration.
