# Luxe Moon Nepal — Production Deployment, Migration & Recovery Guide

This guide covers building, deploying, migrating, backing up, and rolling back **Luxe Moon Nepal** on **AWS Amplify Hosting (Next.js SSR Standalone)** backed by **PostgreSQL** and **Cloudinary**.

---

## 1. Required Environment Variables

See `.env.example` for the baseline template. Configure every required server & build variable in **AWS Amplify Console -> App settings -> Environment variables** (scoped to the `luxemoonNepal` branch as needed):

### Core & Database
- `DATABASE_URL`: Pooled PostgreSQL connection string used by the Next.js standalone runtime (e.g., Prisma Postgres / Supabase / RDS PgBouncer pooler with `?sslmode=require`).
- `DIRECT_URL`: Direct non-pooled PostgreSQL connection string required for `npx prisma db push` and `npx prisma migrate deploy`.
- `NEXT_PUBLIC_SITE_URL`: Canonical HTTPS origin (e.g. `https://luxemoonnepal.d226t1rmntoblu.amplifyapp.com` or custom domain). Used by `assertSameOrigin()`, metadata, `sitemap.xml`, and `robots.txt`.
- `NEXT_PUBLIC_APP_ENV`: Set to `production`.

### Authentication & Admin
- `JWT_SECRET`: High-entropy 32+ byte secret (`openssl rand -hex 32`) for HS256 signing of customer sessions, admin sessions, and order confirmation receipt cookies.
- `ADMIN_EMAIL`: Production administrator email (strictly validated against JWT claim on every admin request).
- `ADMIN_PASSWORD`: Strong production administrator password.

### Media Storage & Video Showcase Limits (Cloudinary)
- `CLOUDINARY_URL` or (`NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) for signed direct uploads and reference-checked deletion from the admin panel (`luxemoon/products`, `luxemoon/videos`, `luxemoon/posters`, `luxemoon/logos`, `luxemoon/reviews`).
- Optional upload ceiling overrides (`lib/upload-config.ts`):
  - `MAX_IMAGE_UPLOAD_MB` (default `10`)
  - `MAX_VIDEO_UPLOAD_MB` (default `50`)
  - `MAX_VIDEO_DURATION_SECONDS` (default `180`)
  - Recommended upload format: portrait `9:16` H.264 MP4 (or MOV/WebM) with `JPG`/`PNG`/`WebP` poster image.

### Optional Transactional Notifications
- `RESEND_API_KEY` & `RESEND_FROM_EMAIL`: Resend transactional emails for order confirmations, contact messages, password resets, and stock alerts.
- `SPARROW_SMS_TOKEN` & `SPARROW_SMS_FROM`: Sparrow SMS gateway credentials for Nepal SMS alerts.

---

## 2. Database Setup, Migrations & Indexes

Run database schema synchronization and trigram index setup against the production `DIRECT_URL` **before** or during release promotion:

```bash
# Verify connectivity and additive schema updates (includes 20261225_shoppable_video_showcase & 20261225_homepage_config_polish)
npx prisma generate
npx prisma db push --accept-data-loss=false

# Or when using versioned migrations from a clean migration baseline:
# npx prisma migrate deploy

# 2. Apply PostgreSQL pg_trgm extension + GIN trigram search indexes (idempotent)
node scripts/apply-trgm-indexes.js

# 3. Initial brand seed (safe upsert on fresh databases)
npm run seed
```

> **Note**: Do **not** run `scripts/seed-scale-10k.ts` against production; it is strictly for non-production 10K benchmarking (`--clean` removes synthetic `SCALE10K_` records).

---

## 3. Build, Artifact Ceiling & Amplify Configuration

`amplify.yml` handles Node 20 activation, `npx prisma generate`, injecting runtime env vars into `.env.production` / `.next/standalone/.env.production`, building, and copying `public` + `.next/static` via `scripts/prepare-standalone.js`.

- **Build command**: `npm run build` (`next build && node scripts/prepare-standalone.js`)
- **Artifact ceiling**: AWS Amplify limits Next.js standalone outputs to **`230,686,720` bytes (~220 MiB)**. Always verify locally before pushing:
  ```bash
  npm run typecheck && npm run lint && npm run test:unit
  npm run build && du -sh .next/standalone
  ```
- **Edge cache headers (`customHttp.yml` & `next.config.ts`)**:
  - `/_next/static/**` & `/products/**`: long-lived public edge cache (`max-age=31536000, immutable` / `max-age=604800, stale-while-revalidate=86400`).
  - `/api/**`, `/admin/**`, `/order-confirmation/**`: `private, no-store` (except `/api/settings`, which uses `s-maxage=15, stale-while-revalidate=60` public non-sensitive storefront config).

---

## 4. Local End-to-End & Load Verification Commands

```bash
# Static checks & unit tests
npm run typecheck
npm run lint
npm run test:unit

# Start production standalone server locally (requires Postgres running on DATABASE_URL)
set -a && . ./.env && set +a
PORT=3099 HOSTNAME=127.0.0.1 node .next/standalone/server.js

# Run smoke, auth, Playwright E2E, and production-grade test suites against 127.0.0.1:3099
TEST_BASE_URL=http://127.0.0.1:3099 npm run test:smoke
TEST_BASE_URL=http://127.0.0.1:3099 npm run test:auth-flow
TEST_BASE_URL=http://127.0.0.1:3099 npm run test:e2e
TEST_BASE_URL=http://127.0.0.1:3099 npm run test:prod
TEST_BASE_URL=http://127.0.0.1:3099 npm run test:video

# Optional 10K dataset + progressive concurrency benchmark (local/staging only)
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts
TEST_BASE_URL=http://127.0.0.1:3099 node scripts/load-test.mjs
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-scale-10k.ts --clean
```

---

## 5. Backups, Health Checks & Rollback Procedure

### Backups
1. Enable automated daily snapshots / PITR on your managed PostgreSQL provider (`db.prisma.io`, RDS, or Supabase).
2. Manual pre-release logical backup:
   ```bash
   pg_dump "$DIRECT_URL" --format=custom --no-owner --no-acl --file="luxemoon-backup-$(date +%Y%m%d-%H%M%S).dump"
   ```
3. Restore verification (run against a staging database):
   ```bash
   pg_restore --clean --if-exists --no-owner --no-acl -d "$STAGING_DIRECT_URL" luxemoon-backup-YYYYMMDD-HHMMSS.dump
   ```

### Health Check
- `GET /api/health` verifies database connectivity and returns HTTP `200` when healthy (`503` on database failure).

### Rollback
1. **Application Rollback (AWS Amplify)**: Open **Amplify Console -> `luxemoonNepal` -> Deployments**, select the last known healthy deployment, and click **Redeploy this version** (or revert the commit in Git and push).
2. **Database Recovery**: Because schema changes are additive (nullable columns and `CREATE INDEX IF NOT EXISTS` / B-tree indexes), application rollbacks work cleanly without down-migrations; for destructive corruption scenarios, restore the pre-release `.dump` snapshot or provider PITR timestamp.
