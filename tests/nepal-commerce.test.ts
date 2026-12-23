import assert from 'node:assert/strict';
import {
  isValidNepalMobile,
  normalizeNepalPhone,
  toWhatsAppPhone,
} from '../lib/nepal-validation';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  buildAdminCustomerWhatsAppMessage,
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  resolveWhatsAppTemplates,
  sanitizeWhatsAppTemplatesInput,
} from '../lib/whatsapp';
import { getCloudinaryConfig } from '../lib/cloudinary';
import { getClientIp } from '../lib/rate-limit';
import { formatCurrency } from '../lib/currency';
import { isCoreUrbanArea } from '../lib/region-data';
import { serializeStorefrontProduct } from '../lib/storefront-products';
import { calculateDiscountedPrice } from '../lib/settings';

// 1. Nepal phone normalization & validation
assert.equal(normalizeNepalPhone('+977 9841234567'), '9841234567');
assert.equal(normalizeNepalPhone('+977 09841234567'), '9841234567');
assert.equal(normalizeNepalPhone('977-9801234567'), '9801234567');
assert.equal(normalizeNepalPhone('09841234567'), '9841234567');
assert.equal(normalizeNepalPhone('98412 34567'), '9841234567');

assert.equal(isValidNepalMobile('9841234567'), true);
assert.equal(isValidNepalMobile('+9779701234567'), true);
assert.equal(isValidNepalMobile('9612345678'), true);
assert.equal(isValidNepalMobile('1234567890'), false);
assert.equal(isValidNepalMobile('984123'), false);

assert.equal(toWhatsAppPhone('9841234567'), '9779841234567');
assert.equal(toWhatsAppPhone('+977 980-111-2233'), '9779801112233');
assert.equal(toWhatsAppPhone(null, '9779800000000'), '9779800000000');

// 2. WhatsApp order slip generation
const slip = buildWhatsAppOrderMessage({
  orderId: 'cm1234567890abcd',
  customerName: 'Aavya Sharma',
  phone: '9841234567',
  province: 'Bagmati',
  district: 'Kathmandu',
  address: 'New Baneshwor',
  isInsideValley: true,
  paymentMethod: 'COD',
  deliveryCharge: 0,
  total: 5200,
  currencyCode: 'NPR',
  items: [
    { name: 'Luxe Moon Nano Botox 4-in-1 Complete 3-Step Combo Kit', quantity: 1, unitPrice: 5200 },
  ],
});

assert.equal(slip.includes('#7890ABCD'), true);
assert.equal(slip.includes('NPR 5,200'), true);
assert.equal(slip.includes('New Baneshwor, Kathmandu, Bagmati'), true);
assert.equal(slip.includes('Cash on Delivery (COD)'), true);

const waUrl = buildWhatsAppUrl('+977 9800000000', slip);
assert.equal(waUrl.startsWith('https://wa.me/9779800000000?text='), true);

// 3. Admin customer outreach message
const confirmMsg = buildAdminCustomerWhatsAppMessage(
  'SHIPPED',
  {
    id: 'cm1234567890abcd',
    customerName: 'Sita Khadka',
    total: 1800,
    courierName: 'Pathao Parcel',
    trackingNumber: 'PTH-9988',
    isInsideValley: true,
  },
  'NPR'
);
assert.equal(confirmMsg.includes('Pathao Parcel'), true);
assert.equal(confirmMsg.includes('PTH-9988'), true);
assert.equal(confirmMsg.includes('NPR 1,800'), true);

// 4. Configurable WhatsApp template overrides, sanitization & fallback defaults
const resolved = resolveWhatsAppTemplates({
  orderSlip: 'CUSTOM {{storeName}} {{orderId}} -> {{total}}\n{{landmarkLine}}',
  adminConfirm: '   ', // Blank string should safely fall back to default
  unknownKey: 'ignored',
});
assert.equal(resolved.adminConfirm, DEFAULT_WHATSAPP_TEMPLATES.adminConfirm);
assert.equal('unknownKey' in resolved, false);

const customSlip = buildWhatsAppOrderMessage({
  orderId: 'cm1234567890abcd',
  isInsideValley: true,
  total: 3200,
  storeName: 'Luxe Moon Studio',
  templates: resolved,
  items: [{ name: 'Mask', quantity: 1, unitPrice: 3200 }],
});
assert.equal(customSlip, 'CUSTOM Luxe Moon Studio #7890ABCD -> NPR 3,200');

