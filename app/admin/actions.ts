'use server';

import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { sendOrderStatusNotification } from '@/lib/notifications';
import { logger } from '@/lib/logger';
import { verifyAdmin } from '@/lib/auth';
import { recordAdminAuditLog } from '@/lib/audit';
import { invalidateSiteConfig, getSiteConfigForAdmin } from '@/lib/settings-server';
import {
  convertAmount,
  roundCurrencyAmount,
  sanitizeConversionRate,
  normalizeCurrencyCode,
  type CurrencyCode,
} from '@/lib/currency';
import { decimalToNumber, decimalToNumberOrNull } from '@/lib/decimal';
import { normalizeNepalPhone } from '@/lib/nepal-validation';
import { sanitizeWhatsAppTemplatesInput } from '@/lib/whatsapp';

const roundTwoDecimals = (value: number) => Math.round(value * 100) / 100;

const ACTIVE_STOCK_STATUSES = new Set([
  'PENDING',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'RETURN_REQUESTED',
]);
const RELEASED_STOCK_STATUSES = new Set(['CANCELLED', 'RETURNED', 'REFUNDED']);
const VALID_ORDER_STATUSES = new Set([
  'PENDING',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'RETURN_REQUESTED',
  'RETURNED',
  'CANCELLED',
  'REFUNDED',
]);

function normalizeProductPrices<
  T extends { priceInside: unknown; priceOutside: unknown; originalPrice: unknown }
>(product: T) {
  return {
    ...product,
    priceInside: decimalToNumber(product.priceInside as Prisma.Decimal),
    priceOutside: decimalToNumber(product.priceOutside as Prisma.Decimal),
    originalPrice: decimalToNumberOrNull(product.originalPrice as Prisma.Decimal | null),
  };
}

// --- ORDER ACTIONS ---

export async function updateOrderStatus(
  orderId: string,
  newStatus: string,
  phone: string,
  lastUpdatedAt?: Date | string,
  rejectionReason?: string,
  trackingNumber?: string,
  courierName?: string,
  refundAmount?: number
): Promise<{ success: boolean; updatedAt?: string; error?: string }> {
  const admin = await verifyAdmin();
  if (!VALID_ORDER_STATUSES.has(newStatus)) {
    return { success: false, error: 'Invalid order status' };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          items: {
            include: {
              product: { select: { id: true, name: true, isBundle: true, bundleItemIds: true } },
            },
          },
        },
      });

      if (!order) return { error: 'Order not found' as const };

      if (lastUpdatedAt) {
        const expectedMs = new Date(lastUpdatedAt).getTime();
        if (Number.isFinite(expectedMs) && Math.abs(order.updatedAt.getTime() - expectedMs) > 2000) {
          return {
            error: 'Order was modified by another session. Please refresh and try again.' as const,
          };
        }
      }

      const wasHeld = ACTIVE_STOCK_STATUSES.has(order.status);
      const willHold = ACTIVE_STOCK_STATUSES.has(newStatus);
      const willRelease = RELEASED_STOCK_STATUSES.has(newStatus);

      // Build deterministic product stock adjustments
      const stockMap = new Map<string, number>();
      for (const item of order.items) {
        stockMap.set(item.productId, (stockMap.get(item.productId) || 0) + item.quantity);
        if (item.product.isBundle && item.product.bundleItemIds.length > 0) {
          for (const bId of item.product.bundleItemIds) {
            stockMap.set(bId, (stockMap.get(bId) || 0) + item.quantity);
          }
        }
      }
      const sortedProductIds = Array.from(stockMap.keys()).sort();

      if (wasHeld && willRelease) {
        for (const productId of sortedProductIds) {
          const qty = stockMap.get(productId) || 0;
          const rows = await tx.$queryRaw<Array<{ stock: number }>>`
            UPDATE "Product"
            SET "stock" = "stock" + ${qty}, "updatedAt" = NOW()
            WHERE "id" = ${productId}
            RETURNING "stock"
          `;
          if (rows[0]) {
            await tx.inventoryLog.create({
              data: {
                productId,
                orderId,
                delta: qty,
                previousStock: rows[0].stock - qty,
                newStock: rows[0].stock,
                reason: newStatus === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_RETURNED',
                note: rejectionReason || `Admin status -> ${newStatus}`,
                actorEmail: admin.email,
              },
            });
          }
        }
        if (order.couponId && newStatus === 'CANCELLED') {
          await tx.coupon.updateMany({
            where: { id: order.couponId, usageCount: { gt: 0 } },
            data: { usageCount: { decrement: 1 } },
          });
        }
      } else if (!wasHeld && willHold) {
        // Reactivating previously cancelled/returned order requires available stock
        for (const productId of sortedProductIds) {
          const qty = stockMap.get(productId) || 0;
          const rows = await tx.$queryRaw<Array<{ stock: number }>>`
            UPDATE "Product"
            SET "stock" = "stock" - ${qty}, "updatedAt" = NOW()
            WHERE "id" = ${productId} AND "stock" >= ${qty}
            RETURNING "stock"
          `;
          if (!rows || rows.length === 0) {
            throw new Error('INSUFFICIENT_STOCK_REACTIVATE');
          }
          await tx.inventoryLog.create({
            data: {
              productId,
              orderId,
              delta: -qty,
              previousStock: rows[0].stock + qty,
              newStock: rows[0].stock,
              reason: 'ORDER_PLACED',
              note: `Order reactivated -> ${newStatus}`,
              actorEmail: admin.email,
            },
          });
        }
      }

      const isReturnStatus =
        newStatus === 'RETURN_REQUESTED' || newStatus === 'RETURNED' || newStatus === 'REFUNDED';

      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          status: newStatus as any,
          rejectionReason: newStatus === 'CANCELLED' ? rejectionReason : undefined,
          returnReason: isReturnStatus ? rejectionReason || order.returnReason : undefined,
          refundAmount:
            newStatus === 'REFUNDED'
              ? refundAmount !== undefined
                ? refundAmount
                : decimalToNumber(order.total)
              : undefined,
          refundedAt: newStatus === 'REFUNDED' ? new Date() : undefined,
          trackingNumber: trackingNumber !== undefined ? trackingNumber || null : undefined,
          courierName: courierName !== undefined ? courierName || null : undefined,
        },
        select: {
          id: true,
          status: true,
          updatedAt: true,
          customerName: true,
          email: true,
          isInsideValley: true,
          total: true,
        },
      });

      return { updated, fromStatus: order.status };
    });

    if ('error' in result) {
      return { success: false, error: result.error };
    }

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'ORDER_STATUS_UPDATED',
      entityType: 'Order',
      entityId: orderId,
      details: {
        fromStatus: result.fromStatus,
        toStatus: newStatus,
        trackingNumber: trackingNumber || null,
        courierName: courierName || null,
        refundAmount: refundAmount ?? null,
      },
    });

    const notifyStatuses = [
      'CONFIRMED',
      'SHIPPED',
      'DELIVERED',
      'CANCELLED',
      'RETURN_REQUESTED',
      'RETURNED',
      'REFUNDED',
    ];
    if (notifyStatuses.includes(newStatus)) {
      sendOrderStatusNotification({
        orderId,
        customerName: result.updated.customerName,
        email: result.updated.email,
        phone,
        status: newStatus,
        trackingNumber,
        courierName,
        rejectionReason,
        isInsideValley: result.updated.isInsideValley,
        total: decimalToNumber(result.updated.total),
      }).catch((e: unknown) => logger.error('Notification Error', e));
    }

    revalidatePath('/admin');
    revalidatePath('/admin/orders');
    if (
      ['CANCELLED', 'RETURNED', 'REFUNDED'].includes(newStatus) ||
      ['CANCELLED', 'RETURNED', 'REFUNDED'].includes(result.fromStatus)
    ) {
      revalidateTag('products');
      revalidatePath('/admin/inventory');
      revalidatePath('/admin/products');
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/products/[slug]', 'page');
    }
    return { success: true, updatedAt: result.updated.updatedAt.toISOString() };
  } catch (error) {
    if (error instanceof Error && error.message === 'INSUFFICIENT_STOCK_REACTIVATE') {
      return { success: false, error: 'Insufficient stock to reactivate cancelled order' };
    }
    logger.error('Failed to update status', error);
    return { success: false, error: 'Database error' };
  }
}

