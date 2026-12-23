import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@luxemoonnepal.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'LuxeMoon@Nepal2026!';

function resolveChromePath() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('No Chromium/Chrome executable found. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.');
}

async function run() {
  const executablePath = resolveChromePath();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const createdOrderIds = [];
  const pageErrors = [];

  try {
    // ─── JOURNEY 1: Storefront Home, Language Switcher & WhatsApp Concierge ───
    console.log('1. Testing Storefront Homepage, NPR Display, Language Switcher & WhatsApp Concierge...');
    const storefrontContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await storefrontContext.newPage();
    page.on('pageerror', (err) => pageErrors.push(`pageerror: ${err.message}`));

    await page.addInitScript(() => {
      window.__openedUrls = [];
      window.open = (url) => {
        window.__openedUrls.push(String(url));
        return null;
      };
    });

    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    const homeText = await page.locator('body').innerText();
    assert.equal(homeText.includes('NPR'), true, 'Homepage must show NPR prices');
    assert.equal(homeText.includes('WhatsApp'), true, 'Homepage must show WhatsApp concierge CTA');

    // Floating WhatsApp Concierge menu
    const waFab = page.getByRole('button', { name: /WhatsApp/i }).first();
    await waFab.click();
    await page.getByText('Place Order / Hair Advice').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Close WhatsApp menu' }).click();

    // Language switcher EN -> ने -> EN
    const neBtn = page.getByRole('button', { name: 'ने', exact: true });
    if (await neBtn.isVisible().catch(() => false)) {
      await neBtn.click();
      await page.getByText('दोकान').first().waitFor({ state: 'visible', timeout: 5000 });
      await page.getByRole('button', { name: 'EN', exact: true }).click();
      await page.getByText('SHOP').first().waitFor({ state: 'visible', timeout: 5000 });
    }

    // ─── JOURNEY 2: Shop & Express WhatsApp Order on Product Page ───
    console.log('2. Testing Shop & Express WhatsApp Order Modal...');
    await page.goto(`${BASE_URL}/shop`, { waitUntil: 'networkidle' });
    await page.getByText('Nano Botox').first().waitFor({ state: 'visible' });

    await page.goto(`${BASE_URL}/products/nano-botox-3-step-combo`, { waitUntil: 'networkidle' });
    await page.getByText('ORDER INSTANTLY ON WHATSAPP').click();

    // Verify modal opened and test invalid Nepal phone first
    await page.getByText('Express WhatsApp Order').waitFor({ state: 'visible' });
    await page.getByPlaceholder('e.g. Aavya Sharma').fill('E2E WhatsApp Buyer');
    await page.getByPlaceholder('98XXXXXXXX').fill('1234567');
    await page.getByPlaceholder('e.g. New Baneshwor, Ward 10').fill('Lazimpat Ward 2');
    await page.getByRole('button', { name: /Confirm & Send via WhatsApp/i }).click();
    await page.getByText(/valid 10-digit Nepal mobile/i).waitFor({ state: 'visible' });

    // Enter valid Nepal phone & submit
    await page.getByPlaceholder('98XXXXXXXX').fill('+9779841223344');
    await page.getByRole('button', { name: /Confirm & Send via WhatsApp/i }).click();

    await page.waitForURL(/\/order-confirmation\/.+/, { timeout: 15000 });
    await page.getByText('Send Order Confirmation on WhatsApp').waitFor({ state: 'visible', timeout: 15000 });
    const waOrderUrl = page.url();
    const waOrderId = waOrderUrl.split('/order-confirmation/')[1];
    createdOrderIds.push(waOrderId);

    const openedUrls = await page.evaluate(() => window.__openedUrls || []);
    assert.ok(openedUrls.some((u) => u.startsWith('https://wa.me/9779800000000?text=')), 'Expected WhatsApp deep link to open');
    const decodedWa = decodeURIComponent(openedUrls.find((u) => u.includes('wa.me')) || '');
    assert.equal(decodedWa.includes('E2E WhatsApp Buyer'), true);
    assert.equal(decodedWa.includes('Lazimpat Ward 2'), true);

    const confirmText = await page.locator('body').innerText();
    assert.equal(confirmText.includes('Send Order Confirmation on WhatsApp'), true);
    assert.equal(confirmText.includes('E2E WhatsApp Buyer'), true);

    // ─── JOURNEY 3: Cart Drawer -> Web Checkout (Outside Valley + eSewa QR) ───
    console.log('3. Testing Cart Drawer -> Outside Valley Checkout + QR Pay...');
    await page.goto(`${BASE_URL}/products/anti-hair-fall-shampoo`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /ADD TO CART/i }).first().click();

    // Cart drawer auto-opens on ADD TO CART
    await page.getByText('ORDER VIA WHATSAPP').waitFor({ state: 'visible' });
    await page.getByRole('link', { name: /CHECKOUT NOW/i }).click();
    await page.waitForURL(/\/checkout/, { timeout: 10000 });

    await page.getByPlaceholder('e.g. Aavya Sharma').fill('E2E Web Buyer');
    await page.getByPlaceholder('98XXXXXXXX').fill('9801122334');

    // Select Gandaki -> Kaski (Outside Valley)
    const selects = page.locator('form#checkout-form select');
    await selects.nth(0).selectOption('Gandaki');
    await selects.nth(1).selectOption('Kaski');
    await page.getByPlaceholder('Street, house number, area').fill('Lakeside Street 6, Pokhara');

    // Select QR Pay -> eSewa
    await page.getByRole('button', { name: /Fonepay \/ eSewa \/ Khalti QR/i }).click();
    await page.getByRole('button', { name: 'eSewa / Khalti QR', exact: true }).click();
    await page.getByPlaceholder('e.g. FP-9842102 or eSewa Ref').fill('ESEWA-E2E-8811');

    // Place order
    await page.getByRole('button', { name: /Place Order/i }).click();
    await page.waitForURL(/\/order-confirmation\/.+/, { timeout: 15000 });
    await page.getByText('Send Order Confirmation on WhatsApp').waitFor({ state: 'visible', timeout: 15000 });
    const webOrderId = page.url().split('/order-confirmation/')[1];
    createdOrderIds.push(webOrderId);

    const webConfirmText = await page.locator('body').innerText();
    assert.equal(webConfirmText.includes('ESEWA-E2E-8811'), true, 'Expected QR Txn Ref on confirmation page');
    assert.equal(webConfirmText.includes('Kaski, Gandaki'), true, 'Expected Outside Valley district on confirmation page');

    // ─── JOURNEY 4: Customer Auth & Admin RBAC Isolation Check ───
    console.log('4. Testing Customer Auth & Cross-Role Admin RBAC Security...');
    const seed = crypto.randomBytes(5).toString('hex');
    const testUserEmail = `e2e.browser.${seed}@luxemoon.test`;
    const regRes = await storefrontContext.request.post(`${BASE_URL}/api/auth/register`, {
      data: { name: 'Browser RBAC User', email: testUserEmail, phone: '9800001122', password: `Pass!${seed}` },
    });
    assert.equal(regRes.status(), 200);
    const setCookie = regRes.headers()['set-cookie'] || '';
    const userJwtMatch = setCookie.match(/user-session=([^;]+)/);
    assert.ok(userJwtMatch, 'Expected user-session cookie from registration');

    // Attempt to replay customer JWT inside admin `session` cookie
    const spoofRes = await storefrontContext.request.get(`${BASE_URL}/api/admin/orders/${webOrderId}`, {
      headers: { cookie: `session=${userJwtMatch[1]}` },
    });
    assert.equal(spoofRes.status(), 401, 'Customer JWT must NEVER authenticate admin API');

    const spoofPageRes = await storefrontContext.request.get(`${BASE_URL}/admin`, {
      maxRedirects: 0,
      headers: { cookie: `session=${userJwtMatch[1]}` },
    });
    assert.equal(spoofPageRes.status(), 307, 'Customer JWT must redirect away from /admin');

    await storefrontContext.close();

    // ─── JOURNEY 5: Admin Login, Command Center, Payment Toggle, Status Update & Audit Log ───
    console.log('5. Testing Admin Login, Command Center, Order Operations & Audit Log...');
    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminContext.newPage();
    adminPage.on('pageerror', (err) => pageErrors.push(`admin pageerror (${adminPage.url()}): ${err.message}`));

    await adminPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.getByPlaceholder('admin@example.com').fill(ADMIN_EMAIL);
    await adminPage.getByPlaceholder('Enter your password').fill(ADMIN_PASSWORD);
    await adminPage.getByRole('button', { name: /Enter Admin/i }).click();
    await adminPage.waitForURL(`${BASE_URL}/admin`, { timeout: 15000 });
    await adminPage.waitForLoadState('networkidle');
    await adminPage.getByRole('heading', { name: 'Command Center' }).first().waitFor({ state: 'visible', timeout: 15000 });

    const adminDashboardText = await adminPage.locator('body').innerText();
    assert.equal(adminDashboardText.includes('Command Center'), true);
    assert.equal(/14-Day Sales Velocity/i.test(adminDashboardText), true);
    assert.equal(adminDashboardText.includes('E2E WhatsApp Buyer'), true);
    assert.equal(adminDashboardText.includes('E2E Web Buyer'), true);

    // Search for E2E Web Buyer and verify details + QR Ref + toggle payment + status update
    await adminPage.getByPlaceholder('Search by name, phone, district, or order ID...').fill('E2E Web Buyer');
    await adminPage.waitForTimeout(450);
    await adminPage.getByRole('button', { name: 'View Details' }).first().click();
    await adminPage.getByText('QR Ref: ESEWA-E2E-8811').waitFor({ state: 'visible' });
    await adminPage.getByText('WA: Dispatched').waitFor({ state: 'visible' });
    await adminPage.getByRole('button', { name: /Packing Slip/i }).first().waitFor({ state: 'visible' });

    // Toggle Payment Received
    await adminPage.getByRole('button', { name: /Payment/i }).first().click();
    await adminPage.getByText('Payment marked as received').waitFor({ state: 'visible', timeout: 10000 });

    // Update Status to CONFIRMED
    const statusSelect = adminPage.locator('article select').first();
    await statusSelect.selectOption('CONFIRMED');
    await adminPage.getByText('Order Confirmed').waitFor({ state: 'visible', timeout: 10000 });

    // Test server-side CSV export & channel filter API
    const exportRes = await adminContext.request.get(`${BASE_URL}/api/admin/orders/export?source=WHATSAPP`);
    assert.equal(exportRes.status(), 200, 'CSV export endpoint failed');
    const csvBody = await exportRes.text();
    assert.equal(csvBody.includes('E2E WhatsApp Buyer'), true, 'CSV export missing WhatsApp order');

    // Visit every admin subpage and assert 200 & zero uncaught errors
    for (const adminRoute of [
      '/admin/products',
      '/admin/products?filter=active',
      '/admin/categories',
      '/admin/coupons',
      '/admin/reviews',
      '/admin/messages',
      '/admin/transformations',
      '/admin/customers',
      '/admin/users',
      '/admin/orders/new',
      '/admin/homepage',
      '/admin/audit',
      '/admin/settings',
    ]) {
      const res = await adminPage.goto(`${BASE_URL}${adminRoute}`, { waitUntil: 'load' });
      assert.equal(res?.status(), 200, `Admin route ${adminRoute} returned ${res?.status()}`);
    }

    // Verify Audit Log captured the events
    await adminPage.goto(`${BASE_URL}/admin/audit`, { waitUntil: 'load' });
    const auditText = await adminPage.locator('body').innerText();
    assert.equal(auditText.includes('PAYMENT_MARKED_RECEIVED'), true, 'Expected PAYMENT_MARKED_RECEIVED in audit log');
    assert.equal(auditText.includes('ORDER_STATUS_UPDATED'), true, 'Expected ORDER_STATUS_UPDATED in audit log');

    // Verify Admin Settings QR/WhatsApp tab & configurable WhatsApp Formats editor
    await adminPage.goto(`${BASE_URL}/admin/settings`, { waitUntil: 'load' });
    await adminPage.getByRole('button', { name: 'Contact & Social' }).click();
    await adminPage.getByText('Enable Instant WhatsApp Ordering').waitFor({ state: 'visible' });
    await adminPage.getByText('Enable Fonepay / eSewa QR at Checkout').waitFor({ state: 'visible' });

    await adminPage.getByRole('button', { name: 'WhatsApp Formats' }).click();
    await adminPage.getByText('WhatsApp Order & Outreach Message Formats').waitFor({ state: 'visible' });
    await adminPage.getByText('Live WhatsApp Preview').first().waitFor({ state: 'visible' });
    const heroMsgBox = adminPage.getByLabel('Homepage Quick-Order CTA Message');
    const originalHeroMsg = await heroMsgBox.inputValue();
    await heroMsgBox.fill('Namaste {{storeName}}! E2E custom order template.');
    await adminPage.getByRole('button', { name: /Save Changes/i }).click();
    await adminPage.getByText('Settings saved successfully').waitFor({ state: 'visible', timeout: 10000 });
    await adminPage.reload({ waitUntil: 'load' });
    await adminPage.getByRole('button', { name: 'WhatsApp Formats' }).click();
    assert.equal(
      await adminPage.getByLabel('Homepage Quick-Order CTA Message').inputValue(),
      'Namaste {{storeName}}! E2E custom order template.'
    );
    await adminPage.getByLabel('Homepage Quick-Order CTA Message').fill(originalHeroMsg);
    await adminPage.getByRole('button', { name: /Save Changes/i }).click();
    await adminPage.getByText('Settings saved successfully').waitFor({ state: 'visible', timeout: 10000 });

    await adminContext.close();

    assert.equal(pageErrors.length, 0, `Uncaught page errors detected: ${pageErrors.join('; ')}`);
    console.log('ALL BROWSER E2E JOURNEYS PASSED! Order IDs verified:', createdOrderIds.join(', '));
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
