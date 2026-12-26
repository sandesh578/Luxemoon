import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';
import { PrismaClient } from '@prisma/client';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@luxemoonnepal.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'LuxeMoon@Nepal2026!';

const prisma = new PrismaClient();

function resolveChromePath() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('No Chrome/Chromium binary found.');
}

async function timedFetch(url, options) {
  const start = performance.now();
  const res = await fetch(url, options);
  const body = await res.text();
  const ms = Math.round(performance.now() - start);
  return { res, body, ms };
}

async function run() {
  const seedTag = `E2EPROD_${crypto.randomBytes(3).toString('hex')}`;
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    // ─── 1. SECURITY HEADERS, SITEMAP, ROBOTS & UNAUTHENTICATED GUARDS ───
    console.log('1. Verifying security headers, CDN cache headers, sitemap.xml, robots.txt & auth guards...');
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    assert.equal(homeRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(homeRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(homeRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const homeCacheControl = homeRes.headers.get('cache-control') || '';
    assert.ok(homeCacheControl.includes('public') && homeCacheControl.includes('s-maxage='), 'Home missing CDN s-maxage');

    const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    const sitemapXml = await sitemapRes.text();
    assert.equal(sitemapXml.includes('/products/nano-botox-3-step-combo'), true);

    const robotsRes = await fetch(`${BASE_URL}/robots.txt`);
    assert.equal(robotsRes.status, 200);

    for (const protectedApi of [
      '/api/admin/orders',
      '/api/admin/orders/export',
      '/api/categories/fake-id',
      '/api/products/fake-id',
      '/api/user/profile',
      '/api/user/addresses',
      '/api/user/orders',
    ]) {
      const r = await fetch(`${BASE_URL}${protectedApi}`);
      assert.equal(r.status, 401, `${protectedApi} must return 401 when unauthenticated, got ${r.status}`);
    }

    // ─── 2. ORDER EDGE CASES: HONEYPOT, IDEMPOTENCY, REGION MISMATCH, STOCK GUARD ───
    console.log('2. Verifying honeypot, idempotency, province/district mismatch & stock boundary...');
    const products = await (await fetch(`${BASE_URL}/api/products`)).json();
    const shampoo = products.find((p) => p.slug === 'anti-hair-fall-shampoo') || products[0];
    const beforeProd = await prisma.product.findUnique({ where: { id: shampoo.id }, select: { stock: true } });

    // Honeypot
    const botRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customerName: `${seedTag} Bot`,
        phone: '9841000001',
        address: 'Bot Street',
        isInsideValley: true,
        website: 'http://spam.example.com',
        items: [{ productId: shampoo.id, quantity: 1 }],
      }),
    });
    assert.equal(botRes.status, 200);
    const botJson = await botRes.json();
    assert.ok(String(botJson.id).startsWith('bot-'));

    // Province/District mismatch
    const mismatchRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customerName: `${seedTag} Mismatch`,
        phone: '9841000002',
        province: 'Bagmati',
        district: 'Kaski',
        address: 'Somewhere',
        isInsideValley: false,
        items: [{ productId: shampoo.id, quantity: 1 }],
      }),
    });
    assert.equal(mismatchRes.status, 400);

    // Over-stock rejection (max quantity schema is 100; force stock check via 100 or qty > stock)
    const overStockRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        customerName: `${seedTag} Overstock`,
        phone: '9841000003',
        province: 'Bagmati',
        district: 'Kathmandu',
        address: 'Thamel',
        isInsideValley: true,
        items: [{ productId: shampoo.id, quantity: 999 }],
      }),
    });
    assert.equal(overStockRes.status, 400);

    // Idempotency key replay (distinct simulated client IP)
    const idemKey = `idem_${seedTag}_${Date.now()}`;
    const orderPayload = {
      customerName: `${seedTag} Idempotent`,
      phone: '9841000004',
      province: 'Bagmati',
      district: 'Kathmandu',
      address: 'Patan Durbar',
      isInsideValley: true,
      idempotencyKey: idemKey,
      items: [{ productId: shampoo.id, quantity: 2 }],
    };
    const firstOrderRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(firstOrderRes.status, 200);
    const firstOrder = await firstOrderRes.json();

    const replayRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
      body: JSON.stringify(orderPayload),
    });
    assert.equal(replayRes.status, 200);
    const replayOrder = await replayRes.json();
    assert.equal(replayOrder.id, firstOrder.id, 'Idempotent replay must return same order ID');

    const afterProd = await prisma.product.findUnique({ where: { id: shampoo.id }, select: { stock: true } });
    assert.equal(afterProd.stock, beforeProd.stock - 2, 'Stock must decrement once for idempotent replay');

    // ─── 3. COUPON LIFECYCLE + OVER-DISCOUNT CLAMPING + PER-USER LIMIT ───
    console.log('3. Testing Coupon Lifecycle (create, checkout apply, per-user limit, >= 0 clamping)...');
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    const pageErrors = [];
    adminPage.on('pageerror', (e) => pageErrors.push(`admin: ${e.message}`));

    await adminPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.getByPlaceholder('admin@example.com').fill(ADMIN_EMAIL);
    await adminPage.getByPlaceholder('Enter your password').fill(ADMIN_PASSWORD);
    await adminPage.getByRole('button', { name: /Enter Admin/i }).click();
    await adminPage.waitForURL(`${BASE_URL}/admin`, { timeout: 15000 });
    await adminPage.waitForLoadState('networkidle');

    // Verify unauthenticated review upload now returns 401
    const unauthUploadRes = await fetch(`${BASE_URL}/api/upload`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ context: 'reviews', assetType: 'image' }),
    });
    assert.equal(unauthUploadRes.status, 401, '/api/upload context=reviews must reject unauthenticated callers with 401');

    // Create FIXED coupon via Admin Coupons UI
    const couponCode = `CNP${seedTag.slice(-4)}`.toUpperCase();
    await adminPage.goto(`${BASE_URL}/admin/coupons`, { waitUntil: 'networkidle' });
    await adminPage.getByRole('button', { name: /Create Coupon/i }).click();
    await adminPage.locator('div.fixed form input').nth(0).fill(couponCode);
    await adminPage.locator('div.fixed form input').nth(1).fill(`${seedTag} Promo`);
    await adminPage.locator('div.fixed form select').first().selectOption('FIXED');
    await adminPage.locator('div.fixed form input[type="number"]').first().fill('500');
    await adminPage.getByRole('button', { name: /Save Coupon/i }).click();
    await adminPage.waitForLoadState('networkidle');
    await adminPage.getByText(couponCode).first().waitFor({ state: 'visible', timeout: 10000 });

    // Customer context: Account Address + Checkout with Coupon + Contact + Review
    console.log('4. Testing Customer Address Autofill, Coupon Checkout, Contact Form & Review Submission...');
    const custCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const custPage = await custCtx.newPage();
    custPage.on('pageerror', (e) => pageErrors.push(`customer: ${e.message}`));

    const custEmail = `prod.${seedTag.toLowerCase()}@luxemoon.test`;
    const regRes = await custCtx.request.post(`${BASE_URL}/api/auth/register`, {
      data: { name: `${seedTag} Customer`, email: custEmail, phone: '9841998877', password: 'StrongPassword123!' },
    });
    assert.equal(regRes.status(), 200);

    // Save default address via API & verify checkout autofills it
    const addrRes = await custCtx.request.post(`${BASE_URL}/api/user/addresses`, {
      data: {
        fullName: `${seedTag} Customer`,
        phone: '9841998877',
        province: 'Bagmati',
        district: 'Kathmandu',
        city: 'Kathmandu',
        address: 'Jhamsikhel Ward 3',
        landmark: 'Near Cafe',
        isDefault: true,
      },
    });
    assert.equal(addrRes.status(), 200);

    await custPage.goto(`${BASE_URL}/products/anti-hair-fall-shampoo`, { waitUntil: 'networkidle' });
    await custPage.getByRole('button', { name: /ADD TO CART/i }).first().click();
    await custPage.getByRole('link', { name: /CHECKOUT NOW/i }).click();
    await custPage.waitForURL(/\/checkout/);
    await custPage.waitForLoadState('networkidle');

    // Verify autofill populated Jhamsikhel Ward 3
    await custPage.waitForFunction(
      () => document.querySelector('input[placeholder*="Street"]')?.value?.includes('Jhamsikhel')
    );

    // Apply coupon in CheckoutSummary
    await custPage.getByPlaceholder(/Enter code/i).fill(couponCode);
    await custPage.getByRole('button', { name: /Apply/i }).click();
    await custPage.getByText('Coupon applied successfully!').waitFor({ state: 'visible', timeout: 10000 });

    await custPage.getByRole('button', { name: /Place Order/i }).click();
    await custPage.waitForURL(/\/order-confirmation\/.+/, { timeout: 15000 });
    const couponOrderId = custPage.url().split('/order-confirmation/')[1];
    const couponOrderDb = await prisma.order.findUnique({ where: { id: couponOrderId } });
    assert.equal(Number(couponOrderDb.couponDiscount), 500);

    // Attempt per-user coupon reuse -> must reject 400
    const reuseRes = await custCtx.request.post(`${BASE_URL}/api/orders`, {
      headers: { 'x-forwarded-for': '198.51.100.20' },
      data: {
        customerName: `${seedTag} Customer`,
        phone: '9841998877',
        province: 'Bagmati',
        district: 'Kathmandu',
        address: 'Jhamsikhel Ward 3',
        isInsideValley: true,
        couponCode,
        items: [{ productId: shampoo.id, quantity: 1 }],
      },
    });
    assert.equal(reuseRes.status(), 400);

    // Over-discount FIXED coupon clamping (>= 0 check)
    const bigCouponCode = `BIG${seedTag.slice(-4)}`.toUpperCase();
    await prisma.coupon.create({
      data: {
        code: bigCouponCode,
        discountType: 'FIXED',
        discountValue: 999999,
        appliesToAll: true,
        perUserLimit: 5,
        isActive: true,
      },
    });
    const clampedRes = await custCtx.request.post(`${BASE_URL}/api/orders`, {
      headers: { 'x-forwarded-for': '198.51.100.21' },
      data: {
        customerName: `${seedTag} Clamped`,
        phone: '9841998866',
        province: 'Bagmati',
        district: 'Kathmandu',
        address: 'Baluwatar',
        isInsideValley: true,
        couponCode: bigCouponCode,
        items: [{ productId: shampoo.id, quantity: 1 }],
      },
    });
    assert.equal(clampedRes.status(), 200);
    const clampedOrder = await clampedRes.json();
    assert.ok(clampedOrder.total >= 0, `Total must never be negative, got ${clampedOrder.total}`);

    // Submit Review & Contact Message
    const reviewPost = await custCtx.request.post(`${BASE_URL}/api/reviews`, {
      data: {
        productId: shampoo.id,
        userName: `${seedTag} Reviewer`,
        address: 'Kathmandu',
        rating: 5,
        comment: `${seedTag} Amazing Nano Botox shine after first wash!`,
      },
    });
    assert.equal(reviewPost.status(), 200);

    const contactPost = await custCtx.request.post(`${BASE_URL}/api/contact`, {
      data: {
        name: `${seedTag} Contact`,
        email: custEmail,
        phone: '9841776655',
        subject: 'Product Query',
        message: `${seedTag} Can I use Nano Botox mask twice a week?`,
      },
    });
    assert.equal(contactPost.status(), 200);

    // Public order tracking verification
    const trackValid = await fetch(`${BASE_URL}/api/orders/track?orderId=${couponOrderId}&phone=9841998877`);
    assert.equal(trackValid.status, 200, 'Public /api/orders/track must succeed with matching phone');
    const trackInvalid = await fetch(`${BASE_URL}/api/orders/track?orderId=${couponOrderId}&phone=9800000000`);
    assert.equal(trackInvalid.status, 404, 'Public /api/orders/track must return 404 on wrong phone');

    // Customer Wishlist API (POST -> GET -> DELETE)
    const wishAdd = await custCtx.request.post(`${BASE_URL}/api/user/wishlist`, {
      data: { productId: shampoo.id },
    });
    assert.equal(wishAdd.status(), 201);
    const wishListRes = await custCtx.request.get(`${BASE_URL}/api/user/wishlist`);
    assert.equal(wishListRes.status(), 200);
    const wishJson = await wishListRes.json();
    assert.equal(wishJson.items.some((i) => i.productId === shampoo.id), true);
    const wishDel = await custCtx.request.delete(`${BASE_URL}/api/user/wishlist?productId=${shampoo.id}`);
    assert.equal(wishDel.status(), 200);

    // Self-service order cancellation (stock restore + InventoryLog)
    const stockBeforeCancel = (await prisma.product.findUnique({ where: { id: shampoo.id }, select: { stock: true } })).stock;
    const cancelRes = await custCtx.request.post(`${BASE_URL}/api/user/orders/${couponOrderId}/cancel`, {
      data: { reason: `${seedTag} Changed mind` },
    });
    assert.equal(cancelRes.status(), 200, 'Customer cancel of PENDING order must return 200');
    const stockAfterCancel = (await prisma.product.findUnique({ where: { id: shampoo.id }, select: { stock: true } })).stock;
    assert.equal(stockAfterCancel, stockBeforeCancel + 1, 'Customer order cancellation must restore product stock');
    const cancelInvLog = await prisma.inventoryLog.findFirst({
      where: { productId: shampoo.id, orderId: couponOrderId, reason: 'ORDER_CANCELLED', note: { contains: seedTag } },
    });
    assert.ok(cancelInvLog, 'Customer cancellation must write an InventoryLog entry');

    // Change password API validation (wrong current -> 400, valid -> 200)
    const badPwdRes = await custCtx.request.post(`${BASE_URL}/api/auth/change-password`, {
      data: { currentPassword: 'WrongPassword!', newPassword: 'UpdatedPassword123!' },
    });
    assert.equal(badPwdRes.status(), 400);
    const goodPwdRes = await custCtx.request.post(`${BASE_URL}/api/auth/change-password`, {
      data: { currentPassword: 'StrongPassword123!', newPassword: 'UpdatedPassword123!' },
    });
    assert.equal(goodPwdRes.status(), 200);
    await custCtx.close();

    // ─── 5. ADMIN MODERATION (REVIEWS, MESSAGES, BLACKLIST, MANUAL ORDER, BULK) ───
    console.log('5. Testing Admin Reviews Approval, Messages Resolution, Blacklist & Manual Order...');
    await adminPage.goto(`${BASE_URL}/admin/reviews?filter=PENDING`, { waitUntil: 'networkidle' });
    await adminPage.getByText(`${seedTag} Reviewer`).first().waitFor({ state: 'visible' });
    await adminPage.locator('button[title="Approve"]').first().click();
    await adminPage.getByText('Review approved').waitFor({ state: 'visible', timeout: 10000 });

    await adminPage.goto(`${BASE_URL}/admin/messages?status=UNRESOLVED`, { waitUntil: 'networkidle' });
    await adminPage.getByText(`${seedTag} Contact`).first().waitFor({ state: 'visible' });
    await adminPage.locator('button[title="Mark as Resolved"]').first().click();
    await adminPage.getByText('Message marked as Resolved').waitFor({ state: 'visible', timeout: 10000 });

    // Blacklist test
    await adminPage.goto(`${BASE_URL}/admin/customers`, { waitUntil: 'networkidle' });
    await adminPage.getByPlaceholder(/Phone number/i).fill('+977 9899887766');
    await adminPage.getByPlaceholder(/Reason for blocking/i).fill(`${seedTag} Spam COD`);
    await adminPage.getByRole('button', { name: /Block Phone/i }).click();
    await adminPage.getByText('9899887766').first().waitFor({ state: 'visible', timeout: 10000 });

    const blockedOrderRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.30' },
      body: JSON.stringify({
        customerName: 'Blocked Buyer',
        phone: '9899887766',
        province: 'Bagmati',
        district: 'Kathmandu',
        address: 'Thamel',
        isInsideValley: true,
        items: [{ productId: shampoo.id, quantity: 1 }],
      }),
    });
    assert.equal(blockedOrderRes.status, 403, 'Blacklisted customer must be blocked with 403');

    // Verify 429 rate-limit enforcement on repeated orders from same IP
    for (let idx = 0; idx < 5; idx++) {
      await fetch(`${BASE_URL}/api/orders`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.40' },
        body: JSON.stringify({
          customerName: `${seedTag} RateLimit_${idx}`,
          phone: `984100090${idx}`,
          province: 'Bagmati',
          district: 'Kathmandu',
          address: 'Thamel',
          isInsideValley: true,
          idempotencyKey: `rl_${seedTag}_${idx}_${Date.now()}`,
          items: [{ productId: shampoo.id, quantity: 1 }],
        }),
      });
    }
    const rateLimitedRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.40' },
      body: JSON.stringify({
        customerName: `${seedTag} RateLimit_6`,
        phone: '9841000909',
        province: 'Bagmati',
        district: 'Kathmandu',
        address: 'Thamel',
        isInsideValley: true,
        idempotencyKey: `rl_${seedTag}_6_${Date.now()}`,
        items: [{ productId: shampoo.id, quantity: 1 }],
      }),
    });
    assert.equal(rateLimitedRes.status, 429, '6th order from same IP within 60s must return 429');

    // Manual order creation via UI (with CWE-1236 formula-injection check on CSV export)
    await adminPage.goto(`${BASE_URL}/admin/orders/new`, { waitUntil: 'networkidle' });
    await adminPage.locator('form input').nth(0).fill(`=SUM(1+1) ${seedTag} Manual`);
    await adminPage.getByPlaceholder('98XXXXXXXX').fill('9851001122');
    await adminPage.locator('form input').nth(2).fill('Durbarmarg');
    await adminPage.getByRole('button', { name: /Fonepay QR/i }).click();
    await adminPage.getByPlaceholder('Search catalog to add product...').fill(shampoo.name);
    await adminPage.getByRole('button', { name: new RegExp(shampoo.name, 'i') }).first().click();
    await adminPage.getByRole('button', { name: /Create Order/i }).click();
    await adminPage.waitForURL(`${BASE_URL}/admin`, { timeout: 15000 });
    await adminPage.getByText(`=SUM(1+1) ${seedTag} Manual`).first().waitFor({ state: 'visible', timeout: 10000 });

    // Verify Admin Dashboard 7D/30D trends, Receivables, Best-Sellers, Order Timeline & Inventory/Audit/Product CSV exports
    await adminPage.goto(`${BASE_URL}/admin`, { waitUntil: 'load' });
    await adminPage.getByText('Payment Receivables').first().waitFor({ state: 'visible' });
    await adminPage.getByText('Best-Selling Products').first().waitFor({ state: 'visible' });
    await adminPage.getByRole('button', { name: '7D', exact: true }).click();
    await adminPage.getByText('7-Day Sales Velocity').waitFor({ state: 'visible' });
    await adminPage.getByRole('button', { name: '30D', exact: true }).click();
    await adminPage.getByText('30-Day Sales Velocity').waitFor({ state: 'visible' });

    // Back-in-stock API validation + creation
    const badAlertRes = await fetch(`${BASE_URL}/api/stock-alerts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ productId: shampoo.id, contact: 'invalid' }),
    });
    assert.equal(badAlertRes.status, 400);
    const okAlertRes = await fetch(`${BASE_URL}/api/stock-alerts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.88' },
      body: JSON.stringify({ productId: shampoo.id, contact: `alert.${seedTag.toLowerCase()}@luxemoon.test` }),
    });
    assert.equal(okAlertRes.status, 201);

    // QR Payment proof verification separation check
    const qrProofRes = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.89' },
      body: JSON.stringify({
        customerName: `${seedTag} QRProof`,
        phone: '9841000888',
        province: 'Bagmati',
        district: 'Kathmandu',
        address: 'Lazimpat',
        isInsideValley: true,
        paymentMethod: 'QR_FONEPAY',
        paymentReference: 'FP-TEST-991',
        items: [{ productId: shampoo.id, quantity: 1 }],
      }),
    });
    assert.equal(qrProofRes.status, 200);
    const qrProofJson = await qrProofRes.json();
    const qrProofDb = await prisma.order.findUnique({ where: { id: qrProofJson.id } });
    assert.equal(qrProofDb?.paymentReceived, false, 'QR proof submission must NOT mark order as paid');
    assert.equal(qrProofDb?.paymentVerificationStatus, 'PROOF_SUBMITTED');

    // Verify Admin Inventory (incl. alerts tab) & Audit pages + CSV exports
    const invPageRes = await adminPage.goto(`${BASE_URL}/admin/inventory`, { waitUntil: 'load' });
    assert.equal(invPageRes?.status(), 200, '/admin/inventory must load cleanly');
    const alertsTabRes = await adminPage.goto(`${BASE_URL}/admin/inventory?tab=alerts`, { waitUntil: 'load' });
    assert.equal(alertsTabRes?.status(), 200);
    await adminPage.getByText(`alert.${seedTag.toLowerCase()}@luxemoon.test`).first().waitFor({ state: 'visible' });
    const auditPageRes = await adminPage.goto(`${BASE_URL}/admin/audit`, { waitUntil: 'load' });
    assert.equal(auditPageRes?.status(), 200, '/admin/audit must load cleanly');

    // Extract admin session cookie for scale API benchmarks
    const adminCookies = await adminCtx.cookies();
    const adminSessionCookie = adminCookies.find((c) => c.name === 'session');
    assert.ok(adminSessionCookie, 'Admin session cookie missing');
    const cookieHeader = `session=${adminSessionCookie.value}`;

    const csvExportCheck = await adminCtx.request.get(`${BASE_URL}/api/admin/orders/export`);
    assert.equal(csvExportCheck.status(), 200);
    const csvText = await csvExportCheck.text();
    assert.equal(csvText.includes(`'=SUM(1+1) ${seedTag} Manual`), true, 'CSV export must neutralize = formula prefix (CWE-1236)');

    const prodCsvCheck = await adminCtx.request.get(`${BASE_URL}/api/admin/products/export`);
    assert.equal(prodCsvCheck.status(), 200);
    const prodCsvText = await prodCsvCheck.text();
    assert.equal(prodCsvText.startsWith('"slug","name","sku",'), true);

    const auditExportCheck = await adminCtx.request.get(`${BASE_URL}/api/admin/audit/export`);
    assert.equal(auditExportCheck.status(), 200);
    await adminCtx.close();

    // ─── 6. 2,000+ RECORD SCALE & LATENCY BENCHMARK ───
    console.log('6. Seeding 2,000 Orders + 400 Users + 400 Reviews + 400 Messages for Scale Benchmark...');
    const bulkUsers = Array.from({ length: 400 }, (_, i) => ({
      name: `${seedTag}_ScaleUser_${i}`,
      email: `scale.${seedTag.toLowerCase()}.${i}@luxemoon.test`,
      phone: `9840${String(100000 + i)}`,
      password: 'hashed_placeholder_not_used',
    }));
    await prisma.user.createMany({ data: bulkUsers });

    const bulkOrders = Array.from({ length: 2000 }, (_, i) => ({
      customerName: `${seedTag}_ScaleOrder_${i}`,
      phone: `9810${String(100000 + (i % 900))}`,
      province: i % 3 === 0 ? 'Gandaki' : 'Bagmati',
      district: i % 3 === 0 ? 'Kaski' : 'Kathmandu',
      address: `Ward ${(i % 30) + 1}`,
      isInsideValley: i % 3 !== 0,
      orderSource: i % 2 === 0 ? 'WHATSAPP' : 'WEB',
      paymentMethod: i % 4 === 0 ? 'QR_FONEPAY' : 'COD',
      paymentReceived: i % 3 === 0,
      status: (['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED'])[i % 4],
      total: 1800 + (i % 5) * 850,
      createdAt: new Date(Date.now() - (i % 14) * 24 * 60 * 60 * 1000),
    }));
    await prisma.order.createMany({ data: bulkOrders });

    const bulkReviews = Array.from({ length: 400 }, (_, i) => ({
      userName: `${seedTag}_Reviewer_${i}`,
      rating: (i % 5) + 1,
      comment: `${seedTag} scale review #${i}`,
      productId: shampoo.id,
      approved: i % 2 === 0,
      isHidden: i % 10 === 0,
    }));
    await prisma.review.createMany({ data: bulkReviews });

    const bulkMessages = Array.from({ length: 400 }, (_, i) => ({
      name: `${seedTag}_MsgUser_${i}`,
      phone: `9800${String(100000 + i)}`,
      subject: i % 2 === 0 ? 'Product Query' : 'Order Issue',
      message: `${seedTag} scale contact message #${i}`,
      isResolved: i % 2 === 0,
    }));
    await prisma.contactMessage.createMany({ data: bulkMessages });

    const endpointsToBenchmark = [
      { name: 'GET /', url: `${BASE_URL}/`, headers: {} },
      { name: 'GET /shop', url: `${BASE_URL}/shop`, headers: {} },
      { name: 'GET /admin (2,000+ orders)', url: `${BASE_URL}/admin`, headers: { cookie: cookieHeader } },
      {
        name: 'GET /api/admin/orders?page=25&source=WHATSAPP',
        url: `${BASE_URL}/api/admin/orders?page=25&pageSize=25&source=WHATSAPP&sort=total_desc`,
        headers: { cookie: cookieHeader },
      },
      {
        name: 'GET /api/admin/orders?search=ScaleOrder_199',
        url: `${BASE_URL}/api/admin/orders?search=${seedTag}_ScaleOrder_199`,
        headers: { cookie: cookieHeader },
      },
      {
        name: 'GET /api/admin/orders/export (2,000+ CSV)',
        url: `${BASE_URL}/api/admin/orders/export`,
        headers: { cookie: cookieHeader },
      },
      { name: 'GET /admin/users?page=10', url: `${BASE_URL}/admin/users?page=10`, headers: { cookie: cookieHeader } },
      {
        name: 'GET /admin/reviews?page=5&filter=PENDING',
        url: `${BASE_URL}/admin/reviews?page=5&filter=PENDING`,
        headers: { cookie: cookieHeader },
      },
      {
        name: 'GET /admin/messages?page=5&status=UNRESOLVED',
        url: `${BASE_URL}/admin/messages?page=5&status=UNRESOLVED`,
        headers: { cookie: cookieHeader },
      },
    ];

    for (const bench of endpointsToBenchmark) {
      const { res, body, ms } = await timedFetch(bench.url, { headers: bench.headers });
      assert.equal(res.status, 200, `${bench.name} returned ${res.status}`);
      assert.ok(body.length > 50, `${bench.name} returned empty body`);
      assert.ok(ms < 1500, `${bench.name} was too slow: ${ms}ms`);
      console.log(`   ✓ ${bench.name}: HTTP ${res.status} in ${ms}ms`);
    }

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    console.log('ALL PRODUCTION-GRADE E2E & 2,000+ SCALE BENCHMARKS PASSED!');
  } finally {
    console.log('Cleaning up synthetic test & scale records...');
    await prisma.stockAlert.deleteMany({ where: { email: { contains: seedTag.toLowerCase() } } }).catch(() => {});
    await prisma.inventoryLog.deleteMany({
      where: { OR: [{ note: { contains: seedTag } }, { order: { customerName: { contains: seedTag } } }] },
    }).catch(() => {});
    await prisma.order.deleteMany({ where: { customerName: { contains: seedTag } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: { contains: seedTag.toLowerCase() } } }).catch(() => {});
    await prisma.review.deleteMany({ where: { userName: { contains: seedTag } } }).catch(() => {});
    await prisma.contactMessage.deleteMany({ where: { name: { contains: seedTag } } }).catch(() => {});
    await prisma.blockedCustomer.deleteMany({ where: { reason: { contains: seedTag } } }).catch(() => {});
    await prisma.loginAttempt.deleteMany({}).catch(() => {});
    await prisma.coupon.deleteMany({
      where: { code: { in: [`CNP${seedTag.slice(-4)}`.toUpperCase(), `BIG${seedTag.slice(-4)}`.toUpperCase()] } },
    }).catch(() => {});
    await prisma.adminAuditLog.deleteMany({
      where: { adminEmail: ADMIN_EMAIL, createdAt: { gt: new Date(Date.now() - 10 * 60 * 1000) } },
    }).catch(() => {});
    await prisma.$disconnect();
    await browser.close();
  }
}

run().catch((err) => {
  console.error('PROD GRADE E2E FAILED:', err);
  process.exit(1);
});
