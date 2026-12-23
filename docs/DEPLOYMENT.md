# Setup, Deployment & Operations Guide (`docs/DEPLOYMENT.md`)

---

## 1. Prerequisites

- **Node.js**: `20.x` (pinned in `amplify.yml` via `nvm install 20`)
- **Database**: **PostgreSQL 16** (local service or managed AWS RDS / Supabase Postgres with pooled connection URL)
- **Package Manager**: `npm`

---

## 2. Environment Variables

Configure these in `.env` locally (copied from `.env.example`) and in **AWS Amplify Console -> App Settings -> Environment Variables** (variables without `NEXT_PUBLIC_` remain server-only):

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string (`postgresql://USER:PASS@HOST:5432/DB?schema=public`) |
| `JWT_SECRET` | Yes | Cryptographic signing secret (`>= 32` characters, e.g. `openssl rand -hex 32`) |
| `ADMIN_EMAIL` | Yes | Admin console login email |
| `ADMIN_PASSWORD` | Yes | Strong admin login password |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical HTTPS origin (e.g., `https://www.luxemoonbeauty.com`) |
| `NEXT_PUBLIC_APP_ENV` | Optional | `development` or `production` |
| `NEXT_DIST_DIR` | Optional | Build directory (default `.next`) |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Optional | Cloudinary cloud name for image/video uploads |
| `CLOUDINARY_API_KEY` | Optional | Server API key for signed uploads & asset deletion |
| `CLOUDINARY_API_SECRET` | Optional | Server API secret for upload signature generation |
| `RESEND_API_KEY` | Optional | Transactional order/reset email key via Resend (`RESEND_FROM_EMAIL` / sender config) |
| `SPARROW_SMS_TOKEN` | Optional | Nepal SMS notification token via SparrowSMS |

---

## 3. Local Development & Standalone Production Run

```bash
# 1. Install dependencies & generate Prisma Client
npm install
npx prisma generate

# 2. Apply schema & seed baseline catalog (3-product core + settings + homepage)
npx prisma migrate deploy   # or `npx prisma db push` for fresh local DB
npm run seed

# 3. Development server
npm run dev

# 4. Production build & standalone server
npm run build
PORT=3000 HOSTNAME=127.0.0.1 npm run start
```

Verify server & DB readiness:
```bash
curl -f "http://127.0.0.1:3000/api/health?db=1"
```

---

## 4. Database Migrations & Seed Scripts

- **Production migrations**: Always execute `npx prisma migrate deploy` against the target database prior to or during release. Migration SQL files live in `prisma/migrations/` (latest: `20261213_enterprise_upgrade`).
- **Core seed**: `npm run seed` (`prisma/seed.ts`) safely initializes `SiteConfig`, `HomepageContent`, `Category`, core Luxe Moon products, and defaults.
- **10K Benchmark seed / cleanup**:
  ```bash
  npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts
  npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts --clean
  ```

---

## 5. AWS Amplify Deployment (`amplify.yml`)

1. Ensure `amplify.yml` matches the configured environment variables (`printenv | grep -E ... > .env.production`).
2. **Important Note on `SPARROW_SMS_TOKEN`**: If SMS alerts are used in Amplify production, add `SPARROW_SMS_TOKEN` (and any `RESEND_FROM_EMAIL`) to the `printenv | grep -E` list inside `amplify.yml` line 16 so it is written into `.env.production` at build time.
3. Build executes:
   - `npm install && npx prisma generate`
   - `NODE_OPTIONS="--max-old-space-size=8192"`
   - `npm run build` (`next build && node scripts/prepare-standalone.js`, copying `.next/static` and `public/` into `.next/standalone/`)
   - Deploys `.next/**/*` artifacts with `next.config.ts` CloudFront CDN caching headers (`s-maxage=60, stale-while-revalidate=300` for storefronts; `private, no-store` for `/api`, `/admin`, `/account`, `/checkout`).

---

## 6. Operational Runbook & Troubleshooting

- **Missing `.env` / JWT Errors**: If `/api/admin/login` or SSR throws `JWT_SECRET` validation errors, verify `.env` or `.next/standalone/.env` exists with `JWT_SECRET` (`>= 32` chars).
- **Database Connection Pool Limits in Serverless**: On high traffic spikes under Lambda/Amplify SSR, configure PostgreSQL `connection_limit` in `DATABASE_URL` or terminate serverless connections through PgBouncer / AWS RDS Proxy.
- **`LoginAttempt` Growth Cleanup**: Periodically prune expired rows in production:
  ```sql
  DELETE FROM "LoginAttempt" WHERE "createdAt" < NOW() - INTERVAL '30 days';
  ```
- **Email/SMS Unconfigured Notice**: When `RESEND_API_KEY` or `SPARROW_SMS_TOKEN` is blank, orders still succeed (`NotificationLog` records skipped/error cleanly without rolling back customer orders), and admins can inspect notification logs per order inside `/admin` (`View Details`).