const sanitized = sanitizeWhatsAppTemplatesInput({
  productInquiry: '  Ask about {{productName}}  ',
  badKey: 'x',
  emptyKey: '   ',
});
assert.equal(sanitized.productInquiry, 'Ask about {{productName}}');
assert.equal('badKey' in sanitized, false);
assert.equal('emptyKey' in sanitized, false);

// 5. Cloudinary URL parsing & placeholder rejection
const prevEnv = {
  CLOUDINARY_URL: process.env.CLOUDINARY_URL,
  NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
};
try {
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = 'dvzgdwp6u';
  process.env.CLOUDINARY_URL = 'cloudinary://<your_api_key>:<your_api_secret>@dvzgdwp6u';
  assert.equal(getCloudinaryConfig(), null);

  process.env.CLOUDINARY_URL = 'cloudinary://1234567890:secretKeyAbc@dvzgdwp6u';
  assert.deepEqual(getCloudinaryConfig(), {
    cloudName: 'dvzgdwp6u',
    apiKey: '1234567890',
    apiSecret: 'secretKeyAbc',
  });
} finally {
  Object.entries(prevEnv).forEach(([k, v]) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  });
}

// 6. Production env escaping preserves `#` and `$` characters
const { buildProductionEnvLines } = require('../scripts/write-prod-env.js');
const { loadEnvConfig } = require('@next/env');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpEnvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-env-'));
const savedAuthEnv = {
  ADMIN_EMAIL: process.env.ADMIN_EMAIL,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  JWT_SECRET: process.env.JWT_SECRET,
};
try {
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_PASSWORD;
  delete process.env.JWT_SECRET;
  const lines = buildProductionEnvLines({
    ADMIN_EMAIL: 'admin@luxemoonnepal.com',
    ADMIN_PASSWORD: 'Test@#2026$Secret',
    JWT_SECRET: 'abc#123$xyz_98765432109876543210',
  });
  fs.writeFileSync(path.join(tmpEnvDir, '.env.production'), lines.join('\n') + '\n', 'utf8');
  const loaded = loadEnvConfig(tmpEnvDir, false, undefined, true);
  assert.equal(loaded.parsedEnv.ADMIN_PASSWORD, 'Test@#2026$Secret');
  assert.equal(loaded.parsedEnv.JWT_SECRET, 'abc#123$xyz_98765432109876543210');
} finally {
  Object.entries(savedAuthEnv).forEach(([k, v]) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  });
  fs.rmSync(tmpEnvDir, { recursive: true, force: true });
}

// 7. Security, region, currency, and single-discount invariants
const spoofReq = new Request('https://example.com', {
  headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.99' },
});
assert.equal(getClientIp(spoofReq), '203.0.113.99');

const cfReq = new Request('https://example.com', {
  headers: { 'cloudfront-viewer-address': '198.51.100.42:54321', 'x-forwarded-for': '1.2.3.4' },
});
assert.equal(getClientIp(cfReq), '198.51.100.42');

assert.equal(isCoreUrbanArea('Kathmandu'), true);
assert.equal(isCoreUrbanArea('Kaski'), false);
assert.equal(formatCurrency(100000, 'NPR'), 'NPR 100,000');
assert.equal(formatCurrency(12.5, 'USD'), '$ 12.50');

const serialized = serializeStorefrontProduct(
  {
    id: 'p1',
    slug: 's1',
    name: 'Shampoo',
    images: [],
    priceInside: 1000,
    priceOutside: 1200,
    originalPrice: null,
    stock: 10,
    isFeatured: false,
    isNew: false,
    isBestSeller: false,
    discountPercent: 0,
    discountFixed: null,
    discountStart: null,
    discountEnd: null,
    totalOrdersCount: 0,
    createdAt: new Date(),
  },
  { globalDiscountPercent: 10, allowStacking: false }
);
assert.equal(serialized.priceInside, 900);
assert.equal(serialized.basePriceInside, 1000);
assert.equal(
  calculateDiscountedPrice(serialized.basePriceInside, serialized, {
    globalDiscountPercent: 10,
    allowStacking: false,
  }),
  900
);

console.log('Nepal commerce & WhatsApp unit tests passed.');
