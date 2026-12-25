import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium } from 'playwright-core';
import { PrismaClient } from '@prisma/client';

// Load local .env safely if caller did not source it already
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@luxemoonnepal.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'LuxeMoon@Nepal2026!';
const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR ||
  '/Users/sandeshparajuli/.gemini/antigravity/brain/3232af00-85c9-4679-9d70-50a1d3c87d3e/scratch';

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

async function run() {
  assert.ok(fs.existsSync(SCREENSHOT_DIR) || fs.mkdirSync(SCREENSHOT_DIR, { recursive: true }) !== undefined);

  const dbHost = new URL(process.env.DATABASE_URL).hostname;
  assert.equal(dbHost, 'localhost', `Refusing to run destructive E2E mutations against non-localhost DB: ${dbHost}`);

  const tag = crypto.randomBytes(3).toString('hex');
  const videoTitle = `E2E Routine Spotlight ${tag}`;
  const brokenVideoTitle = `E2E Broken Media Fallback ${tag}`;
  const variantVideoTitle = `E2E Variant Selection Video ${tag}`;

  const createdVideoIds = [];
  let originalSerumVariants = null;
  let serumId = null;
  let originalHeading = null;

  const browser = await chromium.launch({
    executablePath: resolveChromePath(),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    // Snapshot homepage heading & test product variants before mutations
    const hp = await prisma.homepageContent.findFirst();
    originalHeading = hp
      ? {
          id: hp.id,
          title: hp.communityTitle ?? null,
          subtitle: hp.communitySubtitle ?? null,
        }
      : null;

    const serum = await prisma.product.findUnique({
      where: { slug: 'soft-silky-serum' },
      select: { id: true, name: true, slug: true, variants: true, stock: true },
    });
    assert.ok(serum, 'Expected seeded soft-silky-serum product');
    serumId = serum.id;
    originalSerumVariants = serum.variants;

    // ─── 1. UPLOAD & DELETE ENDPOINT SECURITY GUARDS ───
    console.log('1. Verifying unauthenticated 401 and cross-origin 403 on /api/upload & /api/upload/delete...');
    for (const ctx of ['videos', 'posters']) {
      const unauthRes = await fetch(`${BASE_URL}/api/upload`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: BASE_URL },
        body: JSON.stringify({ context: ctx, assetType: ctx === 'videos' ? 'video' : 'image' }),
      });
      assert.equal(unauthRes.status, 401, `/api/upload (${ctx}) must return 401 when unauthenticated`);
    }

    const unauthDel = await fetch(`${BASE_URL}/api/upload/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE_URL },
      body: JSON.stringify({ publicId: 'luxemoon/videos/test_fake', resourceType: 'video' }),
    });
    assert.equal(unauthDel.status, 401, '/api/upload/delete must return 401 when unauthenticated');

    const crossOriginUpload = await fetch(`${BASE_URL}/api/upload`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example.com' },
      body: JSON.stringify({ context: 'videos', assetType: 'video' }),
    });
    assert.equal(crossOriginUpload.status, 403, 'Cross-origin /api/upload must fail with 403');

    // ─── 2. ADMIN LOGIN & /admin/videos LIFECYCLE ───
    console.log('2. Signing in as Admin and navigating to /admin/videos...');
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    const adminConsoleErrors = [];
    adminPage.on('pageerror', (e) => adminConsoleErrors.push(e.message));

    await adminPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.fill('input[type="email"]', ADMIN_EMAIL);
    await adminPage.fill('input[type="password"]', ADMIN_PASSWORD);
    await adminPage.click('button[type="submit"]');
    await adminPage.waitForURL((u) => !u.pathname.includes('/admin/login'), { timeout: 15000 });

    await adminPage.goto(`${BASE_URL}/admin/videos`, { waitUntil: 'networkidle' });
    await adminPage.getByRole('heading', { name: 'Video Showcase' }).waitFor({ timeout: 10000 });

    // Capture admin/videos screenshot
    await adminPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-videos-1440.png') });

    // 2a. Verify disguised non-video upload rejection in UI
    console.log('3. Testing malicious/disguised file upload rejection in UI...');
    await adminPage.getByRole('button', { name: /Upload New Video/i }).first().click();
    await adminPage.getByText('Add Shoppable Video').waitFor({ timeout: 5000 });

    const fileInput = adminPage.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'malicious.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('MZ\x90\x00THIS_IS_NOT_A_REAL_MP4_VIDEO_PAYLOAD_HTML_SCRIPT<script>alert(1)</script>'),
    });
    await adminPage
      .getByText(/File header does not match|Unsupported|invalid|corrupt/i)
      .first()
      .waitFor({ timeout: 5000 });

    // 2b. Switch to Paste URL mode, create draft video, link product, and test Save Draft
    console.log('4. Creating Draft video via UI & verifying hidden from storefront while isPublished=false...');
    await adminPage.getByRole('button', { name: /Paste URL/i }).click();
    await adminPage
      .getByLabel('Direct MP4, YouTube, or Vimeo URL')
      .fill('https://cdn.example.com/luxemoon-draft-test.mp4');
    await adminPage.getByRole('button', { name: /^Set$/ }).click();

    await adminPage.getByPlaceholder('e.g. 3-Step Nano Botox Shine Routine').fill(videoTitle);
    await adminPage.getByPlaceholder('e.g. @aavya.ktm').fill('@e2e.nepal');
    await adminPage.getByPlaceholder('e.g. Step 2 • 10-Min Hair Mask').fill('Step 2 • Silk Shine');
    const editorDialog = adminPage.getByRole('dialog');
    await editorDialog.getByPlaceholder('Search Luxe Moon product by name or SKU...').fill('Shampoo');
    await editorDialog.getByRole('button', { name: /Shampoo/i }).first().click();

    await adminPage.getByRole('button', { name: 'Save Draft' }).click();
    await adminPage.locator('tr', { hasText: videoTitle }).first().waitFor({ timeout: 10000 });

    const createdRow = await prisma.shoppableVideo.findFirst({ where: { title: videoTitle } });
    assert.ok(createdRow, 'Created draft ShoppableVideo must persist in DB');
    assert.equal(createdRow.isPublished, false);
    createdVideoIds.push(createdRow.id);

    // Check public storefront does NOT show draft
    const publicCheckDraft = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pubPage = await publicCheckDraft.newPage();
    await pubPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    const draftVisibleOnHome = await pubPage.locator('text=@e2e.nepal').count();
    assert.equal(draftVisibleOnHome, 0, 'Unpublished draft video must NOT appear on public storefront');

    // 2c. Filter tabs + Preview modal + Publish toggle
    console.log('5. Verifying Admin status filter tabs, card preview modal & Publish toggle...');
    await adminPage.getByRole('button', { name: 'Drafts', exact: true }).first().click();
    await adminPage.locator('tr', { hasText: videoTitle }).first().waitFor({ timeout: 5000 });

    await adminPage.getByRole('button', { name: 'Published', exact: true }).first().click();
    await adminPage.waitForTimeout(400);
    assert.equal(await adminPage.locator('tr', { hasText: videoTitle }).count(), 0);

    await adminPage.getByRole('button', { name: 'All', exact: true }).first().click();
    await adminPage.locator('tr', { hasText: videoTitle }).first().waitFor({ timeout: 5000 });

    // Open Storefront Card Preview Modal
    await adminPage.getByRole('button', { name: `Preview storefront card for ${videoTitle}` }).click();
    await adminPage.getByText('Storefront Card Preview').waitFor({ timeout: 5000 });
    await adminPage.getByRole('button', { name: 'Close card preview' }).click();
    await adminPage.getByText('Storefront Card Preview').waitFor({ state: 'hidden', timeout: 5000 });

    // Publish via row toggle button ("Draft" -> "Published")
    const rowEl = adminPage.locator('tr', { hasText: videoTitle });
    await rowEl.getByRole('button', { name: 'Draft' }).click();
    await rowEl.getByRole('button', { name: 'Published' }).waitFor({ timeout: 8000 });

    // Toggle Featured
    await rowEl.getByRole('button', { name: 'Set Featured' }).click();
    await rowEl.getByRole('button', { name: 'Featured' }).waitFor({ timeout: 8000 });

    // Test reorder down & up
    await adminPage.getByRole('button', { name: `Move ${videoTitle} down` }).click();
    await adminPage.waitForTimeout(500);
    await adminPage.getByRole('button', { name: `Move ${videoTitle} up` }).click();
    await adminPage.waitForTimeout(500);

    // Verify published video appears on storefront after revalidateTag('shoppable-videos')
    await pubPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await pubPage.getByText('@e2e.nepal').first().waitFor({ timeout: 10000 });

    // 2d. Reference-safety check on /api/upload/delete when asset URL matches active DB reference
    console.log('6. Verifying /api/upload/delete blocks deletion of referenced asset URL...');
    await prisma.shoppableVideo.update({
      where: { id: createdRow.id },
      data: {
        posterUrl: 'https://res.cloudinary.com/dvzgdwp6u/image/upload/v1700000000/luxemoon/posters/e2e_ref_guard.jpg',
        posterPublicId: 'luxemoon/posters/e2e_ref_guard',
      },
    });
    const refGuardRes = await adminPage.evaluate(async (base) => {
      const r = await fetch(`${base}/api/upload/delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          publicId: 'luxemoon/posters/e2e_ref_guard',
          resourceType: 'image',
          assetUrl: 'https://res.cloudinary.com/dvzgdwp6u/image/upload/v1700000000/luxemoon/posters/e2e_ref_guard.jpg',
        }),
      });
      return { status: r.status, json: await r.json() };
    }, BASE_URL);
    assert.equal(refGuardRes.status, 200);
    assert.equal(refGuardRes.json.skipped, true);
    assert.equal(refGuardRes.json.reason, 'referenced_elsewhere');

    // Clear fake cloudinary URL before UI delete test so it doesn't try to call remote Cloudinary unnecessarily
    await prisma.shoppableVideo.update({
      where: { id: createdRow.id },
      data: { posterUrl: '/products/shampoo.png', posterPublicId: null },
    });

    // 2e. Update editable Community Showcase heading via Admin UI & verify on `/`
    console.log('7. Testing editable Community Showcase section heading...');
    const customHeading = 'Real People. Real Routines. Real Results.';
    await adminPage.getByPlaceholder('Real People. Real Routines. Real Results.').fill(customHeading);
    await adminPage.getByRole('button', { name: /Save Heading/i }).click();
    await adminPage.waitForTimeout(800);
    await pubPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await pubPage.getByRole('heading', { name: customHeading }).waitFor({ timeout: 8000 });

    // 2f. Delete test video via Admin UI ConfirmModal
    console.log('8. Deleting E2E test video via UI ConfirmModal...');
    await adminPage.getByRole('button', { name: `Delete ${videoTitle}` }).click();
    await adminPage.getByRole('dialog').getByRole('button', { name: /Delete|Confirm/i }).last().click();
    await adminPage.waitForTimeout(1000);
    assert.equal(await prisma.shoppableVideo.findUnique({ where: { id: createdRow.id } }), null);

    // ─── 3. VARIANT SELECTION REQUIREMENT & BROKEN MEDIA FALLBACK + REDUCED MOTION ───
    console.log('9. Testing required variant selection modal on ShoppableVideo card & broken video fallback...');
    await prisma.product.update({
      where: { id: serumId },
      data: {
        stock: 10,
        variants: [
          { name: '250ml Standard', stock: 5, priceInside: 1850, priceOutside: 1950 },
          { name: '500ml Jumbo', stock: 0, priceInside: 3100, priceOutside: 3250 },
        ],
      },
    });

    const variantVid = await prisma.shoppableVideo.create({
      data: {
        title: variantVideoTitle,
        videoUrl: 'https://invalid-broken-domain.example.invalid/broken-routine.mp4',
        posterUrl: '/products/serum.png',
        creatorName: '@variant.tester',
        caption: 'Routine Step 3',
        productId: serumId,
        sortOrder: 0,
        isPublished: true,
        isFeatured: true,
      },
    });
    createdVideoIds.push(variantVid.id);

    // Trigger cache revalidation cleanly by toggling/saving heading once via admin
    await adminPage.getByRole('button', { name: /Save Heading/i }).click();
    await adminPage.waitForTimeout(600);

    // Check storefront under reduced-motion context & verify variant dialog + broken video fallback
    const rmCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const rmPage = await rmCtx.newPage();
    const rmPageErrors = [];
    rmPage.on('pageerror', (e) => rmPageErrors.push(e.message));

    await rmPage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    const communitySection = rmPage.locator('section').filter({ hasText: customHeading }).first();
    await communitySection.scrollIntoViewIfNeeded();
    await rmPage.waitForTimeout(700);

    // Bring the broken-video variant card into active focus & verify Select option modal
    const variantCard = communitySection.locator('article').filter({ hasText: '@variant.tester' }).first();
    await variantCard.evaluate((el) => el.click());
    await rmPage.waitForTimeout(550);

    // Verify Select option button (NOT silent add-to-cart) renders on variant product video card
    const selectOptionBtn = variantCard.getByRole('button', { name: 'Select option' });
    await selectOptionBtn.waitFor({ timeout: 8000 });
    await selectOptionBtn.click();

    const variantDialog = rmPage.getByRole('dialog');
    await variantDialog.waitFor({ timeout: 5000 });
    await variantDialog.getByText('Required Option').waitFor();

    // Out of stock variant must be disabled
    const oosBtn = variantDialog.getByRole('button', { name: /500ml Jumbo/i });
    assert.equal(await oosBtn.isDisabled(), true, 'Out-of-stock variant option must be disabled');

    // Selecting available variant enables & completes cart addition
    await variantDialog.getByRole('button', { name: /250ml Standard/i }).click();
    await variantDialog.getByRole('button', { name: /Add Selected to Cart/i }).click();

    // Verify cart state in localStorage & visible CartDrawer shows exact selected variant
    await rmPage.waitForTimeout(250);
    const cartState = await rmPage.evaluate(() => localStorage.getItem('lm_cart') || '');
    assert.ok(cartState.includes('250ml Standard'), `Expected cart (lm_cart) to contain selected variant, got ${cartState}`);
    await rmPage.getByText(/250ml Standard/).first().waitFor({ timeout: 5000 });

    // Verify broken video renders poster/VideoOff cleanly without uncaught page errors
    assert.deepEqual(rmPageErrors, [], `Unexpected page errors during broken video/variant test: ${rmPageErrors.join('; ')}`);

    // Verify reduced motion did not auto-play HTML5 videos
    const anyPlaying = await rmPage.evaluate(() =>
      Array.from(document.querySelectorAll('video')).some((v) => !v.paused)
    );
    assert.equal(anyPlaying, false, 'Reduced-motion browser must not auto-play videos');

    // Clean up test variant video & restore product before viewport visual sweeps
    await prisma.shoppableVideo.delete({ where: { id: variantVid.id } });
    await prisma.product.update({
      where: { id: serumId },
      data: { variants: originalSerumVariants ?? [] },
    });
    await adminPage.getByRole('button', { name: /Save Heading/i }).click();
    await adminPage.waitForTimeout(500);

    await pubPage.close();
    await rmPage.close();
    await publicCheckDraft.close();
    await rmCtx.close();

    // ─── 4. FULL 8-VIEWPORT HERO FULL-BLEED, LAYOUT & PERFORMANCE AUDIT ───
    console.log('10. Running 8-viewport full-bleed hero, header separation, layout, and timing audit...');
    const viewports = [
      { name: 'desktop-1440', width: 1440, height: 900 },
      { name: 'desktop-1366', width: 1366, height: 768 },
      { name: 'laptop-1280', width: 1280, height: 800 },
      { name: 'tablet-1024', width: 1024, height: 768 },
      { name: 'tablet-768', width: 768, height: 1024 },
      { name: 'mobile-430', width: 430, height: 932 },
      { name: 'mobile-390', width: 390, height: 844 },
      { name: 'mobile-360', width: 360, height: 800 },
    ];
    const routes = ['/', '/shop', '/products/anti-hair-fall-shampoo'];
    const perfResults = [];

    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const pageErrors = [];
      const consoleErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      for (const route of routes) {
        const res = await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
        assert.equal(res.status(), 200, `${route} returned ${res.status()} at ${vp.name}`);
        await page.waitForTimeout(350);

        const metrics = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const paints = performance.getEntriesByType('paint');
          const fcp = paints.find((p) => p.name === 'first-contentful-paint')?.startTime || 0;
          const resources = performance.getEntriesByType('resource');
          const jsBytes = resources
            .filter((r) => r.name.includes('.js'))
            .reduce((acc, r) => acc + (r.transferSize || 0), 0);
          const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
            const rect = img.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          });
          const brokenImgs = imgs.filter((img) => img.complete && img.naturalWidth === 0).map((i) => i.src);
          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            ttfbMs: Math.round((nav?.responseStart || 0) - (nav?.requestStart || 0)),
            domCompleteMs: Math.round(nav?.domComplete || 0),
            fcpMs: Math.round(fcp),
            jsTransferKB: Math.round(jsBytes / 1024),
            brokenImgs,
          };
        });

        assert.equal(
          metrics.overflow,
          false,
          `Horizontal overflow detected on ${route} at ${vp.name}: ${metrics.scrollWidth} > ${metrics.innerWidth}`
        );
        assert.deepEqual(
          metrics.brokenImgs,
          [],
          `Broken images on ${route} at ${vp.name}: ${metrics.brokenImgs.join(', ')}`
        );

        perfResults.push({ viewport: vp.name, route, ...metrics });

        if (route === '/') {
          // Verify Hero full-bleed background below header & removed unwanted elements across ALL 8 viewports
          const heroAudit = await page.evaluate(() => {
            const header = document.querySelector('header');
            const hero = document.querySelector('#hero-slider');
            if (!header || !hero) return { ok: false, reason: 'Missing header or #hero-slider' };
            const hRect = header.getBoundingClientRect();
            const heroRect = hero.getBoundingClientRect();
            const visibleImgs = Array.from(hero.querySelectorAll('[aria-hidden="false"] img')).filter(
              (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0
            );
            const activeImg = visibleImgs[0] || null;
            const imgRect = activeImg ? activeImg.getBoundingClientRect() : null;
            const heroText = hero.innerText || '';
            return {
              ok: true,
              heroStartsBelowHeader: heroRect.top >= hRect.bottom - 1,
              heroCoversWidth: heroRect.width >= window.innerWidth - 1,
              bgCoversHeroWidth: imgRect ? imgRect.width >= heroRect.width - 2 : false,
              bgCoversHeroHeight: imgRect ? imgRect.height >= heroRect.height - 2 : false,
              hasBuyNowCta: /BUY NOW/i.test(heroText),
              hasUnwantedCodText: /77 Districts COD/i.test(heroText),
              hasOldExploreText: /EXPLORE SHAMPOO/i.test(heroText),
            };
          });
          assert.equal(heroAudit.ok, true, `Hero audit structure failed at ${vp.name}`);
          assert.equal(heroAudit.heroStartsBelowHeader, true, `Hero must start strictly below header at ${vp.name}`);
          assert.equal(heroAudit.heroCoversWidth, true, `Hero width must fill viewport at ${vp.name}`);
          assert.equal(heroAudit.bgCoversHeroWidth, true, `Hero bg image must span full width at ${vp.name}`);
          assert.equal(heroAudit.bgCoversHeroHeight, true, `Hero bg image must span full height at ${vp.name}`);
          assert.equal(heroAudit.hasBuyNowCta, true, `Hero CTA must read BUY NOW at ${vp.name}`);
          assert.equal(heroAudit.hasUnwantedCodText, false, `77 Districts COD must not appear in hero at ${vp.name}`);
          assert.equal(heroAudit.hasOldExploreText, false, `EXPLORE SHAMPOO must not appear in hero at ${vp.name}`);
        }

        if (route === '/' && ['desktop-1440', 'tablet-768', 'mobile-390'].includes(vp.name)) {
          await page.screenshot({ path: path.join(SCREENSHOT_DIR, `hero-slide1-${vp.name}.png`), fullPage: false });
          if (vp.name === 'desktop-1440') {
            // Verify Hero interactive next slide + slide 2 visual + BUY NOW navigation
            const heroNext = page.getByRole('button', { name: 'Next slide' });
            if (await heroNext.isVisible().catch(() => false)) {
              await heroNext.click();
              await page.waitForTimeout(550);
              await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'hero-slide2-desktop-1440.png'), fullPage: false });
              await page.getByRole('button', { name: 'Previous slide' }).click();
              await page.waitForTimeout(450);
            }
            const heroCtaHref = await page.locator('#hero-slider [aria-hidden="false"] a').first().getAttribute('href');
            assert.ok(heroCtaHref && heroCtaHref.startsWith('/products/'), `Hero CTA should link to a product route, got ${heroCtaHref}`);
            await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'home-full-1440.png'), fullPage: true });
          }
          const sec = page.locator('#community-showcase');
          if (await sec.isVisible().catch(() => false)) {
            await sec.scrollIntoViewIfNeeded();
            await page.waitForTimeout(700);
            await sec.screenshot({ path: path.join(SCREENSHOT_DIR, `community-${vp.name}.png`) });
            if (vp.name === 'desktop-1440') {
              const prevBtn = sec.getByRole('button', { name: 'Previous community story' });
              const nextBtn = sec.getByRole('button', { name: 'Next community story' });
              if (await nextBtn.isVisible().catch(() => false)) {
                await nextBtn.click();
                await page.waitForTimeout(350);
                await prevBtn.click();
                await page.waitForTimeout(350);
              }
            }
          }
        }
      }

      assert.deepEqual(pageErrors, [], `Page errors at ${vp.name}: ${pageErrors.join(' | ')}`);
      await ctx.close();
    }

    // Check /admin/videos across tablet & mobile viewports using existing adminCtx
    for (const vp of [
      { name: 'laptop-1280', width: 1280, height: 800 },
      { name: 'tablet-768', width: 768, height: 1024 },
      { name: 'mobile-390', width: 390, height: 844 },
    ]) {
      await adminPage.setViewportSize({ width: vp.width, height: vp.height });
      await adminPage.goto(`${BASE_URL}/admin/videos`, { waitUntil: 'load' });
      await adminPage.getByRole('heading', { name: 'Video Showcase' }).waitFor({ timeout: 10000 });
      await adminPage.waitForTimeout(350);
      const admMetrics = await adminPage.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.equal(admMetrics.overflow, false, `/admin/videos overflow at ${vp.name}: ${admMetrics.scrollWidth} > ${admMetrics.innerWidth}`);
    }

    assert.deepEqual(adminConsoleErrors, [], `Admin page errors: ${adminConsoleErrors.join('; ')}`);

    console.log('\nViewport Performance Summary:');
    console.table(perfResults);
    console.log('Shoppable Video E2E & 5-Viewport Audit PASSED!');
  } finally {
    // Guaranteed DB cleanup even on failure
    if (createdVideoIds.length > 0) {
      await prisma.shoppableVideo.deleteMany({ where: { id: { in: createdVideoIds } } }).catch(() => {});
    }
    if (serumId && originalSerumVariants !== undefined) {
      await prisma.product
        .update({ where: { id: serumId }, data: { variants: originalSerumVariants ?? [] } })
        .catch(() => {});
    }
    if (originalHeading?.id !== undefined) {
      await prisma.homepageContent
        .update({
          where: { id: originalHeading.id },
          data: {
            communityTitle: originalHeading.title,
            communitySubtitle: originalHeading.subtitle,
          },
        })
        .catch(() => {});
    }
    await browser.close().catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('Shoppable Video E2E FAILED:', err);
  process.exit(1);
});
