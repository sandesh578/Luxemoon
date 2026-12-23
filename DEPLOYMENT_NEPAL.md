# Luxe Moon Nepal — Production Deployment & Operations Guide (Free-Tier Stack)

This guide covers running **Luxe Moon Nepal** locally with PostgreSQL 16 and deploying the production build on **AWS Amplify SSR** + **Free-Tier Managed PostgreSQL** (`ap-southeast-1` Singapore).

---

## 1. Local Development Setup (macOS + PostgreSQL 16)

1. **Install & Start PostgreSQL 16** (if not installed):
   ```bash
   brew install postgresql@16
   brew services start postgresql@16
   ```
2. **Create Role & Database**:
   ```bash
   psql postgres -c "CREATE ROLE admin WITH LOGIN SUPERUSER PASSWORD 'admin';"
   createdb -O admin luxemoon
   ```
3. **Configure `.env`** (copy from `.env.example` and replace secrets):
   - Generate `JWT_SECRET`: `openssl rand -hex 32`
   - Set `DATABASE_URL="postgresql://admin:admin@localhost:5432/luxemoon?schema=public"`
   - Set `DIRECT_URL="postgresql://admin:admin@localhost:5432/luxemoon?schema=public"`
   - Set `ADMIN_EMAIL` & `ADMIN_PASSWORD`
4. **Sync Schema & Seed Nepal Catalog**:
   ```bash
   npm install
   npx prisma db push
   npm run seed
   ```
5. **Run Locally**:
   ```bash
   npm run dev
   ```

---

## 2. Free-Tier Production Stack

| Component | Free Provider | Recommended Region / Tier | Notes |
| :--- | :--- | :--- | :--- |
| **Frontend + SSR** | **AWS Amplify Hosting** | `ap-southeast-1` (Singapore) | Uses `amplify.yml` + Next.js `standalone` + CloudFront CDN |
| **PostgreSQL** | **Neon** (`neon.tech`) or **Supabase** | `ap-southeast-1` (Singapore) | Use pooled URL for `DATABASE_URL` (`?pgbouncer=true`) and direct URL for `DIRECT_URL` |
| **Media CDN** | **Cloudinary** | Free (25 credits/mo) | Automatic `f_auto,q_auto` transforms via `lib/image.ts` |
| **WhatsApp Orders** | **WhatsApp `wa.me` Engine** | Free & Unlimited | Saves tracked `WHATSAPP` orders in Postgres + opens pre-filled order slip |
| **Transactional Email** | **Resend** | Free (3,000 emails/mo) | Optional; graceful mock fallback when `RESEND_API_KEY` is empty |
| **Lambda Keep-Warm** | **UptimeRobot** | Free (5-min monitor) | Ping `https://<your-domain>/api/health` every 5 minutes |

---

## 3. AWS Amplify Environment Variables

Set these in **AWS Amplify Console → App Settings → Environment Variables** for branch `feat/luxemoon-nepal` (or `aws-amplify`):

- `_LIVE_UPDATES`: `[{"pkg":"node","type":"nvm","version":"20"}]`
- `DATABASE_URL`: Pooled PostgreSQL connection string (SSL required)
- `DIRECT_URL`: Direct PostgreSQL connection string (used by Prisma CLI)
- `JWT_SECRET`: 64-char random hex secret (`openssl rand -hex 32`)
- `ADMIN_EMAIL`: Store admin email
- `ADMIN_PASSWORD`: Strong admin password
- `NEXT_PUBLIC_SITE_URL`: `https://www.luxemoonbeauty.com` (or your Nepal domain)
- `NEXT_PUBLIC_APP_ENV`: `production`
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `RESEND_API_KEY` (optional)
- `SPARROW_SMS_TOKEN` (optional, for Nepal SMS notifications)

### First-Time Cloud Database Bootstrap
Once your Neon/Supabase Postgres is created, run locally with the cloud `DATABASE_URL`/`DIRECT_URL`:
```bash
npx prisma db push
npm run seed
```

---

## 4. Post-Deploy Store Configuration (`/admin/settings`)

1. Log in to `/admin/login`.
2. Go to **Settings → Contact & Social**:
   - Set your official **WhatsApp Business Number** (e.g., `+977 98XXXXXXXX`).
   - Upload your **Fonepay / eSewa / Khalti Merchant QR Image** and instructions.
   - Verify **Enable Instant WhatsApp Ordering** and **Enable Fonepay / eSewa QR at Checkout** are ON.
3. Go to **Settings → Delivery**:
   - Confirm `NPR` currency, Inside Valley delivery fee (`0`), Outside Valley (`150`), and Free Delivery threshold (`5000`).
4. Verify `/api/health?db=1` returns `{"status":"ok","db":"connected"}`.
