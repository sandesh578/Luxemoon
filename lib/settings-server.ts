import { cache } from "react";
import { prisma } from "./prisma";
import { unstable_cache, revalidateTag } from "next/cache";
import { SiteConfig } from "@prisma/client";
import { sanitizeAdminHtml } from "./sanitize-admin-html";

const DEFAULT_SITE_CONFIG: SiteConfig = {
  id: 1,
  storeName: "Luxe Moon Nepal",
  bannerText: "Rooted in Korea. Crafted for Nepal.",
  logoUrl: null,
  faviconUrl: null,
  languageToggleEnabled: true,
  showStockOnProduct: true,
  currencyCode: "NPR",
  nprConversionRate: 133.5,
  deliveryChargeInside: 0,
  deliveryChargeOutside: 150,
  freeDeliveryThreshold: 5000,
  codFee: 0,
  expressDeliveryEnabled: false,
  estimatedDeliveryInside: "1-2 days",
  estimatedDeliveryOutside: "3-5 days",
  globalDiscountPercent: 0,
  globalDiscountStart: null,
  globalDiscountEnd: null,
  allowStacking: false,
  festiveSaleEnabled: false,
  contactPhone: "+977 9800000000",
  contactEmail: "hello@luxemoonbeauty.com",
  contactAddress: "Durbarmarg, Kathmandu, Nepal",
  whatsappNumber: "+977 9800000000",
  whatsappOrderEnabled: true,
  whatsappTemplates: {},
  facebookUrl: null,
  instagramUrl: null,
  tiktokUrl: null,
  qrPaymentEnabled: true,
  qrPaymentImageUrl: null,
  qrPaymentInstructions: "Scan with Fonepay, eSewa, or Khalti and enter your transaction code or share the screenshot on WhatsApp.",
  metaTitle: "Luxe Moon Nepal | Official Korean Haircare & Nano Botox 4-in-1",
  metaDescription: "Official Luxe Moon Nepal store. Nano Botox Biotin + Keratin 4-in-1 Shampoo, Shining Silk Hair Mask, and Soft & Silky Serum with Cash on Delivery across Nepal.",
  footerContent: "<p>3-step Korean Nano Botox haircare system built for stronger roots, deep nourishment, and frizz-controlled glass shine across Nepal.</p>",
  privacyPolicy: "<h2>Privacy Policy</h2><p>We respect your privacy. Your data is never sold.</p>",
  termsConditions: "<h2>Terms & Conditions</h2><p>By using this site, you agree to our terms.</p>",
  aboutContent: "<h2>Our Story</h2><p>Luxe Moon Nepal brings salon-grade Korean Nano Botox haircare directly to Kathmandu Valley and all 77 districts of Nepal.</p>",
  deliveryPolicy: "<h2>Delivery Policy</h2><p>We deliver nationwide across Nepal. 1-2 days inside Kathmandu Valley, 3-5 days outside Valley.</p>",
  refundPolicy: "<h2>Refund Policy</h2><p>7-day return policy for unused, sealed products.</p>",
  emailNotificationsEnabled: false,
  smsNotificationsEnabled: false,
  taxRatePercent: 0,
  taxIncludedInPrice: true,
};