export async function saveOrderTracking(
  orderId: string,
  courierName: string,
  trackingNumber: string
): Promise<{ success: boolean; updatedAt?: string; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        courierName: courierName.trim() || null,
        trackingNumber: trackingNumber.trim() || null,
      },
      select: { updatedAt: true },
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'ORDER_TRACKING_UPDATED',
      entityType: 'Order',
      entityId: orderId,
      details: { courierName: courierName.trim() || null, trackingNumber: trackingNumber.trim() || null },
    });

    revalidatePath('/admin');
    return { success: true, updatedAt: updated.updatedAt.toISOString() };
  } catch (error) {
    logger.error('Failed to save tracking', error);
    return { success: false, error: 'Failed to save tracking details' };
  }
}

export async function bulkUpdateOrderStatus(
  orderIds: string[],
  newStatus: string
): Promise<{ success: boolean; updatedCount?: number; error?: string }> {
  const admin = await verifyAdmin();
  try {
    if (!Array.isArray(orderIds) || orderIds.length === 0) {
      return { success: false, error: 'No orders selected' };
    }
    if (!VALID_ORDER_STATUSES.has(newStatus)) {
      return { success: false, error: 'Invalid status' };
    }

    let updatedCount = 0;
    if (newStatus === 'CANCELLED' || newStatus === 'RETURNED' || newStatus === 'REFUNDED') {
      const reason =
        newStatus === 'CANCELLED'
          ? 'Bulk admin cancellation'
          : newStatus === 'RETURNED'
            ? 'Bulk admin return'
            : 'Bulk admin refund';
      for (const id of orderIds.slice(0, 100)) {
        const res = await updateOrderStatus(id, newStatus, '', undefined, reason);
        if (res.success) updatedCount++;
      }
    } else {
      const result = await prisma.order.updateMany({
        where: { id: { in: orderIds }, status: { notIn: ['CANCELLED', 'RETURNED', 'REFUNDED'] } },
        data: { status: newStatus as any },
      });
      updatedCount = result.count;

      await recordAdminAuditLog({
        adminEmail: admin.email,
        action: 'ORDER_BULK_STATUS_UPDATED',
        entityType: 'Order',
        details: { orderIds, toStatus: newStatus, updatedCount },
      });
    }

    revalidatePath('/admin');
    revalidatePath('/admin/orders');
    if (['CANCELLED', 'RETURNED', 'REFUNDED'].includes(newStatus)) {
      revalidateTag('products');
      revalidatePath('/admin/inventory');
      revalidatePath('/admin/products');
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/products/[slug]', 'page');
    }
    return { success: true, updatedCount };
  } catch (error) {
    logger.error('Bulk order status update failed', error);
    return { success: false, error: 'Failed to update selected orders' };
  }
}

export async function togglePaymentReceived(
  orderId: string,
  received: boolean
): Promise<{ success: boolean; updatedAt?: string; paymentVerificationStatus?: string; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      select: { paymentMethod: true, paymentReference: true, paymentProofUrl: true },
    });
    if (!existing) return { success: false, error: 'Order not found' };

    const nextVerificationStatus = received
      ? 'MANUAL_VERIFIED'
      : existing.paymentMethod !== 'COD' && (existing.paymentReference || existing.paymentProofUrl)
        ? 'PROOF_SUBMITTED'
        : 'UNPAID';

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        paymentReceived: received,
        paymentVerificationStatus: nextVerificationStatus,
        paymentVerifiedAt: received ? new Date() : null,
        paymentVerifiedBy: received ? admin.email : null,
      },
      select: { updatedAt: true, paymentVerificationStatus: true },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: received ? 'PAYMENT_MARKED_RECEIVED' : 'PAYMENT_MARKED_PENDING',
      entityType: 'Order',
      entityId: orderId,
      details: { paymentVerificationStatus: nextVerificationStatus },
    });
    revalidatePath('/admin');
    return {
      success: true,
      updatedAt: updated.updatedAt.toISOString(),
      paymentVerificationStatus: updated.paymentVerificationStatus,
    };
  } catch (error) {
    logger.error('Failed to toggle payment', error);
    return { success: false, error: 'Database error' };
  }
}

export async function updateAdminNotes(
  orderId: string,
  notes: string
): Promise<{ success: boolean; updatedAt?: string; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { adminNotes: notes || null },
      select: { updatedAt: true },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'ORDER_NOTES_UPDATED',
      entityType: 'Order',
      entityId: orderId,
    });
    revalidatePath('/admin');
    return { success: true, updatedAt: updated.updatedAt.toISOString() };
  } catch (error) {
    logger.error('Failed to update admin notes', error);
    return { success: false, error: 'Database error' };
  }
}

// --- CONFIG ACTIONS ---

