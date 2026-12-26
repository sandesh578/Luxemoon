# Deployment & Rollback Guide — Luxe Moon Nepal (AWS Amplify + Prisma Postgres)

**Branch:** `luxemoonNepal`  
**Build Spec:** `amplify.yml` (`scripts/write-prod-env.js`, `npm run build`, `next.config.ts` `output: "standalone"`)

---

## 1. Pre-Deployment Database Migration Check

Never reset, drop, or seed a live production database with development fixtures. Before pushing commits that include schema changes (only additive changes exist in `prisma/schema.prisma`):

```bash
DATABASE_URL="<POOLER_URL>" DIRECT_URL="<DIRECT_URL>" npx prisma migrate status
# If deploying additive schema updates from local with verified backup first:
DATABASE_URL="<POOLER_URL>" DIRECT_URL="<DIRECT_URL>" npx prisma db push --accept-data-loss=false
DATABASE_URL="<POOLER_URL>" DIRECT_URL="<DIRECT_URL>" node scripts/apply-trgm-indexes.js
```

Take a database snapshot in Prisma Postgres / Supabase before running any schema sync.

---

## 2. Required AWS Amplify Environment Variables

Set these on branch `luxemoonNepal` in Amplify Console (`Environment variables`) — **do not commit values**:
- `DATABASE_URL` (pooled PostgreSQL connection string with `?sslmode=require`)
- `DIRECT_URL` (direct non-pooled PostgreSQL connection string for Prisma CLI)
- `JWT_SECRET` (high-entropy secret, `>= 32` chars)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_URL`
- `NEXT_PUBLIC_SITE_URL` (`https://<your-domain>`)
- `NEXT_PUBLIC_APP_ENV` (`production`)
- Optional transactional channels: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SPARROW_SMS_TOKEN`, `SPARROW_SMS_FROM`

---

## 3. Safe Push & Live Post-Deploy Verification

```bash
git status -sb
git push origin luxemoonNepal
```

After Amplify finishes deploying:
1. Check `GET https://<live-domain>/api/health` -> expects `200`.
2. Verify homepage `/`, `/shop`, `/products/anti-hair-fall-shampoo`, `/login`, `/admin/login` load cleanly (`200`), hero & product images render crisply, and mobile (`390px`) has zero overflow.
3. Verify admin login on `/admin/login`, update Settings/QR payment image, upload a Cloudinary reel in `/admin/videos`, and place + cancel one controlled test order in `/admin`.

---

## 4. Rollback Procedure

- **App Rollback (Zero-downtime):** In AWS Amplify Console -> Deployments -> select the last known healthy deployment and click **Redeploy this version** (or `git revert <commit-sha>` and push `luxemoonNepal`).
- **Database Rollback:** Restore from the pre-deploy point-in-time snapshot in Prisma Postgres if a schema migration ever needs reversal.