const SITE_CONFIG_CREATE_DATA = {
  id: DEFAULT_SITE_CONFIG.id,
  storeName: DEFAULT_SITE_CONFIG.storeName,
  bannerText: DEFAULT_SITE_CONFIG.bannerText,
  logoUrl: DEFAULT_SITE_CONFIG.logoUrl,
  faviconUrl: DEFAULT_SITE_CONFIG.faviconUrl,
  languageToggleEnabled: DEFAULT_SITE_CONFIG.languageToggleEnabled,
  showStockOnProduct: DEFAULT_SITE_CONFIG.showStockOnProduct,
  currencyCode: DEFAULT_SITE_CONFIG.currencyCode,
  nprConversionRate: DEFAULT_SITE_CONFIG.nprConversionRate,
  deliveryChargeInside: DEFAULT_SITE_CONFIG.deliveryChargeInside,
  deliveryChargeOutside: DEFAULT_SITE_CONFIG.deliveryChargeOutside,
  freeDeliveryThreshold: DEFAULT_SITE_CONFIG.freeDeliveryThreshold,
  codFee: DEFAULT_SITE_CONFIG.codFee,
  expressDeliveryEnabled: DEFAULT_SITE_CONFIG.expressDeliveryEnabled,
  estimatedDeliveryInside: DEFAULT_SITE_CONFIG.estimatedDeliveryInside,
  estimatedDeliveryOutside: DEFAULT_SITE_CONFIG.estimatedDeliveryOutside,
  globalDiscountPercent: DEFAULT_SITE_CONFIG.globalDiscountPercent,
  globalDiscountStart: DEFAULT_SITE_CONFIG.globalDiscountStart,
  globalDiscountEnd: DEFAULT_SITE_CONFIG.globalDiscountEnd,
  allowStacking: DEFAULT_SITE_CONFIG.allowStacking,
  festiveSaleEnabled: DEFAULT_SITE_CONFIG.festiveSaleEnabled,
  contactPhone: DEFAULT_SITE_CONFIG.contactPhone,
  contactEmail: DEFAULT_SITE_CONFIG.contactEmail,
  contactAddress: DEFAULT_SITE_CONFIG.contactAddress,
  whatsappNumber: DEFAULT_SITE_CONFIG.whatsappNumber,
  whatsappOrderEnabled: DEFAULT_SITE_CONFIG.whatsappOrderEnabled,
  whatsappTemplates: DEFAULT_SITE_CONFIG.whatsappTemplates ?? {},
  facebookUrl: DEFAULT_SITE_CONFIG.facebookUrl,
  instagramUrl: DEFAULT_SITE_CONFIG.instagramUrl,
  tiktokUrl: DEFAULT_SITE_CONFIG.tiktokUrl,
  qrPaymentEnabled: DEFAULT_SITE_CONFIG.qrPaymentEnabled,
  qrPaymentImageUrl: DEFAULT_SITE_CONFIG.qrPaymentImageUrl,
  qrPaymentInstructions: DEFAULT_SITE_CONFIG.qrPaymentInstructions,
  metaTitle: DEFAULT_SITE_CONFIG.metaTitle,
  metaDescription: DEFAULT_SITE_CONFIG.metaDescription,
  footerContent: DEFAULT_SITE_CONFIG.footerContent,
  privacyPolicy: DEFAULT_SITE_CONFIG.privacyPolicy,
  termsConditions: DEFAULT_SITE_CONFIG.termsConditions,
  aboutContent: DEFAULT_SITE_CONFIG.aboutContent,
  deliveryPolicy: DEFAULT_SITE_CONFIG.deliveryPolicy,
  refundPolicy: DEFAULT_SITE_CONFIG.refundPolicy,
  emailNotificationsEnabled: DEFAULT_SITE_CONFIG.emailNotificationsEnabled,
  smsNotificationsEnabled: DEFAULT_SITE_CONFIG.smsNotificationsEnabled,
  taxRatePercent: DEFAULT_SITE_CONFIG.taxRatePercent,
  taxIncludedInPrice: DEFAULT_SITE_CONFIG.taxIncludedInPrice,
};

async function getOrCreateSiteConfig() {
  const existing = await prisma.siteConfig.findUnique({
    where: { id: DEFAULT_SITE_CONFIG.id },
  });
  if (existing) return existing;

  try {
    return await prisma.siteConfig.upsert({
      where: { id: DEFAULT_SITE_CONFIG.id },
      update: {},
      create: SITE_CONFIG_CREATE_DATA,
    });
  } catch (error) {
    const config = await prisma.siteConfig.findUnique({
      where: { id: DEFAULT_SITE_CONFIG.id },
    });
    if (config) return config;
    throw error;
  }
}