export async function updateSiteConfig(
  data: Record<string, unknown>
): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();

  const updateData: Record<string, unknown> = {};
  const currentConfig = await getSiteConfigForAdmin();
  const stringFields = [
    'storeName',
    'bannerText',
    'logoUrl',
    'faviconUrl',
    'contactPhone',
    'contactEmail',
    'contactAddress',
    'whatsappNumber',
    'facebookUrl',
    'instagramUrl',
    'tiktokUrl',
    'qrPaymentImageUrl',
    'qrPaymentInstructions',
    'metaTitle',
    'metaDescription',
    'footerContent',
    'privacyPolicy',
    'termsConditions',
    'aboutContent',
    'estimatedDeliveryInside',
    'estimatedDeliveryOutside',
    'deliveryPolicy',
    'refundPolicy',
  ];
  const intFields = [
    'deliveryChargeInside',
    'deliveryChargeOutside',
    'freeDeliveryThreshold',
    'codFee',
    'globalDiscountPercent',
  ];
  const booleanFields = [
    'expressDeliveryEnabled',
    'emailNotificationsEnabled',
    'smsNotificationsEnabled',
    'allowStacking',
    'festiveSaleEnabled',
    'languageToggleEnabled',
    'showStockOnProduct',
    'whatsappOrderEnabled',
    'qrPaymentEnabled',
    'taxIncludedInPrice',
  ];
  const floatFields = ['nprConversionRate', 'taxRatePercent'];
  const dateFields = ['globalDiscountStart', 'globalDiscountEnd'];

  for (const field of stringFields) {
    if (field in data) updateData[field] = data[field] ?? null;
  }
  for (const field of intFields) {
    if (field in data)
      updateData[field] =
        typeof data[field] === 'number' ? data[field] : parseInt(String(data[field])) || 0;
  }
  for (const field of booleanFields) {
    if (field in data) updateData[field] = Boolean(data[field]);
  }
  for (const field of floatFields) {
    if (field in data)
      updateData[field] =
        typeof data[field] === 'number' ? data[field] : parseFloat(String(data[field])) || 0;
  }
  for (const field of dateFields) {
    if (field in data) updateData[field] = data[field] ? new Date(String(data[field])) : null;
  }
  if ('currencyCode' in data) {
    updateData.currencyCode =
      String(data.currencyCode || currentConfig.currencyCode) === 'NPR' ? 'NPR' : 'USD';
  }
  if ('whatsappTemplates' in data) {
    updateData.whatsappTemplates = sanitizeWhatsAppTemplatesInput(
      data.whatsappTemplates
    ) as Prisma.InputJsonValue;
  }

  const resolvedCreateTemplates = ((updateData.whatsappTemplates ??
    currentConfig.whatsappTemplates ??
    {}) as Prisma.InputJsonValue);

  const nextCurrencyCode =
    (updateData.currencyCode as CurrencyCode | undefined) ??
    normalizeCurrencyCode(currentConfig.currencyCode);
  const nextRate = sanitizeConversionRate(
    (updateData.nprConversionRate as number | undefined) ?? currentConfig.nprConversionRate
  );
  updateData.nprConversionRate = nextRate;

  if (currentConfig.currencyCode !== nextCurrencyCode) {
    const monetaryFields: Array<keyof typeof currentConfig> = [
      'deliveryChargeInside',
      'deliveryChargeOutside',
      'freeDeliveryThreshold',
      'codFee',
    ];
    const sourceCurrency = normalizeCurrencyCode(currentConfig.currencyCode);
    for (const field of monetaryFields) {
      const baseValue =
        field in updateData ? Number(updateData[field]) : Number(currentConfig[field]);
      updateData[field] = roundCurrencyAmount(
        convertAmount(baseValue, sourceCurrency, nextCurrencyCode, nextRate),
        nextCurrencyCode
      );
    }

    const factor = nextCurrencyCode === 'NPR' ? nextRate : 1 / nextRate;

    // Single bulk SQL update handles 10,000+ products & coupons without N+1 queries
    await prisma.$transaction(async (tx) => {
      await tx.siteConfig.upsert({
        where: { id: 1 },
        update: updateData,
        create: {
          ...currentConfig,
          ...updateData,
          whatsappTemplates: resolvedCreateTemplates,
          id: 1,
        },
      });

      await tx.$executeRaw`
        UPDATE "Product"
        SET "priceInside" = ROUND(("priceInside" * ${factor})::numeric, 2),
            "priceOutside" = ROUND(("priceOutside" * ${factor})::numeric, 2),
            "originalPrice" = CASE WHEN "originalPrice" IS NOT NULL THEN ROUND(("originalPrice" * ${factor})::numeric, 2) ELSE NULL END,
            "discountFixed" = CASE WHEN "discountFixed" IS NOT NULL THEN ROUND(("discountFixed" * ${factor})::numeric)::integer ELSE NULL END,
            "updatedAt" = NOW()
      `;

      await tx.$executeRaw`
        UPDATE "Coupon"
        SET "discountValue" = CASE WHEN "discountType" = 'FIXED' THEN GREATEST(1, ROUND(("discountValue" * ${factor})::numeric)::integer) ELSE "discountValue" END,
            "minOrderAmount" = CASE WHEN "minOrderAmount" IS NOT NULL THEN ROUND(("minOrderAmount" * ${factor})::numeric)::integer ELSE NULL END,
            "maxDiscountCap" = CASE WHEN "maxDiscountCap" IS NOT NULL THEN ROUND(("maxDiscountCap" * ${factor})::numeric)::integer ELSE NULL END,
            "updatedAt" = NOW()
      `;
    });
  } else {
    await prisma.siteConfig.upsert({
      where: { id: 1 },
      update: updateData,
      create: {
        ...currentConfig,
        ...updateData,
        whatsappTemplates: resolvedCreateTemplates,
        id: 1,
      },
    });
  }

  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'SITE_CONFIG_UPDATED',
    entityType: 'SiteConfig',
    entityId: '1',
    details: { updatedFields: Object.keys(updateData) },
  });

  invalidateSiteConfig();
  revalidatePath('/', 'layout');
  revalidateTag('products');
  revalidatePath('/');
  revalidatePath('/shop');
  revalidatePath('/checkout');
  revalidatePath('/contact');
  revalidatePath('/admin');
  revalidatePath('/admin/settings');
  return { success: true };
}

// --- CATEGORY ACTIONS ---

export async function createCategory(
  data: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const name = String(data.name || '').trim();
    if (!name) return { success: false, error: 'Category name is required' };
    const slug = data.slug
      ? String(data.slug).trim()
      : name.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '');

    const created = await prisma.category.create({
      data: {
        name,
        slug,
        image: data.image ? String(data.image) : null,
        description: data.description ? String(data.description) : null,
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'CATEGORY_CREATED',
      entityType: 'Category',
      entityId: created.id,
      details: { name, slug },
    });
    revalidateTag('categories');
    revalidatePath('/admin/categories');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/category/[slug]', 'page');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to create category' };
  }
}

export async function updateCategory(
  id: string,
  data: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    let deletedAtUpdate: Date | null | undefined = undefined;
    if (data.isArchived === true) {
      deletedAtUpdate = new Date();
    } else if (data.isArchived === false) {
      deletedAtUpdate = null;
    }

    await prisma.category.update({
      where: { id },
      data: {
        name: data.name !== undefined ? String(data.name) : undefined,
        slug: data.slug !== undefined ? String(data.slug) : undefined,
        image: data.image !== undefined ? (data.image ? String(data.image) : null) : undefined,
        description:
          data.description !== undefined
            ? data.description
              ? String(data.description)
              : null
            : undefined,
        isActive: data.isActive !== undefined ? Boolean(data.isActive) : undefined,
        isArchived: data.isArchived !== undefined ? Boolean(data.isArchived) : undefined,
        deletedAt: deletedAtUpdate,
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'CATEGORY_UPDATED',
      entityType: 'Category',
      entityId: id,
    });
    revalidateTag('categories');
    revalidatePath('/admin/categories');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/category/[slug]', 'page');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to update category' };
  }
}

export async function deleteCategory(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const category = await prisma.category.findUnique({ where: { id } });
    if (!category) return { success: false, error: 'Category not found' };

    if (!category.isArchived) {
      return { success: false, error: 'Category must be archived before deletion' };
    }

    const count = await prisma.product.count({ where: { categoryId: id } });
    if (count > 0) return { success: false, error: 'Cannot delete category linked to products.' };

    await prisma.category.delete({ where: { id } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'CATEGORY_DELETED',
      entityType: 'Category',
      entityId: id,
    });
    revalidateTag('categories');
    revalidatePath('/admin/categories');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/category/[slug]', 'page');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to delete category' };
  }
}

// --- PRODUCT & INVENTORY ACTIONS ---

export async function createProduct(
  data: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const name = String(data.name || '').trim();
    if (!name) return { success: false, error: 'Product name is required' };
    const baseSlug =
      name.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '') || `product-${Date.now()}`;
    const existingSlug = await prisma.product.findUnique({
      where: { slug: baseSlug },
      select: { id: true },
    });
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const originalPrice = data.originalPrice ? Number(data.originalPrice) : null;
    const discountPercent = Number(data.discountPercent) || 0;
    let priceInside = Number(data.priceInside) || 0;
    let priceOutside = Number(data.priceOutside) || 0;

    // Only auto-derive prices from MSRP + discount if explicit prices weren't provided
    if (originalPrice && discountPercent > 0 && priceInside <= 0) {
      priceInside = Math.round(originalPrice * (1 - discountPercent / 100));
    }
    if (priceOutside <= 0) {
      priceOutside = priceInside;
    }

    const stockQty = Math.max(0, Math.floor(Number(data.stock) || 0));

    const created = await prisma.$transaction(async (tx) => {
      const p = await tx.product.create({
        data: {
          slug,
          name,
          description: String(data.description || ''),
          priceInside,
          priceOutside,
          originalPrice,
          categoryId: data.categoryId ? String(data.categoryId) : null,
          images: (data.images as string[]) || [],
          features: (data.features as string[]) || [],
          videoUrl: data.videoUrl ? String(data.videoUrl) : null,
          stock: stockQty,
          sku: data.sku ? String(data.sku).trim() || null : null,
          expiryDate: data.expiryDate ? new Date(String(data.expiryDate)) : null,
          weight: data.weight ? String(data.weight) : null,
          dimensions: data.dimensions ? String(data.dimensions) : null,
          discountPercent,
          discountFixed: data.discountFixed ? Number(data.discountFixed) : null,
          discountStart: data.discountStart ? new Date(String(data.discountStart)) : null,
          discountEnd: data.discountEnd ? new Date(String(data.discountEnd)) : null,
          isFeatured: Boolean(data.isFeatured),
          isNew: Boolean(data.isNew),
          isBestSeller: Boolean(data.isBestSeller),
          seoTitle: data.seoTitle ? String(data.seoTitle) : null,
          seoDescription: data.seoDescription ? String(data.seoDescription) : null,
          tags: (data.tags as string[]) || [],
          isBundle: Boolean(data.isBundle),
          bundleItemIds: (data.bundleItemIds as string[]) || [],
          marketingDescription: data.marketingDescription
            ? String(data.marketingDescription)
            : null,
          ingredients: data.ingredients ? String(data.ingredients) : null,
          howToUse: data.howToUse ? String(data.howToUse) : null,
          benefits: (data.benefits as string[]) || [],
          comparisonImages: (data.comparisonImages as string[]) || [],
          faqs: (data.faqs as Prisma.InputJsonValue) || [],
          variants: (data.variants as Prisma.InputJsonValue) || [],
        },
      });

      if (stockQty > 0) {
        await tx.inventoryLog.create({
          data: {
            productId: p.id,
            delta: stockQty,
            previousStock: 0,
            newStock: stockQty,
            reason: 'RESTOCK',
            note: 'Initial product creation stock',
            actorEmail: admin.email,
          },
        });
      }

      return p;
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'PRODUCT_CREATED',
      entityType: 'Product',
      entityId: created.id,
      details: { name, slug, stock: stockQty },
    });
    revalidateTag('products');
    revalidatePath('/admin/products');
    revalidatePath('/admin/inventory');
    revalidatePath('/shop');
    revalidatePath('/');
    return { success: true };
  } catch (error: any) {
    logger.error('Failed to create product', error);
    if (error?.code === 'P2002') {
      return { success: false, error: 'A product with that SKU or slug already exists.' };
    }
    return { success: false, error: 'Failed to create product' };
  }
}

export async function updateProduct(
  id: string,
  data: Record<string, unknown>
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const {
      id: _id,
      createdAt: _c,
      updatedAt: _u,
      reviews: _r,
      orderItems: _o,
      ...rest
    } = data;

    let deletedAtUpdate: Date | null | undefined = undefined;
    if (rest.isArchived === true) {
      deletedAtUpdate = new Date();
    } else if (rest.isArchived === false) {
      deletedAtUpdate = null;
    }

    const existing = await prisma.product.findUnique({
      where: { id },
      select: { stock: true },
    });
    if (!existing) return { success: false, error: 'Product not found' };

    const nextStock =
      rest.stock !== undefined ? Math.max(0, Math.floor(Number(rest.stock) || 0)) : undefined;

    await prisma.$transaction(async (tx) => {
      await tx.product.update({
        where: { id },
        data: {
          name: rest.name !== undefined ? String(rest.name) : undefined,
          description: rest.description !== undefined ? String(rest.description) : undefined,
          priceInside: rest.priceInside !== undefined ? Number(rest.priceInside) : undefined,
          priceOutside: rest.priceOutside !== undefined ? Number(rest.priceOutside) : undefined,
          originalPrice:
            rest.originalPrice !== undefined
              ? rest.originalPrice
                ? Number(rest.originalPrice)
                : null
              : undefined,
          categoryId:
            rest.categoryId !== undefined
              ? rest.categoryId
                ? String(rest.categoryId)
                : null
              : undefined,
          images: rest.images !== undefined ? (rest.images as string[]) : undefined,
          features: rest.features !== undefined ? (rest.features as string[]) : undefined,
          videoUrl:
            rest.videoUrl !== undefined
              ? rest.videoUrl
                ? String(rest.videoUrl)
                : null
              : undefined,
          stock: nextStock,
          sku: rest.sku !== undefined ? (rest.sku ? String(rest.sku).trim() || null : null) : undefined,
          expiryDate:
            rest.expiryDate !== undefined
              ? rest.expiryDate
                ? new Date(String(rest.expiryDate))
                : null
              : undefined,
          weight: rest.weight !== undefined ? (rest.weight ? String(rest.weight) : null) : undefined,
          dimensions:
            rest.dimensions !== undefined
              ? rest.dimensions
                ? String(rest.dimensions)
                : null
              : undefined,
          discountPercent:
            rest.discountPercent !== undefined ? Number(rest.discountPercent) : undefined,
          discountFixed:
            rest.discountFixed !== undefined
              ? rest.discountFixed
                ? Number(rest.discountFixed)
                : null
              : undefined,
          discountStart:
            rest.discountStart !== undefined
              ? rest.discountStart
                ? new Date(String(rest.discountStart))
                : null
              : undefined,
          discountEnd:
            rest.discountEnd !== undefined
              ? rest.discountEnd
                ? new Date(String(rest.discountEnd))
                : null
              : undefined,
          isFeatured: rest.isFeatured !== undefined ? Boolean(rest.isFeatured) : undefined,
          isNew: rest.isNew !== undefined ? Boolean(rest.isNew) : undefined,
          isBestSeller: rest.isBestSeller !== undefined ? Boolean(rest.isBestSeller) : undefined,
          seoTitle:
            rest.seoTitle !== undefined ? (rest.seoTitle ? String(rest.seoTitle) : null) : undefined,
          seoDescription:
            rest.seoDescription !== undefined
              ? rest.seoDescription
                ? String(rest.seoDescription)
                : null
              : undefined,
          tags: rest.tags !== undefined ? (rest.tags as string[]) : undefined,
          isBundle: rest.isBundle !== undefined ? Boolean(rest.isBundle) : undefined,
          bundleItemIds:
            rest.bundleItemIds !== undefined ? (rest.bundleItemIds as string[]) : undefined,
          marketingDescription:
            rest.marketingDescription !== undefined
              ? rest.marketingDescription
                ? String(rest.marketingDescription)
                : null
              : undefined,
          ingredients:
            rest.ingredients !== undefined
              ? rest.ingredients
                ? String(rest.ingredients)
                : null
              : undefined,
          howToUse:
            rest.howToUse !== undefined ? (rest.howToUse ? String(rest.howToUse) : null) : undefined,
          benefits: rest.benefits !== undefined ? (rest.benefits as string[]) : undefined,
          comparisonImages:
            rest.comparisonImages !== undefined ? (rest.comparisonImages as string[]) : undefined,
          faqs: rest.faqs !== undefined ? (rest.faqs as Prisma.InputJsonValue) : undefined,
          variants:
            rest.variants !== undefined ? (rest.variants as Prisma.InputJsonValue) : undefined,
          isActive: rest.isActive !== undefined ? Boolean(rest.isActive) : undefined,
          isArchived: rest.isArchived !== undefined ? Boolean(rest.isArchived) : undefined,
          isDraft: rest.isDraft !== undefined ? Boolean(rest.isDraft) : undefined,
          deletedAt: deletedAtUpdate,
        },
      });

      if (nextStock !== undefined && nextStock !== existing.stock) {
        await tx.inventoryLog.create({
          data: {
            productId: id,
            delta: nextStock - existing.stock,
            previousStock: existing.stock,
            newStock: nextStock,
            reason: 'ADMIN_ADJUSTMENT',
            note: 'Updated from Product Editor',
            actorEmail: admin.email,
          },
        });
      }
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'PRODUCT_UPDATED',
      entityType: 'Product',
      entityId: id,
    });
    revalidateTag('products');
    revalidatePath('/admin/products');
    revalidatePath('/admin/inventory');
    revalidatePath('/shop');
    revalidatePath('/');
    revalidatePath('/products/[slug]', 'page');
    return { success: true };
  } catch (error: any) {
    logger.error('Failed to update product', error);
    if (error?.code === 'P2002') {
      return { success: false, error: 'Duplicate SKU detected.' };
    }
    return { success: false, error: 'Failed to update product' };
  }
}