async function _getSiteConfigReadOnly() {
  try {
    const config = await prisma.siteConfig.findUnique({
      where: { id: DEFAULT_SITE_CONFIG.id },
    });
    return config ?? DEFAULT_SITE_CONFIG;
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

function toDateOrNull(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const _getCachedSiteConfig = unstable_cache(
  async () => _getSiteConfigReadOnly(),
  ["site-config"],
  { revalidate: 300, tags: ["config"] }
);

export const getSiteConfig = cache(async (): Promise<SiteConfig> => {
  const config = await _getCachedSiteConfig();
  return {
    ...config,
    globalDiscountStart: toDateOrNull(config.globalDiscountStart),
    globalDiscountEnd: toDateOrNull(config.globalDiscountEnd),
  };
});

async function _getPublicLayoutConfigReadOnly() {
  try {
    const config = await prisma.siteConfig.findUnique({
      where: { id: DEFAULT_SITE_CONFIG.id },
      select: {
        id: true,
        storeName: true,
        bannerText: true,
        logoUrl: true,
        faviconUrl: true,
        languageToggleEnabled: true,
        showStockOnProduct: true,
        currencyCode: true,
        nprConversionRate: true,
        deliveryChargeInside: true,
        deliveryChargeOutside: true,
        freeDeliveryThreshold: true,
        codFee: true,
        expressDeliveryEnabled: true,
        estimatedDeliveryInside: true,
        estimatedDeliveryOutside: true,
        globalDiscountPercent: true,
        globalDiscountStart: true,
        globalDiscountEnd: true,
        allowStacking: true,
        festiveSaleEnabled: true,
        contactPhone: true,
        contactEmail: true,
        contactAddress: true,
        whatsappNumber: true,
        whatsappOrderEnabled: true,
        whatsappTemplates: true,
        facebookUrl: true,
        instagramUrl: true,
        tiktokUrl: true,
        qrPaymentEnabled: true,
        qrPaymentImageUrl: true,
        qrPaymentInstructions: true,
        metaTitle: true,
        metaDescription: true,
        footerContent: true,
        taxRatePercent: true,
        taxIncludedInPrice: true,
      },
    });
    const source = config ?? DEFAULT_SITE_CONFIG;
    return {
      ...source,
      footerContent: source.footerContent ? sanitizeAdminHtml(source.footerContent) : null,
    };
  } catch {
    return {
      id: DEFAULT_SITE_CONFIG.id,
      storeName: DEFAULT_SITE_CONFIG.storeName,
      bannerText: DEFAULT_SITE_CONFIG.bannerText,
      logoUrl: DEFAULT_SITE_CONFIG.logoUrl,
      faviconUrl: DEFAULT_SITE_CONFIG.faviconUrl,
      languageToggleEnabled: DEFAULT_SITE_CONFIG.languageToggleEnabled,
      showStockOnProduct: DEFAULT_SITE_CONFIG.showStockOnProduct,
      currencyCode: DEFAULT_SITE_CONFIG.currencyCode,
      nprConversionRate: DEFAULT_SITE_CONFIG.nprConversionRate,
      deliveryChargeInside: DEFAULT_SITE_CONFIG.deliveryChargeInside,
      deliveryChargeOutside: DEFAULT_SITE_CONFIG.deliveryChargeOutside,
      freeDeliveryThreshold: DEFAULT_SITE_CONFIG.freeDeliveryThreshold,
      codFee: DEFAULT_SITE_CONFIG.codFee,
      expressDeliveryEnabled: DEFAULT_SITE_CONFIG.expressDeliveryEnabled,
      estimatedDeliveryInside: DEFAULT_SITE_CONFIG.estimatedDeliveryInside,
      estimatedDeliveryOutside: DEFAULT_SITE_CONFIG.estimatedDeliveryOutside,
      globalDiscountPercent: DEFAULT_SITE_CONFIG.globalDiscountPercent,
      globalDiscountStart: DEFAULT_SITE_CONFIG.globalDiscountStart,
      globalDiscountEnd: DEFAULT_SITE_CONFIG.globalDiscountEnd,
      allowStacking: DEFAULT_SITE_CONFIG.allowStacking,
      festiveSaleEnabled: DEFAULT_SITE_CONFIG.festiveSaleEnabled,
      contactPhone: DEFAULT_SITE_CONFIG.contactPhone,
      contactEmail: DEFAULT_SITE_CONFIG.contactEmail,
      contactAddress: DEFAULT_SITE_CONFIG.contactAddress,
      whatsappNumber: DEFAULT_SITE_CONFIG.whatsappNumber,
      whatsappOrderEnabled: DEFAULT_SITE_CONFIG.whatsappOrderEnabled,
      whatsappTemplates: DEFAULT_SITE_CONFIG.whatsappTemplates,
      facebookUrl: DEFAULT_SITE_CONFIG.facebookUrl,
      instagramUrl: DEFAULT_SITE_CONFIG.instagramUrl,
      tiktokUrl: DEFAULT_SITE_CONFIG.tiktokUrl,
      qrPaymentEnabled: DEFAULT_SITE_CONFIG.qrPaymentEnabled,
      qrPaymentImageUrl: DEFAULT_SITE_CONFIG.qrPaymentImageUrl,
      qrPaymentInstructions: DEFAULT_SITE_CONFIG.qrPaymentInstructions,
      metaTitle: DEFAULT_SITE_CONFIG.metaTitle,
      metaDescription: DEFAULT_SITE_CONFIG.metaDescription,
      footerContent: DEFAULT_SITE_CONFIG.footerContent
        ? sanitizeAdminHtml(DEFAULT_SITE_CONFIG.footerContent)
        : null,
      taxRatePercent: DEFAULT_SITE_CONFIG.taxRatePercent,
      taxIncludedInPrice: DEFAULT_SITE_CONFIG.taxIncludedInPrice,
    };
  }
}

const _getCachedPublicLayoutConfig = unstable_cache(
  async () => _getPublicLayoutConfigReadOnly(),
  ["public-layout-config-v1"],
  { revalidate: 300, tags: ["config"] }
);

export const getPublicLayoutConfig = cache(async () => {
  const config = await _getCachedPublicLayoutConfig();
  return {
    ...config,
    globalDiscountStart: toDateOrNull(config.globalDiscountStart),
    globalDiscountEnd: toDateOrNull(config.globalDiscountEnd),
  };
});

export async function getSiteConfigForAdmin() {
  return getOrCreateSiteConfig();
}

async function _getHomepageNotice() {
  try {
    const homepage = await prisma.homepageContent.findUnique({
      where: { id: 1 },
      select: { noticeBarText: true, noticeBarEnabled: true, noticeBarStill: true },
    });

    return {
      noticeBarText: homepage?.noticeBarText ?? null,
      noticeBarEnabled: homepage?.noticeBarEnabled ?? false,
      noticeBarStill: homepage?.noticeBarStill ?? false,
    };
  } catch {
    return {
      noticeBarText: null,
      noticeBarEnabled: false,
      noticeBarStill: false,
    };
  }
}

/** Cached notice bar fetch used by layout (request-deduplicated). */
const _getCachedHomepageNotice = unstable_cache(
  async () => _getHomepageNotice(),
  ["homepage-notice"],
  { revalidate: 300, tags: ["homepage"] }
);

export const getHomepageNotice = cache(async () => _getCachedHomepageNotice());

/** Invalidate config and homepage cache (call after admin updates). */
export function invalidateSiteConfig() {
  revalidateTag('config');
  revalidateTag('settings');
  revalidateTag('homepage');
  revalidateTag('homepage-content');
}

export const invalidateConfigCache = invalidateSiteConfig;