export async function adjustProductStock(
  productId: string,
  value: number,
  mode: 'DELTA' | 'SET',
  reason: string,
  note?: string
): Promise<{ success: boolean; newStock?: number; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const cleanVal = Math.trunc(Number(value));
    if (!Number.isFinite(cleanVal)) {
      return { success: false, error: 'Invalid stock number' };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, stock: true },
      });
      if (!product) throw new Error('NOT_FOUND');

      const nextStock = mode === 'DELTA' ? Math.max(0, product.stock + cleanVal) : Math.max(0, cleanVal);
      const delta = nextStock - product.stock;

      await tx.product.update({
        where: { id: productId },
        data: { stock: nextStock },
      });

      if (delta !== 0) {
        await tx.inventoryLog.create({
          data: {
            productId,
            delta,
            previousStock: product.stock,
            newStock: nextStock,
            reason: reason || 'ADMIN_ADJUSTMENT',
            note: note?.trim() || null,
            actorEmail: admin.email,
          },
        });
      }
      return nextStock;
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'PRODUCT_STOCK_ADJUSTED',
      entityType: 'Product',
      entityId: productId,
      details: { mode, value: cleanVal, newStock: updated, reason },
    });

    revalidateTag('products');
    revalidatePath('/admin/inventory');
    revalidatePath('/admin/products');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/products/[slug]', 'page');
    return { success: true, newStock: updated };
  } catch {
    return { success: false, error: 'Failed to adjust stock' };
  }
}

export async function bulkUpdateProducts(
  productIds: string[],
  action: 'ACTIVATE' | 'DEACTIVATE' | 'ARCHIVE' | 'RESTORE'
): Promise<{ success: boolean; updatedCount?: number; error?: string }> {
  const admin = await verifyAdmin();
  try {
    if (!Array.isArray(productIds) || productIds.length === 0) {
      return { success: false, error: 'No products selected' };
    }
    const data: Prisma.ProductUpdateManyMutationInput =
      action === 'ACTIVATE'
        ? { isActive: true, isDraft: false }
        : action === 'DEACTIVATE'
          ? { isActive: false }
          : action === 'ARCHIVE'
            ? { isArchived: true, isActive: false, deletedAt: new Date() }
            : { isArchived: false, deletedAt: null };

    const res = await prisma.product.updateMany({
      where: { id: { in: productIds } },
      data,
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: `PRODUCT_BULK_${action}`,
      entityType: 'Product',
      details: { productIds, updatedCount: res.count },
    });

    revalidateTag('products');
    revalidatePath('/admin/products');
    revalidatePath('/admin/inventory');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/products/[slug]', 'page');
    return { success: true, updatedCount: res.count };
  } catch {
    return { success: false, error: 'Bulk product update failed' };
  }
}

export async function deleteProduct(id: string): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const product = await prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { orderItems: true } } },
    });

    if (!product) return { success: false, error: 'Product not found' };

    if (!product.isArchived) {
      return { success: false, error: 'Product must be archived before deletion' };
    }

    if (product._count.orderItems > 0) {
      return { success: false, error: 'Cannot delete product with order history.' };
    }

    await prisma.product.delete({ where: { id } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'PRODUCT_DELETED',
      entityType: 'Product',
      entityId: id,
    });

    revalidateTag('products');
    revalidatePath('/admin/products');
    revalidatePath('/admin/inventory');
    revalidatePath('/shop');
    revalidatePath('/');
    revalidatePath('/products/[slug]', 'page');
    return { success: true };
  } catch (error) {
    logger.error('Failed to delete product', error);
    return { success: false, error: 'Failed to delete product' };
  }
}

// --- REVIEW ACTIONS ---

function revalidateReviewPaths() {
  revalidateTag('products');
  revalidatePath('/admin/reviews');
  revalidatePath('/products/[slug]', 'page');
}

export async function approveReview(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.review.update({ where: { id }, data: { approved: true, isHidden: false } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'REVIEW_APPROVED',
    entityType: 'Review',
    entityId: id,
  });
  revalidateReviewPaths();
  return { success: true };
}

export async function rejectReview(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.review.update({ where: { id }, data: { approved: false, isHidden: true } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'REVIEW_REJECTED',
    entityType: 'Review',
    entityId: id,
  });
  revalidateReviewPaths();
  return { success: true };
}

export async function deleteReview(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.review.delete({ where: { id } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'REVIEW_DELETED',
    entityType: 'Review',
    entityId: id,
  });
  revalidateReviewPaths();
  return { success: true };
}

export async function bulkModerateReviews(
  ids: string[],
  action: 'APPROVE' | 'HIDE' | 'DELETE'
): Promise<{ success: boolean; count?: number }> {
  const admin = await verifyAdmin();
  if (!Array.isArray(ids) || ids.length === 0) return { success: false };

  let count = 0;
  if (action === 'DELETE') {
    const res = await prisma.review.deleteMany({ where: { id: { in: ids } } });
    count = res.count;
  } else {
    const res = await prisma.review.updateMany({
      where: { id: { in: ids } },
      data: action === 'APPROVE' ? { approved: true, isHidden: false } : { isHidden: true },
    });
    count = res.count;
  }

  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: `REVIEW_BULK_${action}`,
    entityType: 'Review',
    details: { ids, count },
  });
  revalidateReviewPaths();
  return { success: true, count };
}

export async function toggleVerifiedPurchase(
  id: string,
  verified: boolean
): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.review.update({
    where: { id },
    data: { verifiedPurchase: verified, isVerified: verified },
  });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'REVIEW_VERIFIED_TOGGLED',
    entityType: 'Review',
    entityId: id,
    details: { verified },
  });
  revalidateReviewPaths();
  return { success: true };
}

export async function toggleReviewVisibility(
  id: string,
  isHidden: boolean
): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.review.update({ where: { id }, data: { isHidden } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: isHidden ? 'REVIEW_HIDDEN' : 'REVIEW_SHOWN',
    entityType: 'Review',
    entityId: id,
  });
  revalidateReviewPaths();
  return { success: true };
}

export async function toggleReviewFeatured(
  id: string,
  isFeatured: boolean
): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.review.update({ where: { id }, data: { isFeatured } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'REVIEW_FEATURED_TOGGLED',
    entityType: 'Review',
    entityId: id,
    details: { isFeatured },
  });
  revalidateReviewPaths();
  return { success: true };
}

export async function editReview(
  id: string,
  comment: string,
  rating: number
): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.review.update({ where: { id }, data: { comment, rating } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'REVIEW_EDITED',
    entityType: 'Review',
    entityId: id,
    details: { rating },
  });
  revalidateReviewPaths();
  return { success: true };
}

// --- TRANSFORMATION ACTIONS ---

export async function createTransformation(
  data: any
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const created = await prisma.transformation.create({
      data: {
        beforeImage: data.beforeImage,
        afterImage: data.afterImage,
        caption: data.caption || null,
        durationUsed: data.durationUsed || null,
        productId: data.productId,
        isFeatured: Boolean(data.isFeatured),
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'TRANSFORMATION_CREATED',
      entityType: 'Transformation',
      entityId: created.id,
      details: { productId: data.productId },
    });
    revalidateTag('products');
    revalidatePath('/admin/transformations');
    revalidatePath('/');
    revalidatePath('/products/[slug]', 'page');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to create transformation' };
  }
}

export async function updateTransformation(
  id: string,
  data: any
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.transformation.update({
      where: { id },
      data: {
        beforeImage: data.beforeImage,
        afterImage: data.afterImage,
        caption: data.caption || null,
        durationUsed: data.durationUsed || null,
        productId: data.productId,
        isFeatured: Boolean(data.isFeatured),
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'TRANSFORMATION_UPDATED',
      entityType: 'Transformation',
      entityId: id,
    });
    revalidateTag('products');
    revalidatePath('/admin/transformations');
    revalidatePath('/');
    revalidatePath('/products/[slug]', 'page');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to update transformation' };
  }
}

export async function deleteTransformation(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  try {
    await prisma.transformation.delete({ where: { id } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'TRANSFORMATION_DELETED',
      entityType: 'Transformation',
      entityId: id,
    });
    revalidateTag('products');
    revalidatePath('/admin/transformations');
    revalidatePath('/');
    revalidatePath('/products/[slug]', 'page');
    return { success: true };
  } catch {
    return { success: false };
  }
}

// --- BLACKLIST ACTIONS ---

export async function addToBlacklist(
  phone: string,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const normalized = normalizeNepalPhone(phone.trim());
    if (!normalized) return { success: false, error: 'Valid phone required' };
    await prisma.blockedCustomer.create({
      data: { phone: normalized, reason: reason.trim() },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'CUSTOMER_BLACKLISTED',
      entityType: 'BlockedCustomer',
      details: { phone: normalized, reason: reason.trim() },
    });
    revalidatePath('/admin/customers');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed or already exists' };
  }
}

export async function removeFromBlacklist(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.blockedCustomer.delete({ where: { id } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'CUSTOMER_UNBLACKLISTED',
    entityType: 'BlockedCustomer',
    entityId: id,
  });
  revalidatePath('/admin/customers');
  return { success: true };
}

// --- USER ACCOUNT MANAGEMENT ---

export async function toggleUserActive(
  userId: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { isActive },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      entityType: 'User',
      entityId: userId,
    });
    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to update customer account status' };
  }
}

// --- MESSAGE ACTIONS ---

export async function toggleMessageResolved(
  id: string,
  isResolved: boolean
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.contactMessage.update({
      where: { id },
      data: { isResolved },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: isResolved ? 'MESSAGE_RESOLVED' : 'MESSAGE_REOPENED',
      entityType: 'ContactMessage',
      entityId: id,
    });
    revalidatePath('/admin/messages');
    return { success: true };
  } catch (error) {
    logger.error('Failed to toggle message resolved state', error);
    return { success: false, error: 'Failed to update message' };
  }
}

export async function bulkUpdateMessages(
  ids: string[],
  action: 'RESOLVE' | 'REOPEN' | 'DELETE'
): Promise<{ success: boolean; count?: number }> {
  const admin = await verifyAdmin();
  if (!Array.isArray(ids) || ids.length === 0) return { success: false };

  let count = 0;
  if (action === 'DELETE') {
    const res = await prisma.contactMessage.deleteMany({ where: { id: { in: ids } } });
    count = res.count;
  } else {
    const res = await prisma.contactMessage.updateMany({
      where: { id: { in: ids } },
      data: { isResolved: action === 'RESOLVE' },
    });
    count = res.count;
  }

  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: `MESSAGE_BULK_${action}`,
    entityType: 'ContactMessage',
    details: { ids, count },
  });
  revalidatePath('/admin/messages');
  return { success: true, count };
}

export async function deleteMessage(id: string): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.contactMessage.delete({ where: { id } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'MESSAGE_DELETED',
      entityType: 'ContactMessage',
      entityId: id,
    });
    revalidatePath('/admin/messages');
    return { success: true };
  } catch (error) {
    logger.error('Failed to delete message', error);
    return { success: false, error: 'Failed to delete message' };
  }
}

export async function getHomepageContent() {
  await verifyAdmin();
  let content = await prisma.homepageContent.findUnique({ where: { id: 1 } });
  if (!content) {
    content = await prisma.homepageContent.create({
      data: { id: 1, heroSlides: [], banners: [], promotionalImages: [] },
    });
  }
  return content;
}

export async function updateHomepageContent(
  data: any
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.homepageContent.upsert({
      where: { id: 1 },
      update: {
        heroSlides: data.heroSlides || [],
        banners: data.banners || [],
        promotionalImages: data.promotionalImages || [],
        noticeBarText: data.noticeBarText || null,
        noticeBarEnabled: Boolean(data.noticeBarEnabled),
        noticeBarStill: Boolean(data.noticeBarStill),
        heritageSubtitle: data.heritageSubtitle !== undefined ? data.heritageSubtitle : undefined,
        heritageTitle: data.heritageTitle !== undefined ? data.heritageTitle : undefined,
        heritageBody: data.heritageBody !== undefined ? data.heritageBody : undefined,
        communityReviews: data.communityReviews || [],
      },
      create: {
        id: 1,
        heroSlides: data.heroSlides || [],
        banners: data.banners || [],
        promotionalImages: data.promotionalImages || [],
        noticeBarText: data.noticeBarText || null,
        noticeBarEnabled: Boolean(data.noticeBarEnabled),
        noticeBarStill: Boolean(data.noticeBarStill),
        heritageSubtitle: data.heritageSubtitle || 'OUR HERITAGE',
        heritageTitle: data.heritageTitle || 'Honoring the Art of Korean Cosmetics.',
        heritageBody: data.heritageBody || '',
        communityReviews: data.communityReviews || [],
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'HOMEPAGE_CONTENT_UPDATED',
      entityType: 'HomepageContent',
      entityId: '1',
    });
    invalidateSiteConfig();
  revalidatePath('/', 'layout');
    revalidatePath('/');
    revalidatePath('/admin/homepage');
    return { success: true };
  } catch (error) {
    logger.error('Failed to update homepage content', error);
    return { success: false, error: 'Database error' };
  }
}

export async function getProductsForDropdown() {
  await verifyAdmin();
  return prisma.product
    .findMany({
      where: { isActive: true, isArchived: false, isDraft: false },
      select: { id: true, name: true, images: true },
      orderBy: { createdAt: 'desc' },
      take: 60,
    })
    .then((products) =>
      products.map((p) => ({
        id: p.id,
        name: p.name,
        image: p.images?.[0] || '',
      }))
    );
}

export async function resendNotification(
  orderId: string,
  type: 'SMS' | 'EMAIL'
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        customerName: true,
        email: true,
        phone: true,
        status: true,
        trackingNumber: true,
        courierName: true,
        rejectionReason: true,
        isInsideValley: true,
        total: true,
      },
    });
    if (!order) return { success: false, error: 'Order not found' };

    if (type === 'EMAIL' && !process.env.RESEND_API_KEY) {
      return { success: false, error: 'RESEND_API_KEY is not configured in environment.' };
    }
    if (type === 'SMS' && !process.env.SPARROW_SMS_TOKEN) {
      return { success: false, error: 'SPARROW_SMS_TOKEN is not configured in environment.' };
    }

    const res = await sendOrderStatusNotification({
      orderId: order.id,
      customerName: order.customerName,
      email: order.email,
      phone: order.phone,
      status: order.status,
      trackingNumber: order.trackingNumber,
      courierName: order.courierName,
      rejectionReason: order.rejectionReason,
      isInsideValley: order.isInsideValley,
      total: decimalToNumber(order.total),
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: `NOTIFICATION_RESENT_${type}`,
      entityType: 'Order',
      entityId: orderId,
      details: res,
    });

    revalidatePath('/admin');
    if (type === 'EMAIL' && !res.emailSent) {
      return { success: false, error: res.reason || 'Email dispatch failed or disabled in Settings.' };
    }
    if (type === 'SMS' && !res.smsSent) {
      return { success: false, error: 'SMS dispatch failed or SMS notifications disabled in Settings.' };
    }
    return { success: true };
  } catch (error) {
    logger.error('Failed to resend notification', error);
    return { success: false, error: 'Failed to dispatch notification' };
  }
}

// --- ADMIN ORDER ACTION ---

export async function createAdminOrder(
  data: any
): Promise<{ success: boolean; id?: string; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const config = await prisma.siteConfig.findUnique({ where: { id: 1 } });
    const rawItems = Array.isArray(data.items) ? data.items : [];
    if (rawItems.length === 0) {
      return { success: false, error: 'At least one item is required' };
    }

    const consolidatedMap = new Map<string, { productId: string; quantity: number }>();
    for (const raw of rawItems) {
      const qty = Math.floor(Number(raw?.quantity));
      if (!raw?.productId || !Number.isFinite(qty) || qty < 1) {
        return { success: false, error: 'Each order item must have valid product and quantity >= 1' };
      }
      const existing = consolidatedMap.get(raw.productId);
      if (existing) existing.quantity += qty;
      else consolidatedMap.set(raw.productId, { productId: String(raw.productId), quantity: qty });
    }

    const itemsList = Array.from(consolidatedMap.values());
    const sortedProductIds = itemsList.map((i) => i.productId).sort();
    const products = await prisma.product.findMany({
      where: {
        id: { in: sortedProductIds },
        isArchived: false,
        isDeleted: false,
      },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    const orderItemsData: Array<{ productId: string; quantity: number; price: number }> = [];
    let subtotal = 0;

    for (const item of itemsList) {
      const product = productMap.get(item.productId);
      if (!product) throw new Error(`Product not found or archived: ${item.productId}`);

      const normalized = normalizeProductPrices(product);
      const unitPrice = data.isInsideValley ? normalized.priceInside : normalized.priceOutside;
      subtotal = roundTwoDecimals(subtotal + unitPrice * item.quantity);

      orderItemsData.push({
        productId: item.productId,
        quantity: item.quantity,
        price: unitPrice,
      });
    }

    let deliveryCharge = 0;
    if (config) {
      if (subtotal < (config.freeDeliveryThreshold || 5000)) {
        deliveryCharge = data.isInsideValley
          ? config.deliveryChargeInside || 0
          : config.deliveryChargeOutside || 150;
      }
    }

    const paymentMethod = ['COD', 'QR_FONEPAY', 'QR_ESEWA', 'BANK_TRANSFER'].includes(
      String(data.paymentMethod)
    )
      ? String(data.paymentMethod)
      : 'COD';
    const codFee = paymentMethod === 'COD' ? config?.codFee || 0 : 0;
    const deliveryFeeTotal = deliveryCharge + codFee;
    const finalTotal = roundTwoDecimals(subtotal + deliveryFeeTotal);
    const normalizedPhone = normalizeNepalPhone(String(data.phone || ''));

    const order = await prisma.$transaction(async (tx) => {
      const movements: Array<{
        productId: string;
        delta: number;
        previousStock: number;
        newStock: number;
        note: string;
      }> = [];

      for (const productId of sortedProductIds) {
        const item = consolidatedMap.get(productId)!;
        const rows = await tx.$queryRaw<Array<{ stock: number }>>`
          UPDATE "Product"
          SET "stock" = "stock" - ${item.quantity},
              "totalOrdersCount" = "totalOrdersCount" + ${item.quantity},
              "updatedAt" = NOW()
          WHERE "id" = ${productId} AND "stock" >= ${item.quantity}
          RETURNING "stock"
        `;
        if (!rows || rows.length === 0) {
          throw new Error(
            `Insufficient stock for product ${productMap.get(productId)?.name || productId}`
          );
        }
        movements.push({
          productId,
          delta: -item.quantity,
          previousStock: rows[0].stock + item.quantity,
          newStock: rows[0].stock,
          note: 'Manual admin order',
        });
      }

      // Bundle component deductions
      const bundleMap = new Map<string, number>();
      for (const item of itemsList) {
        const product = productMap.get(item.productId);
        if (product?.isBundle && product.bundleItemIds.length > 0) {
          for (const bId of product.bundleItemIds) {
            bundleMap.set(bId, (bundleMap.get(bId) || 0) + item.quantity);
          }
        }
      }
      for (const bId of Array.from(bundleMap.keys()).sort()) {
        const qty = bundleMap.get(bId) || 0;
        const rows = await tx.$queryRaw<Array<{ stock: number }>>`
          UPDATE "Product"
          SET "stock" = "stock" - ${qty}, "updatedAt" = NOW()
          WHERE "id" = ${bId} AND "stock" >= ${qty}
          RETURNING "stock"
        `;
        if (!rows || rows.length === 0) {
          throw new Error('Insufficient stock for bundled item');
        }
        movements.push({
          productId: bId,
          delta: -qty,
          previousStock: rows[0].stock + qty,
          newStock: rows[0].stock,
          note: 'Manual admin bundle component deduction',
        });
      }

      const created = await tx.order.create({
        data: {
          customerName: String(data.customerName || '').trim(),
          phone: normalizedPhone,
          email: data.email || null,
          province: data.province || 'N/A',
          district: data.district || 'N/A',
          address: String(data.address || '').trim(),
          landmark: data.landmark || null,
          isInsideValley: Boolean(data.isInsideValley),
          orderSource: 'ADMIN_MANUAL',
          paymentMethod: paymentMethod as any,
          paymentVerificationStatus:
            paymentMethod !== 'COD' && data.paymentReference ? 'PROOF_SUBMITTED' : 'UNPAID',
          paymentReference: data.paymentReference || null,
          notes: data.notes || null,
          subtotal,
          deliveryFee: deliveryFeeTotal,
          taxAmount: 0,
          total: finalTotal,
          ipAddress: 'admin_manual',
          idempotencyKey: `admin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          items: {
            create: orderItemsData.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
              price: item.price,
            })),
          },
        },
      });

      if (movements.length > 0) {
        await tx.inventoryLog.createMany({
          data: movements.map((m) => ({
            productId: m.productId,
            orderId: created.id,
            delta: m.delta,
            previousStock: m.previousStock,
            newStock: m.newStock,
            reason: 'ORDER_PLACED',
            note: m.note,
            actorEmail: admin.email,
          })),
        });
      }

      return created;
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'MANUAL_ORDER_CREATED',
      entityType: 'Order',
      entityId: order.id,
      details: { total: finalTotal, paymentMethod, phone: normalizedPhone },
    });
    revalidateTag('products');
    revalidatePath('/admin');
    revalidatePath('/admin/orders');
    revalidatePath('/admin/inventory');
    revalidatePath('/admin/products');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/products/[slug]', 'page');
    return { success: true, id: order.id };
  } catch (error: any) {
    logger.error('Admin order creation failed', error);
    return { success: false, error: error.message || 'Failed to create order' };
  }
}

// --- COUPON ACTIONS ---

const CouponInputSchema = z.object({
  code: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300).optional().nullable(),
  discountType: z.enum(['PERCENTAGE', 'FIXED']),
  discountValue: z.coerce.number().int().min(1),
  appliesToAll: z.boolean().default(true),
  productIds: z.array(z.string()).default([]),
  categoryIds: z.array(z.string()).default([]),
  minOrderAmount: z.coerce.number().int().nonnegative().optional().nullable(),
  maxDiscountCap: z.coerce.number().int().nonnegative().optional().nullable(),
  usageLimit: z.coerce.number().int().positive().optional().nullable(),
  perUserLimit: z.coerce.number().int().nonnegative().optional().nullable(),
  startsAt: z.union([z.string(), z.date(), z.null()]).optional(),
  expiresAt: z.union([z.string(), z.date(), z.null()]).optional(),
  isActive: z.boolean().default(true),
});

export async function createCoupon(
  data: any
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const parsed = CouponInputSchema.parse({
      ...data,
      code: String(data?.code || '').trim().toUpperCase(),
    });
    const created = await prisma.coupon.create({
      data: {
        ...parsed,
        startsAt: parsed.startsAt ? new Date(parsed.startsAt) : null,
        expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'COUPON_CREATED',
      entityType: 'Coupon',
      entityId: created.id,
      details: { code: created.code },
    });
    revalidatePath('/admin/coupons');
    return { success: true };
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'Invalid coupon values' };
    }
    if (error.code === 'P2002') return { success: false, error: 'Coupon code already exists' };
    return { success: false, error: 'Failed to create coupon' };
  }
}

export async function updateCoupon(
  id: string,
  data: any
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const parsed = CouponInputSchema.partial().parse({
      ...data,
      ...(data?.code !== undefined ? { code: String(data.code).trim().toUpperCase() } : {}),
    });

    await prisma.coupon.update({
      where: { id },
      data: {
        ...parsed,
        ...(parsed.startsAt !== undefined
          ? { startsAt: parsed.startsAt ? new Date(parsed.startsAt) : null }
          : {}),
        ...(parsed.expiresAt !== undefined
          ? { expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null }
          : {}),
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'COUPON_UPDATED',
      entityType: 'Coupon',
      entityId: id,
      details: { code: parsed.code },
    });
    revalidatePath('/admin/coupons');
    return { success: true };
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'Invalid coupon values' };
    }
    if (error.code === 'P2002') return { success: false, error: 'Coupon code already exists' };
    return { success: false, error: 'Failed to update coupon' };
  }
}

export async function toggleCouponActive(
  id: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.coupon.update({ where: { id }, data: { isActive } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: isActive ? 'COUPON_ACTIVATED' : 'COUPON_DEACTIVATED',
      entityType: 'Coupon',
      entityId: id,
    });
    revalidatePath('/admin/coupons');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed' };
  }
}

export async function softDeleteCoupon(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.coupon.update({ where: { id }, data: { deletedAt: new Date() } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'COUPON_ARCHIVED',
    entityType: 'Coupon',
    entityId: id,
  });
  revalidatePath('/admin/coupons');
  return { success: true };
}

export async function restoreCoupon(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.coupon.update({ where: { id }, data: { deletedAt: null } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'COUPON_RESTORED',
    entityType: 'Coupon',
    entityId: id,
  });
  revalidatePath('/admin/coupons');
  return { success: true };
}

export async function permanentDeleteCoupon(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.coupon.delete({ where: { id } });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'COUPON_DELETED',
    entityType: 'Coupon',
    entityId: id,
  });
  revalidatePath('/admin/coupons');
  return { success: true };
}

export async function duplicateCoupon(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const existing = await prisma.coupon.findUnique({ where: { id } });
    if (!existing) return { success: false, error: 'Not found' };

    const { id: _id, code, createdAt: _c, updatedAt: _u, usageCount: _uc, ...rest } = existing;
    const created = await prisma.coupon.create({
      data: {
        ...rest,
        code: `${code}_COPY_${Math.floor(Math.random() * 1000)}`,
        usageCount: 0,
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'COUPON_DUPLICATED',
      entityType: 'Coupon',
      entityId: created.id,
      details: { sourceId: id, code: created.code },
    });
    revalidatePath('/admin/coupons');
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to duplicate' };
  }
}

const ProductCsvRowSchema = z.object({
  slug: z.string().min(2).max(160),
  name: z.string().min(2).max(200),
  sku: z.string().max(80).optional(),
  priceInside: z.number().nonnegative(),
  priceOutside: z.number().nonnegative(),
  originalPrice: z.number().nonnegative().nullable().optional(),
  stock: z.number().int().min(0),
  expiryDate: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
  description: z.string().optional(),
});

export async function importProductsCsv(
  rawRows: unknown[]
): Promise<{ success: boolean; created?: number; updated?: number; error?: string }> {
  const admin = await verifyAdmin();
  try {
    if (!Array.isArray(rawRows) || rawRows.length === 0) {
      return { success: false, error: 'No product rows provided' };
    }
    const parsedRows = z.array(ProductCsvRowSchema).max(500).parse(rawRows);
    let created = 0;
    let updated = 0;

    for (const row of parsedRows) {
      const slug = row.slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!slug) continue;

      const parsedExpiry =
        row.expiryDate && !Number.isNaN(Date.parse(row.expiryDate))
          ? new Date(row.expiryDate)
          : null;

      const existing = await prisma.product.findUnique({
        where: { slug },
        select: { id: true },
      });

      if (existing) {
        await prisma.product.update({
          where: { id: existing.id },
          data: {
            name: row.name.trim(),
            ...(row.sku !== undefined ? { sku: row.sku.trim() || null } : {}),
            priceInside: row.priceInside,
            priceOutside: row.priceOutside,
            ...(row.originalPrice !== undefined ? { originalPrice: row.originalPrice } : {}),
            stock: row.stock,
            ...(row.expiryDate !== undefined ? { expiryDate: parsedExpiry } : {}),
            ...(row.isActive !== undefined ? { isActive: row.isActive } : {}),
            ...(row.description ? { description: row.description.trim() } : {}),
          },
        });
        updated++;
      } else {
        await prisma.product.create({
          data: {
            slug,
            name: row.name.trim(),
            sku: row.sku?.trim() || null,
            priceInside: row.priceInside,
            priceOutside: row.priceOutside,
            originalPrice: row.originalPrice ?? null,
            stock: row.stock,
            expiryDate: parsedExpiry,
            isActive: row.isActive ?? true,
            description: row.description?.trim() || `${row.name.trim()} — Luxe Moon Nepal`,
            images: ['/products/shampoo.jpg'],
            features: [],
            benefits: [],
          },
        });
        created++;
      }
    }

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'PRODUCTS_CSV_IMPORTED',
      entityType: 'Product',
      details: { created, updated, count: parsedRows.length },
    });

    revalidateTag('products');
    revalidatePath('/admin/products');
    revalidatePath('/admin/inventory');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/products/[slug]', 'page');
    return { success: true, created, updated };
  } catch (error) {
    logger.error('CSV import failed', error);
    return { success: false, error: error instanceof Error ? error.message : 'Invalid CSV rows' };
  }
}

export async function markStockAlertNotified(id: string): Promise<{ success: boolean }> {
  const admin = await verifyAdmin();
  await prisma.stockAlert.update({
    where: { id },
    data: { notifiedAt: new Date() },
  });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'STOCK_ALERT_NOTIFIED',
    entityType: 'StockAlert',
    entityId: id,
  });
  revalidatePath('/admin/inventory');
  return { success: true };
}
