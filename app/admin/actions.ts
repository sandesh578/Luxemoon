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
import { normalizeNepalPhone, isValidNepalMobile } from '@/lib/nepal-validation';
import { calculateDiscountedPrice } from '@/lib/settings';
import { sanitizeWhatsAppTemplatesInput } from '@/lib/whatsapp';
import { sanitizeExternalHref } from '@/lib/security';
import { sanitizeAdminHtml } from '@/lib/sanitize-admin-html';
import { extractCloudinaryPublicId, sanitizePlainText } from '@/lib/upload-config';
import { deleteCloudinaryAssetIfUnused } from '@/lib/media-cleanup';
import {
  normalizeHomepageSections,
  sanitizeHeroSlide,
  type HeroSlideConfig,
} from '@/lib/homepage-sections';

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
const ALLOWED_ORDER_TRANSITIONS: Record<string, Set<string>> = {
  PENDING: new Set(['CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED']),
  CONFIRMED: new Set(['SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURN_REQUESTED', 'RETURNED', 'REFUNDED']),
  SHIPPED: new Set(['DELIVERED', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED', 'REFUNDED']),
  DELIVERED: new Set(['RETURN_REQUESTED', 'RETURNED', 'REFUNDED']),
  RETURN_REQUESTED: new Set(['DELIVERED', 'RETURNED', 'REFUNDED']),
  RETURNED: new Set(['REFUNDED']),
  REFUNDED: new Set([]),
  CANCELLED: new Set(['PENDING', 'CONFIRMED']),
};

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

async function executeOrderStatusUpdate(
  admin: { email: string },
  orderId: string,
  newStatus: string,
  phone: string,
  lastUpdatedAt?: Date | string,
  rejectionReason?: string,
  trackingNumber?: string,
  courierName?: string,
  refundAmount?: number,
  options?: { skipRevalidate?: boolean }
): Promise<{ success: boolean; updatedAt?: string; error?: string }> {
  if (!VALID_ORDER_STATUSES.has(newStatus)) {
    return { success: false, error: 'Invalid order status' };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Acquire row-level lock before reading order.status to serialize concurrent updates/cancellations
      await tx.$executeRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;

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

      if (order.status !== newStatus) {
        const allowedTargets = ALLOWED_ORDER_TRANSITIONS[order.status];
        if (allowedTargets && !allowedTargets.has(newStatus)) {
          return {
            error: `Cannot change order from ${order.status} to ${newStatus}` as const,
          };
        }
      }

      if (refundAmount !== undefined) {
        const maxTotal = decimalToNumber(order.total);
        if (!Number.isFinite(refundAmount) || refundAmount < 0 || refundAmount > maxTotal) {
          return {
            error: `Refund amount must be between 0 and ${maxTotal}` as const,
          };
        }
      }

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

      // Build deterministic product + variant stock adjustments
      const stockMap = new Map<string, number>();
      const variantQtyByProduct = new Map<string, Map<string, number>>();
      for (const item of order.items) {
        stockMap.set(item.productId, (stockMap.get(item.productId) || 0) + item.quantity);
        if (item.variantLabel) {
          let vMap = variantQtyByProduct.get(item.productId);
          if (!vMap) {
            vMap = new Map<string, number>();
            variantQtyByProduct.set(item.productId, vMap);
          }
          vMap.set(item.variantLabel, (vMap.get(item.variantLabel) || 0) + item.quantity);
        }
        if (item.product.isBundle && item.product.bundleItemIds.length > 0) {
          for (const bId of item.product.bundleItemIds) {
            stockMap.set(bId, (stockMap.get(bId) || 0) + item.quantity);
          }
        }
      }
      const sortedProductIds = Array.from(stockMap.keys()).sort();

      const isReturnStatus =
        newStatus === 'RETURN_REQUESTED' || newStatus === 'RETURNED' || newStatus === 'REFUNDED';

      const statusGuard = await tx.order.updateMany({
        where: { id: orderId, status: order.status },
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
      });

      if (statusGuard.count === 0) {
        throw new Error('CONCURRENT_ORDER_UPDATE');
      }

      if (wasHeld && willRelease) {
        for (const productId of sortedProductIds) {
          const qty = stockMap.get(productId) || 0;
          const mainQty = order.items
            .filter((it) => it.productId === productId)
            .reduce((acc, it) => acc + it.quantity, 0);
          const lockedRows = await tx.$queryRaw<
            Array<{ stock: number; totalOrdersCount: number; variants: Prisma.JsonValue | null }>
          >`
            SELECT "stock", "totalOrdersCount", "variants" FROM "Product" WHERE "id" = ${productId} FOR UPDATE
          `;
          const locked = lockedRows[0];
          if (!locked) continue;

          let nextVariants: Prisma.InputJsonValue | undefined;
          const vRestore = variantQtyByProduct.get(productId);
          if (vRestore && Array.isArray(locked.variants)) {
            nextVariants = (locked.variants as Array<Record<string, unknown>>).map((v) => {
              if (!v || typeof v !== 'object') return v;
              const addQty = typeof v.name === 'string' ? vRestore.get(v.name) || 0 : 0;
              if (addQty > 0 && typeof v.stock === 'number') {
                return { ...v, stock: v.stock + addQty };
              }
              return v;
            }) as unknown as Prisma.InputJsonValue;
          }

          const newStock = locked.stock + qty;
          await tx.product.update({
            where: { id: productId },
            data: {
              stock: newStock,
              ...(mainQty > 0
                ? { totalOrdersCount: Math.max(0, locked.totalOrdersCount - mainQty) }
                : {}),
              ...(nextVariants !== undefined ? { variants: nextVariants } : {}),
            },
          });

          await tx.inventoryLog.create({
            data: {
              productId,
              orderId,
              delta: qty,
              previousStock: locked.stock,
              newStock,
              reason: newStatus === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_RETURNED',
              note: rejectionReason || `Admin status -> ${newStatus}`,
              actorEmail: admin.email,
            },
          });
        }
        if (order.couponId && newStatus === 'CANCELLED') {
          await tx.coupon.updateMany({
            where: { id: order.couponId, usageCount: { gt: 0 } },
            data: { usageCount: { decrement: 1 } },
          });
        }
      } else if (!wasHeld && willHold) {
        // Global Lock Order: Product rows first, then Coupon capacity check & increment
        for (const productId of sortedProductIds) {
          const qty = stockMap.get(productId) || 0;
          const mainQty = order.items
            .filter((it) => it.productId === productId)
            .reduce((acc, it) => acc + it.quantity, 0);
          const lockedRows = await tx.$queryRaw<
            Array<{ stock: number; variants: Prisma.JsonValue | null }>
          >`
            SELECT "stock", "variants" FROM "Product" WHERE "id" = ${productId} FOR UPDATE
          `;
          const locked = lockedRows[0];
          if (!locked || locked.stock < qty) {
            throw new Error('INSUFFICIENT_STOCK_REACTIVATE');
          }

          let nextVariants: Prisma.InputJsonValue | undefined;
          const vDemands = variantQtyByProduct.get(productId);
          if (vDemands && Array.isArray(locked.variants)) {
            nextVariants = (locked.variants as Array<Record<string, unknown>>).map((v) => {
              if (!v || typeof v !== 'object') return v;
              const need = typeof v.name === 'string' ? vDemands.get(v.name) || 0 : 0;
              if (need > 0 && typeof v.stock === 'number') {
                if (v.stock < need) throw new Error('INSUFFICIENT_STOCK_REACTIVATE');
                return { ...v, stock: v.stock - need };
              }
              return v;
            }) as unknown as Prisma.InputJsonValue;
          }

          const newStock = locked.stock - qty;
          await tx.product.update({
            where: { id: productId },
            data: {
              stock: newStock,
              ...(mainQty > 0 ? { totalOrdersCount: { increment: mainQty } } : {}),
              ...(nextVariants !== undefined ? { variants: nextVariants } : {}),
            },
          });

          await tx.inventoryLog.create({
            data: {
              productId,
              orderId,
              delta: -qty,
              previousStock: locked.stock,
              newStock,
              reason: 'ORDER_PLACED',
              note: `Order reactivated -> ${newStatus}`,
              actorEmail: admin.email,
            },
          });
        }
        if (order.couponId && order.status === 'CANCELLED') {
          const couponRow = await tx.coupon.findUnique({
            where: { id: order.couponId },
            select: { id: true, usageLimit: true },
          });
          if (couponRow) {
            const incremented = await tx.coupon.updateMany({
              where: {
                id: couponRow.id,
                ...(couponRow.usageLimit !== null
                  ? { usageCount: { lt: couponRow.usageLimit } }
                  : {}),
              },
              data: { usageCount: { increment: 1 } },
            });
            if (incremented.count === 0) {
              throw new Error('COUPON_CAPACITY_EXCEEDED');
            }
          }
        }
      }

      const updated = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: {
          id: true,
          status: true,
          updatedAt: true,
          customerName: true,
          phone: true,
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
        phone: phone || result.updated.phone,
        status: newStatus,
        trackingNumber,
        courierName,
        rejectionReason,
        isInsideValley: result.updated.isInsideValley,
        total: decimalToNumber(result.updated.total),
      }).catch((e: unknown) => logger.error('Notification Error', e));
    }

    if (!options?.skipRevalidate) {
      revalidateTag('admin-dashboard');
      revalidatePath('/admin');
      if (
        ['CANCELLED', 'RETURNED', 'REFUNDED'].includes(newStatus) ||
        ['CANCELLED', 'RETURNED', 'REFUNDED'].includes(result.fromStatus)
      ) {
        revalidateTag('products');
        revalidatePath('/admin/inventory');
        revalidatePath('/admin/products');
        revalidatePath('/');
        revalidatePath('/shop');
        revalidatePath('/category/[slug]', 'page');
        revalidatePath('/products/[slug]', 'page');
      }
    }
    return { success: true, updatedAt: result.updated.updatedAt.toISOString() };
  } catch (error) {
    if (error instanceof Error && error.message === 'INSUFFICIENT_STOCK_REACTIVATE') {
      return { success: false, error: 'Insufficient stock to reactivate cancelled order' };
    }
    if (error instanceof Error && error.message === 'COUPON_CAPACITY_EXCEEDED') {
      return { success: false, error: 'Coupon usage limit reached; order cannot be reactivated.' };
    }
    if (error instanceof Error && error.message === 'CONCURRENT_ORDER_UPDATE') {
      return { success: false, error: 'Order status changed concurrently. Please refresh and retry.' };
    }
    logger.error('Failed to update status', error);
    return { success: false, error: 'Database error' };
  }
}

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
  return executeOrderStatusUpdate(
    admin,
    orderId,
    newStatus,
    phone,
    lastUpdatedAt,
    rejectionReason,
    trackingNumber,
    courierName,
    refundAmount
  );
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

    const batchIds = Array.from(new Set(orderIds)).slice(0, 100);
    let updatedCount = 0;

    if (newStatus === 'CANCELLED' || newStatus === 'RETURNED' || newStatus === 'REFUNDED') {
      const reason =
        newStatus === 'CANCELLED'
          ? 'Bulk admin cancellation'
          : newStatus === 'RETURNED'
            ? 'Bulk admin return'
            : 'Bulk admin refund';
      for (const id of batchIds) {
        const res = await executeOrderStatusUpdate(
          admin,
          id,
          newStatus,
          '',
          undefined,
          reason,
          undefined,
          undefined,
          undefined,
          { skipRevalidate: true }
        );
        if (res.success) updatedCount++;
      }
      await recordAdminAuditLog({
        adminEmail: admin.email,
        action: 'ORDER_BULK_STATUS_UPDATED',
        entityType: 'Order',
        details: { orderIds: batchIds, toStatus: newStatus, updatedCount },
      });
    } else {
      // Single batched transaction for held-status transitions (avoids N serial transactions & 200+ revalidatePath calls)
      const transitionedRows = await prisma.$transaction(async (tx) => {
        const lockedOrders = await tx.$queryRaw<
          Array<{
            id: string;
            status: string;
            customerName: string;
            phone: string;
            email: string | null;
            isInsideValley: boolean;
            total: Prisma.Decimal;
          }>
        >`
          SELECT "id", "status", "customerName", "phone", "email", "isInsideValley", "total"
          FROM "Order"
          WHERE "id" = ANY(${batchIds}::text[])
          FOR UPDATE
        `;

        const eligibleHeld = lockedOrders.filter((o) => {
          if (o.status === newStatus) return false;
          if (!ACTIVE_STOCK_STATUSES.has(o.status) || !ACTIVE_STOCK_STATUSES.has(newStatus)) {
            return false;
          }
          const allowed = ALLOWED_ORDER_TRANSITIONS[o.status];
          return !allowed || allowed.has(newStatus);
        });

        const needReactivation = lockedOrders.filter(
          (o) =>
            RELEASED_STOCK_STATUSES.has(o.status) &&
            ACTIVE_STOCK_STATUSES.has(newStatus) &&
            (!ALLOWED_ORDER_TRANSITIONS[o.status] || ALLOWED_ORDER_TRANSITIONS[o.status].has(newStatus))
        );

        if (eligibleHeld.length > 0) {
          await tx.order.updateMany({
            where: {
              id: { in: eligibleHeld.map((o) => o.id) },
              status: { in: Array.from(ACTIVE_STOCK_STATUSES) as any },
            },
            data: { status: newStatus as any },
          });
        }

        return { eligibleHeld, needReactivation };
      });

      updatedCount += transitionedRows.eligibleHeld.length;

      for (const reactivateRow of transitionedRows.needReactivation) {
        const res = await executeOrderStatusUpdate(
          admin,
          reactivateRow.id,
          newStatus,
          '',
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          { skipRevalidate: true }
        );
        if (res.success) updatedCount++;
      }

      if (['CONFIRMED', 'SHIPPED', 'DELIVERED', 'RETURN_REQUESTED'].includes(newStatus)) {
        for (const o of transitionedRows.eligibleHeld) {
          sendOrderStatusNotification({
            orderId: o.id,
            customerName: o.customerName,
            email: o.email,
            phone: o.phone,
            status: newStatus,
            isInsideValley: o.isInsideValley,
            total: decimalToNumber(o.total),
          }).catch((e: unknown) => logger.error('Bulk Notification Error', e));
        }
      }

      await recordAdminAuditLog({
        adminEmail: admin.email,
        action: 'ORDER_BULK_STATUS_UPDATED',
        entityType: 'Order',
        details: { orderIds: batchIds, toStatus: newStatus, updatedCount },
      });
    }

    revalidateTag('admin-dashboard');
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
    revalidateTag('admin-dashboard');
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
  const intFields = ['globalDiscountPercent'];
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
  const floatFields = [
    'deliveryChargeInside',
    'deliveryChargeOutside',
    'freeDeliveryThreshold',
    'codFee',
    'nprConversionRate',
    'taxRatePercent',
  ];
  const dateFields = ['globalDiscountStart', 'globalDiscountEnd'];

  for (const field of stringFields) {
    if (field in data) {
      if (field === 'facebookUrl' || field === 'instagramUrl' || field === 'tiktokUrl') {
        updateData[field] = data[field] ? sanitizeExternalHref(String(data[field])) : null;
      } else {
        updateData[field] = data[field] ?? null;
      }
    }
  }
  for (const field of intFields) {
    if (field in data) {
      const parsed = typeof data[field] === 'number' ? data[field] : parseInt(String(data[field]), 10);
      const val = Number.isFinite(parsed) ? parsed : 0;
      updateData[field] = field === 'globalDiscountPercent' ? Math.min(100, Math.max(0, val)) : Math.max(0, val);
    }
  }
  for (const field of booleanFields) {
    if (field in data) updateData[field] = Boolean(data[field]);
  }
  for (const field of floatFields) {
    if (field in data) {
      const parsed = typeof data[field] === 'number' ? data[field] : parseFloat(String(data[field]));
      const val = Number.isFinite(parsed) ? parsed : 0;
      updateData[field] = field === 'taxRatePercent' ? Math.min(100, Math.max(0, val)) : Math.max(0, val);
    }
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
            "variants" = CASE
              WHEN "variants" IS NOT NULL AND jsonb_typeof("variants") = 'array' AND jsonb_array_length("variants") > 0 THEN (
                SELECT jsonb_agg(
                  CASE
                    WHEN jsonb_typeof(el) = 'object' THEN
                      el
                      || CASE WHEN (el ? 'priceInside') AND (el->>'priceInside') ~ '^[0-9]+(\.[0-9]+)?$'
                           THEN jsonb_build_object('priceInside', ROUND(((el->>'priceInside')::numeric * ${factor}), 2))
                           ELSE '{}'::jsonb END
                      || CASE WHEN (el ? 'priceOutside') AND (el->>'priceOutside') ~ '^[0-9]+(\.[0-9]+)?$'
                           THEN jsonb_build_object('priceOutside', ROUND(((el->>'priceOutside')::numeric * ${factor}), 2))
                           ELSE '{}'::jsonb END
                    ELSE el
                  END
                )
                FROM jsonb_array_elements("variants") AS el
              )
              ELSE "variants"
            END,
            "updatedAt" = NOW()
      `;

      await tx.$executeRaw`
        UPDATE "Coupon"
        SET "discountValue" = CASE WHEN "discountType" = 'FIXED' THEN GREATEST(0.01, ROUND(("discountValue" * ${factor})::numeric, 2)) ELSE "discountValue" END,
            "minOrderAmount" = CASE WHEN "minOrderAmount" IS NOT NULL THEN ROUND(("minOrderAmount" * ${factor})::numeric, 2) ELSE NULL END,
            "maxDiscountCap" = CASE WHEN "maxDiscountCap" IS NOT NULL THEN ROUND(("maxDiscountCap" * ${factor})::numeric, 2) ELSE NULL END,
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
  revalidateTag('admin-dashboard');
  revalidatePath('/admin/products');
  revalidatePath('/admin/inventory');
  revalidatePath('/admin/coupons');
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
    const rawSlug = data.slug
      ? String(data.slug).trim().toLowerCase()
      : name.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '');
    const slug = rawSlug || `category-${Date.now()}`;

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
    revalidateTag('products');
    revalidatePath('/admin/categories');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/category/[slug]', 'page');
    revalidatePath('/products/[slug]', 'page');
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

    if (data.name !== undefined && !String(data.name).trim()) {
      return { success: false, error: 'Category name cannot be empty' };
    }
    if (data.slug !== undefined && !String(data.slug).trim()) {
      return { success: false, error: 'Category slug cannot be empty' };
    }

    await prisma.category.update({
      where: { id },
      data: {
        name: data.name !== undefined ? String(data.name).trim() : undefined,
        slug: data.slug !== undefined ? String(data.slug).trim().toLowerCase() : undefined,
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
    revalidateTag('products');
    revalidatePath('/admin/categories');
    revalidatePath('/');
    revalidatePath('/shop');
    revalidatePath('/category/[slug]', 'page');
    revalidatePath('/products/[slug]', 'page');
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
    let priceInside = Number(data.priceInside);
    let priceOutside = Number(data.priceOutside);

    if (
      (originalPrice !== null && (!Number.isFinite(originalPrice) || originalPrice < 0)) ||
      !Number.isFinite(discountPercent) ||
      discountPercent < 0 ||
      discountPercent > 100
    ) {
      return { success: false, error: 'Invalid discount percentage or original price' };
    }

    // Only auto-derive prices from MSRP + discount if explicit prices weren't provided
    if (originalPrice && discountPercent > 0 && (!Number.isFinite(priceInside) || priceInside <= 0)) {
      priceInside = Math.round(originalPrice * (1 - discountPercent / 100));
    }
    if (!Number.isFinite(priceInside) || priceInside < 0) {
      return { success: false, error: 'Price Inside Valley must be a non-negative number' };
    }
    if (!Number.isFinite(priceOutside) || priceOutside <= 0) {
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
    revalidatePath('/category/[slug]', 'page');
    revalidatePath('/products/[slug]', 'page');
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

    if (rest.priceInside !== undefined && (!Number.isFinite(Number(rest.priceInside)) || Number(rest.priceInside) < 0)) {
      return { success: false, error: 'Price Inside Valley must be non-negative' };
    }
    if (rest.priceOutside !== undefined && (!Number.isFinite(Number(rest.priceOutside)) || Number(rest.priceOutside) < 0)) {
      return { success: false, error: 'Price Outside Valley must be non-negative' };
    }
    if (rest.discountPercent !== undefined && (!Number.isFinite(Number(rest.discountPercent)) || Number(rest.discountPercent) < 0 || Number(rest.discountPercent) > 100)) {
      return { success: false, error: 'Discount percentage must be between 0 and 100' };
    }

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
    revalidatePath('/category/[slug]', 'page');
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
      const lockedRows = await tx.$queryRaw<Array<{ id: string; stock: number }>>`
        SELECT "id", "stock" FROM "Product" WHERE "id" = ${productId} FOR UPDATE
      `;
      const product = lockedRows[0];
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
    revalidatePath('/category/[slug]', 'page');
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
      where: {
        id: { in: productIds },
        ...(action === 'ACTIVATE' ? { isArchived: false, isDeleted: false } : {}),
      },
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
    revalidatePath('/category/[slug]', 'page');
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

export async function approveReview(id: string): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.review.update({ where: { id }, data: { approved: true, isHidden: false } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'REVIEW_APPROVED',
      entityType: 'Review',
      entityId: id,
    });
    revalidateReviewPaths();
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to approve review' };
  }
}

export async function rejectReview(id: string): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.review.update({ where: { id }, data: { approved: false, isHidden: true } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'REVIEW_REJECTED',
      entityType: 'Review',
      entityId: id,
    });
    revalidateReviewPaths();
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to reject review' };
  }
}

export async function deleteReview(id: string): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    await prisma.review.delete({ where: { id } });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'REVIEW_DELETED',
      entityType: 'Review',
      entityId: id,
    });
    revalidateReviewPaths();
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to delete review' };
  }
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
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  const cleanComment = String(comment || '').trim();
  const cleanRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
  if (!cleanComment) {
    return { success: false, error: 'Review comment cannot be empty' };
  }
  await prisma.review.update({
    where: { id },
    data: { comment: cleanComment, rating: cleanRating },
  });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'REVIEW_EDITED',
    entityType: 'Review',
    entityId: id,
    details: { rating: cleanRating },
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
    const sanitizedHeroSlides = Array.isArray(data.heroSlides)
      ? data.heroSlides
          .map(sanitizeHeroSlide)
          .filter((slide: HeroSlideConfig | null): slide is HeroSlideConfig => Boolean(slide))
      : [];
    const parsedAutoplay =
      typeof data.heroAutoplayMs === 'number' && Number.isFinite(data.heroAutoplayMs)
        ? data.heroAutoplayMs <= 0
          ? 0
          : Math.max(2500, Math.min(20000, Math.round(data.heroAutoplayMs)))
        : 6500;
    const normalizedSections = Array.isArray(data.sectionsConfig)
      ? normalizeHomepageSections(data.sectionsConfig)
      : undefined;
    const sanitizedBanners = Array.isArray(data.banners)
      ? data.banners
          .filter((b: any) => b && typeof b === 'object')
          .map((b: any) => ({
            image: sanitizeExternalHref(typeof b.image === 'string' ? b.image : null) || '',
            link: sanitizeExternalHref(typeof b.link === 'string' ? b.link : null) || '/shop',
            title: sanitizePlainText(b.title, 120),
          }))
      : [];
    const sanitizedCommunityReviews = Array.isArray(data.communityReviews)
      ? data.communityReviews
          .filter((item: any) => item && typeof item === 'object')
          .map((item: any) => {
            const rawMediaUrl = typeof item.mediaUrl === 'string' ? item.mediaUrl.trim() : '';
            const safeMediaUrl = rawMediaUrl
              ? sanitizeExternalHref(rawMediaUrl) || ''
              : '';
            return {
              mediaUrl: safeMediaUrl,
              mediaType: item.mediaType === 'image' ? 'image' : 'video',
              productId: typeof item.productId === 'string' ? item.productId.trim() : '',
              ...(typeof item.caption === 'string' && item.caption.trim()
                ? { caption: item.caption.trim().slice(0, 60) }
                : {}),
            };
          })
      : [];
    const sanitizedHeritageBody =
      data.heritageBody !== undefined && data.heritageBody !== null
        ? sanitizeAdminHtml(String(data.heritageBody))
        : undefined;
    const cleanCommunityTitle =
      data.communityTitle !== undefined
        ? sanitizePlainText(data.communityTitle, 120) || 'Real People. Real Routines. Real Results.'
        : undefined;
    const cleanCommunitySubtitle =
      data.communitySubtitle !== undefined
        ? sanitizePlainText(data.communitySubtitle, 240) ||
          'Discover how our community enjoys their favourite Luxe Moon products.'
        : undefined;
    await prisma.homepageContent.upsert({
      where: { id: 1 },
      update: {
        heroSlides: sanitizedHeroSlides as any,
        heroAutoplayMs: parsedAutoplay,
        ...(normalizedSections !== undefined ? { sectionsConfig: normalizedSections as any } : {}),
        banners: sanitizedBanners as any,
        promotionalImages: data.promotionalImages || [],
        noticeBarText: data.noticeBarText || null,
        noticeBarEnabled: Boolean(data.noticeBarEnabled),
        noticeBarStill: Boolean(data.noticeBarStill),
        heritageSubtitle: data.heritageSubtitle !== undefined ? data.heritageSubtitle : undefined,
        heritageTitle: data.heritageTitle !== undefined ? data.heritageTitle : undefined,
        ...(sanitizedHeritageBody !== undefined ? { heritageBody: sanitizedHeritageBody } : {}),
        ...(cleanCommunityTitle !== undefined ? { communityTitle: cleanCommunityTitle } : {}),
        ...(cleanCommunitySubtitle !== undefined ? { communitySubtitle: cleanCommunitySubtitle } : {}),
        communityReviews: sanitizedCommunityReviews,
      },
      create: {
        id: 1,
        heroSlides: sanitizedHeroSlides as any,
        heroAutoplayMs: parsedAutoplay,
        sectionsConfig: (normalizedSections || normalizeHomepageSections([])) as any,
        banners: sanitizedBanners as any,
        promotionalImages: data.promotionalImages || [],
        noticeBarText: data.noticeBarText || null,
        noticeBarEnabled: Boolean(data.noticeBarEnabled),
        noticeBarStill: Boolean(data.noticeBarStill),
        heritageSubtitle: data.heritageSubtitle || 'OUR HERITAGE',
        heritageTitle: data.heritageTitle || 'Honoring the Art of Korean Cosmetics.',
        heritageBody: sanitizedHeritageBody || '',
        communityTitle: cleanCommunityTitle || 'Real People. Real Routines. Real Results.',
        communitySubtitle:
          cleanCommunitySubtitle || 'Discover how our community enjoys their favourite Luxe Moon products.',
        communityReviews: sanitizedCommunityReviews,
      },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'HOMEPAGE_CONTENT_UPDATED',
      entityType: 'HomepageContent',
      entityId: '1',
    });
    invalidateSiteConfig();
    revalidateTag('shoppable-videos');
    revalidateTag('homepage-content');
    revalidatePath('/', 'layout');
    revalidatePath('/');
    revalidatePath('/admin/homepage');
    revalidatePath('/admin/videos');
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
    const rawItems = Array.isArray(data.items) ? data.items : [];
    if (rawItems.length === 0) {
      return { success: false, error: 'At least one item is required' };
    }

    const normalizedPhone = normalizeNepalPhone(String(data.phone || ''));
    if (!isValidNepalMobile(normalizedPhone)) {
      return {
        success: false,
        error: 'Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX)',
      };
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
    const paymentMethod = ['COD', 'QR_FONEPAY', 'QR_ESEWA', 'BANK_TRANSFER'].includes(
      String(data.paymentMethod)
    )
      ? String(data.paymentMethod)
      : 'COD';

    let finalTotal = 0;
    const order = await prisma.$transaction(async (tx) => {
      const config = await getSiteConfigForAdmin();
      const products = await tx.product.findMany({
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
        const baseUnit = data.isInsideValley ? normalized.priceInside : normalized.priceOutside;
        const unitPrice = calculateDiscountedPrice(baseUnit, product, config);
        subtotal = roundTwoDecimals(subtotal + unitPrice * item.quantity);

        orderItemsData.push({
          productId: item.productId,
          quantity: item.quantity,
          price: unitPrice,
        });
      }

      let deliveryCharge = 0;
      if (subtotal < (config.freeDeliveryThreshold || 5000)) {
        deliveryCharge = data.isInsideValley
          ? config.deliveryChargeInside || 0
          : config.deliveryChargeOutside || 150;
      }
      const codFee = paymentMethod === 'COD' ? config.codFee || 0 : 0;
      const deliveryFeeTotal = deliveryCharge + codFee;

      const taxRate = config.taxRatePercent || 0;
      let taxAmount = 0;
      let extraTaxToAdd = 0;
      if (taxRate > 0) {
        if (config.taxIncludedInPrice) {
          taxAmount = roundTwoDecimals(subtotal - subtotal / (1 + taxRate / 100));
        } else {
          taxAmount = roundTwoDecimals(subtotal * (taxRate / 100));
          extraTaxToAdd = taxAmount;
        }
      }
      finalTotal = roundTwoDecimals(subtotal + deliveryFeeTotal + extraTaxToAdd);

      const bundleMap = new Map<string, number>();
      for (const item of itemsList) {
        const product = productMap.get(item.productId);
        if (product?.isBundle && product.bundleItemIds.length > 0) {
          for (const bId of product.bundleItemIds) {
            bundleMap.set(bId, (bundleMap.get(bId) || 0) + item.quantity);
          }
        }
      }

      const allStockIds = Array.from(
        new Set([...sortedProductIds, ...Array.from(bundleMap.keys())])
      ).sort();

      const movements: Array<{
        productId: string;
        delta: number;
        previousStock: number;
        newStock: number;
        note: string;
      }> = [];

      for (const stockId of allStockIds) {
        const mainQty = consolidatedMap.get(stockId)?.quantity || 0;
        const bundleQty = bundleMap.get(stockId) || 0;
        const totalQty = mainQty + bundleQty;
        if (totalQty <= 0) continue;

        const lockedRows = await tx.$queryRaw<Array<{ stock: number; name: string }>>`
          SELECT "stock", "name" FROM "Product" WHERE "id" = ${stockId} FOR UPDATE
        `;
        const locked = lockedRows[0];
        if (!locked || locked.stock < totalQty) {
          throw new Error(`Insufficient stock for product ${locked?.name || stockId}`);
        }

        const newStock = locked.stock - totalQty;
        await tx.product.update({
          where: { id: stockId },
          data: {
            stock: newStock,
            ...(mainQty > 0 ? { totalOrdersCount: { increment: mainQty } } : {}),
          },
        });

        if (mainQty > 0) {
          movements.push({
            productId: stockId,
            delta: -mainQty,
            previousStock: locked.stock,
            newStock: locked.stock - mainQty,
            note: 'Manual admin order',
          });
        }
        if (bundleQty > 0) {
          movements.push({
            productId: stockId,
            delta: -bundleQty,
            previousStock: locked.stock - mainQty,
            newStock,
            note: 'Manual admin bundle component deduction',
          });
        }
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
          taxAmount,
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
    revalidateTag('admin-dashboard');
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
    const msg = error instanceof Error ? error.message : '';
    const safeMsg =
      msg.includes('Insufficient stock') || msg.includes('Product not found') || msg.includes('required')
        ? msg
        : 'Failed to create order';
    return { success: false, error: safeMsg };
  }
}

// --- COUPON ACTIONS ---

const CouponInputSchema = z.object({
  code: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300).optional().nullable(),
  discountType: z.enum(['PERCENTAGE', 'FIXED']),
  discountValue: z.coerce.number().min(0.01),
  appliesToAll: z.boolean().default(true),
  productIds: z.array(z.string()).default([]),
  categoryIds: z.array(z.string()).default([]),
  minOrderAmount: z.coerce.number().nonnegative().optional().nullable(),
  maxDiscountCap: z.coerce.number().nonnegative().optional().nullable(),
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
    if (parsed.discountType === 'PERCENTAGE' && parsed.discountValue > 100) {
      return { success: false, error: 'Percentage discount cannot exceed 100%' };
    }
    const startsAt = parsed.startsAt ? new Date(parsed.startsAt) : null;
    const expiresAt = parsed.expiresAt ? new Date(parsed.expiresAt) : null;
    if (startsAt && expiresAt && expiresAt < startsAt) {
      return { success: false, error: 'Expiry date must be after start date' };
    }
    const created = await prisma.coupon.create({
      data: {
        ...parsed,
        startsAt,
        expiresAt,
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
    if (
      parsed.discountType === 'PERCENTAGE' &&
      parsed.discountValue !== undefined &&
      parsed.discountValue > 100
    ) {
      return { success: false, error: 'Percentage discount cannot exceed 100%' };
    }
    const nextStartsAt =
      parsed.startsAt !== undefined ? (parsed.startsAt ? new Date(parsed.startsAt) : null) : undefined;
    const nextExpiresAt =
      parsed.expiresAt !== undefined
        ? parsed.expiresAt
          ? new Date(parsed.expiresAt)
          : null
        : undefined;
    if (nextStartsAt && nextExpiresAt && nextExpiresAt < nextStartsAt) {
      return { success: false, error: 'Expiry date must be after start date' };
    }

    await prisma.coupon.update({
      where: { id },
      data: {
        ...parsed,
        ...(nextStartsAt !== undefined ? { startsAt: nextStartsAt } : {}),
        ...(nextExpiresAt !== undefined ? { expiresAt: nextExpiresAt } : {}),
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
    const normalizedMap = new Map<
      string,
      {
        slug: string;
        name: string;
        sku?: string;
        priceInside: number;
        priceOutside: number;
        originalPrice?: number | null;
        stock: number;
        expiryDate: Date | null;
        expiryProvided: boolean;
        isActive?: boolean;
        description?: string;
      }
    >();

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

      normalizedMap.set(slug, {
        slug,
        name: row.name.trim(),
        sku: row.sku,
        priceInside: row.priceInside,
        priceOutside: row.priceOutside,
        originalPrice: row.originalPrice,
        stock: row.stock,
        expiryDate: parsedExpiry,
        expiryProvided: row.expiryDate !== undefined,
        isActive: row.isActive,
        description: row.description,
      });
    }

    const slugs = Array.from(normalizedMap.keys());
    const existingList = slugs.length
      ? await prisma.product.findMany({
          where: { slug: { in: slugs } },
          select: { id: true, slug: true, stock: true },
        })
      : [];
    const existingBySlug = new Map(existingList.map((p) => [p.slug, p]));

    const toUpdate: Array<{
      row: NonNullable<ReturnType<typeof normalizedMap.get>>;
      existing: { id: string; slug: string; stock: number };
    }> = [];
    const toCreate: Array<NonNullable<ReturnType<typeof normalizedMap.get>>> = [];

    for (const item of Array.from(normalizedMap.values())) {
      const existing = existingBySlug.get(item.slug);
      if (existing) toUpdate.push({ row: item, existing });
      else toCreate.push(item);
    }

    let created = 0;
    let updated = 0;
    const invLogs: Array<{
      productId: string;
      delta: number;
      previousStock: number;
      newStock: number;
      reason: string;
      note: string;
      actorEmail: string;
    }> = [];

    // 1. Batch-create new products cleanly without per-row interactive queries
    const CREATE_BATCH = 100;
    for (let i = 0; i < toCreate.length; i += CREATE_BATCH) {
      const slice = toCreate.slice(i, i + CREATE_BATCH);
      await prisma.product.createMany({
        data: slice.map((row) => ({
          slug: row.slug,
          name: row.name,
          sku: row.sku?.trim() || null,
          priceInside: row.priceInside,
          priceOutside: row.priceOutside,
          originalPrice: row.originalPrice ?? null,
          stock: row.stock,
          expiryDate: row.expiryDate,
          isActive: row.isActive ?? true,
          description: row.description?.trim() || `${row.name} — Luxe Moon Nepal`,
          images: ['/products/shampoo.jpg'],
          features: [],
          benefits: [],
        })),
        skipDuplicates: true,
      });

      const createdRows = await prisma.product.findMany({
        where: { slug: { in: slice.map((r) => r.slug) } },
        select: { id: true, stock: true },
      });
      created += createdRows.length;
      for (const prod of createdRows) {
        if (prod.stock > 0) {
          invLogs.push({
            productId: prod.id,
            delta: prod.stock,
            previousStock: 0,
            newStock: prod.stock,
            reason: 'CSV_IMPORT',
            note: 'Initial stock from CSV import',
            actorEmail: admin.email,
          });
        }
      }
    }

    // 2. Update existing products in bounded 25-row transactions to stay well below timeout ceilings
    const UPDATE_CHUNK = 25;
    for (let i = 0; i < toUpdate.length; i += UPDATE_CHUNK) {
      const chunk = toUpdate.slice(i, i + UPDATE_CHUNK);
      await prisma.$transaction(
        chunk.map(({ row, existing }) =>
          prisma.product.update({
            where: { id: existing.id },
            data: {
              name: row.name,
              ...(row.sku !== undefined ? { sku: row.sku.trim() || null } : {}),
              priceInside: row.priceInside,
              priceOutside: row.priceOutside,
              ...(row.originalPrice !== undefined ? { originalPrice: row.originalPrice } : {}),
              stock: row.stock,
              ...(row.expiryProvided ? { expiryDate: row.expiryDate } : {}),
              ...(row.isActive !== undefined ? { isActive: row.isActive } : {}),
              isDeleted: false,
              deletedAt: null,
              ...(row.description ? { description: row.description.trim() } : {}),
            },
          })
        )
      );
      for (const { row, existing } of chunk) {
        updated++;
        if (row.stock !== existing.stock) {
          invLogs.push({
            productId: existing.id,
            delta: row.stock - existing.stock,
            previousStock: existing.stock,
            newStock: row.stock,
            reason: 'CSV_IMPORT',
            note: 'Stock updated via CSV import',
            actorEmail: admin.email,
          });
        }
      }
    }

    if (invLogs.length > 0) {
      await prisma.inventoryLog.createMany({ data: invLogs });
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
    revalidatePath('/category/[slug]', 'page');
    revalidatePath('/products/[slug]', 'page');
    return { success: true, created, updated };
  } catch (error) {
    logger.error('CSV import failed', error);
    return { success: false, error: 'Failed to import CSV products. Check file formatting and uniqueness.' };
  }
}

// ─── Shoppable Video Showcase Admin Operations ────────────────────────────────

const ShoppableVideoSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(120),
  description: z.string().trim().max(500).optional().nullable(),
  videoUrl: z.string().trim().min(1, 'Video URL is required').max(1000),
  posterUrl: z.string().trim().max(1000).optional().nullable(),
  creatorName: z.string().trim().max(60).optional().nullable(),
  caption: z.string().trim().max(120).optional().nullable(),
  productId: z.string().trim().min(1, 'Linked Luxe Moon product is required'),
  sortOrder: z.coerce.number().int().min(0).max(10000).default(0),
  isPublished: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  durationSeconds: z.coerce.number().min(0).max(600).optional().nullable(),
  width: z.coerce.number().int().min(0).max(8000).optional().nullable(),
  height: z.coerce.number().int().min(0).max(8000).optional().nullable(),
});

function invalidateShoppableVideoCaches() {
  invalidateSiteConfig();
  revalidateTag('shoppable-videos');
  revalidateTag('homepage-content');
  revalidatePath('/', 'layout');
  revalidatePath('/');
  revalidatePath('/admin/videos');
}

export async function updateCommunityShowcaseHeading(input: {
  communityTitle: string;
  communitySubtitle: string;
}): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const communityTitle =
      sanitizePlainText(input.communityTitle, 120) || 'Real People. Real Routines. Real Results.';
    const communitySubtitle =
      sanitizePlainText(input.communitySubtitle, 240) ||
      'Discover how our community enjoys their favourite Luxe Moon products.';

    await prisma.homepageContent.upsert({
      where: { id: 1 },
      update: { communityTitle, communitySubtitle },
      create: {
        id: 1,
        heroSlides: [],
        banners: [],
        promotionalImages: [],
        communityTitle,
        communitySubtitle,
        communityReviews: [],
      },
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'COMMUNITY_HEADING_UPDATED',
      entityType: 'HomepageContent',
      entityId: '1',
      details: { communityTitle },
    });

    invalidateShoppableVideoCaches();
    return { success: true };
  } catch (error) {
    logger.error('Failed to update community showcase heading', error);
    return { success: false, error: 'Failed to save section heading.' };
  }
}

export async function listAdminShoppableVideos(params?: {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: 'ALL' | 'PUBLISHED' | 'DRAFT' | 'FEATURED';
}) {
  await verifyAdmin();
  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.min(50, Math.max(1, params?.pageSize || 15));
  const search = (params?.search || '').trim();
  const status = params?.status || 'ALL';

  const where: Prisma.ShoppableVideoWhereInput = {
    ...(status === 'PUBLISHED' ? { isPublished: true } : {}),
    ...(status === 'DRAFT' ? { isPublished: false } : {}),
    ...(status === 'FEATURED' ? { isFeatured: true } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { creatorName: { contains: search, mode: 'insensitive' } },
            { caption: { contains: search, mode: 'insensitive' } },
            { product: { name: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [totalCount, rows, publishedCount, draftCount, featuredCount] = await Promise.all([
    prisma.shoppableVideo.count({ where }),
    prisma.shoppableVideo.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            images: true,
            priceInside: true,
            priceOutside: true,
            stock: true,
            isActive: true,
            isArchived: true,
            isDraft: true,
            isDeleted: true,
            variants: true,
          },
        },
      },
    }),
    prisma.shoppableVideo.count({ where: { isPublished: true } }),
    prisma.shoppableVideo.count({ where: { isPublished: false } }),
    prisma.shoppableVideo.count({ where: { isFeatured: true } }),
  ]);

  return {
    videos: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      product: {
        ...row.product,
        priceInside: decimalToNumber(row.product.priceInside),
        priceOutside: decimalToNumber(row.product.priceOutside),
      },
    })),
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    stats: {
      total: publishedCount + draftCount,
      published: publishedCount,
      drafts: draftCount,
      featured: featuredCount,
    },
  };
}

export async function createShoppableVideo(
  rawInput: unknown
): Promise<{ success: boolean; id?: string; error?: string }> {
  const admin = await verifyAdmin();
  let parsedData: z.infer<typeof ShoppableVideoSchema>;
  try {
    parsedData = ShoppableVideoSchema.parse(rawInput);
  } catch (err) {
    const msg =
      err instanceof z.ZodError ? err.errors[0]?.message || 'Invalid video payload' : 'Invalid video input';
    return { success: false, error: msg };
  }

  const safeVideoUrl = sanitizeExternalHref(parsedData.videoUrl);
  if (!safeVideoUrl) {
    return { success: false, error: 'Video URL must use a valid http(s) or relative path.' };
  }
  const safePosterUrl = parsedData.posterUrl ? sanitizeExternalHref(parsedData.posterUrl) : null;
  if (parsedData.posterUrl && !safePosterUrl) {
    return { success: false, error: 'Poster URL must use a valid http(s) or relative path.' };
  }

  try {
    const product = await prisma.product.findFirst({
      where: { id: parsedData.productId, isDeleted: false },
      select: { id: true, name: true },
    });
    if (!product) {
      return { success: false, error: 'Selected product does not exist or has been deleted.' };
    }

    const created = await prisma.shoppableVideo.create({
      data: {
        title: sanitizePlainText(parsedData.title, 120) || 'Luxe Moon Video Reel',
        description: sanitizePlainText(parsedData.description, 500),
        videoUrl: safeVideoUrl,
        videoPublicId: extractCloudinaryPublicId(safeVideoUrl),
        posterUrl: safePosterUrl,
        posterPublicId: extractCloudinaryPublicId(safePosterUrl),
        creatorName: sanitizePlainText(parsedData.creatorName, 60),
        caption: sanitizePlainText(parsedData.caption, 120),
        productId: product.id,
        sortOrder: parsedData.sortOrder,
        isPublished: parsedData.isPublished,
        isFeatured: parsedData.isFeatured,
        durationSeconds: parsedData.durationSeconds ?? null,
        width: parsedData.width ?? null,
        height: parsedData.height ?? null,
      },
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'SHOPPABLE_VIDEO_CREATED',
      entityType: 'ShoppableVideo',
      entityId: created.id,
      details: { title: created.title, productId: product.id, isPublished: created.isPublished },
    });

    invalidateShoppableVideoCaches();
    return { success: true, id: created.id };
  } catch (error) {
    logger.error('Failed to create shoppable video', error);
    // Clean up orphaned Cloudinary uploads if DB persistence failed
    await deleteCloudinaryAssetIfUnused({ url: safeVideoUrl, resourceType: 'video' }).catch(() => {});
    if (safePosterUrl) {
      await deleteCloudinaryAssetIfUnused({ url: safePosterUrl, resourceType: 'image' }).catch(() => {});
    }
    return { success: false, error: 'Failed to save video showcase item.' };
  }
}

export async function updateShoppableVideo(
  id: string,
  rawInput: unknown
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  if (!id || typeof id !== 'string') {
    return { success: false, error: 'Video ID is required.' };
  }

  let parsedData: z.infer<typeof ShoppableVideoSchema>;
  try {
    parsedData = ShoppableVideoSchema.parse(rawInput);
  } catch (err) {
    const msg =
      err instanceof z.ZodError ? err.errors[0]?.message || 'Invalid video payload' : 'Invalid video input';
    return { success: false, error: msg };
  }

  const safeVideoUrl = sanitizeExternalHref(parsedData.videoUrl);
  if (!safeVideoUrl) {
    return { success: false, error: 'Video URL must use a valid http(s) or relative path.' };
  }
  const safePosterUrl = parsedData.posterUrl ? sanitizeExternalHref(parsedData.posterUrl) : null;
  if (parsedData.posterUrl && !safePosterUrl) {
    return { success: false, error: 'Poster URL must use a valid http(s) or relative path.' };
  }

  try {
    const [existing, product] = await Promise.all([
      prisma.shoppableVideo.findUnique({ where: { id } }),
      prisma.product.findFirst({
        where: { id: parsedData.productId, isDeleted: false },
        select: { id: true },
      }),
    ]);

    if (!existing) {
      return { success: false, error: 'Shoppable video not found.' };
    }
    if (!product) {
      return { success: false, error: 'Selected product does not exist or has been deleted.' };
    }

    const updated = await prisma.shoppableVideo.update({
      where: { id },
      data: {
        title: sanitizePlainText(parsedData.title, 120) || existing.title,
        description: sanitizePlainText(parsedData.description, 500),
        videoUrl: safeVideoUrl,
        videoPublicId: extractCloudinaryPublicId(safeVideoUrl),
        posterUrl: safePosterUrl,
        posterPublicId: extractCloudinaryPublicId(safePosterUrl),
        creatorName: sanitizePlainText(parsedData.creatorName, 60),
        caption: sanitizePlainText(parsedData.caption, 120),
        productId: product.id,
        sortOrder: parsedData.sortOrder,
        isPublished: parsedData.isPublished,
        isFeatured: parsedData.isFeatured,
        durationSeconds:
          parsedData.durationSeconds !== undefined ? parsedData.durationSeconds : existing.durationSeconds,
        width: parsedData.width !== undefined ? parsedData.width : existing.width,
        height: parsedData.height !== undefined ? parsedData.height : existing.height,
      },
    });

    // Clean up replaced Cloudinary assets only if unreferenced elsewhere
    if (existing.videoUrl !== safeVideoUrl) {
      await deleteCloudinaryAssetIfUnused({
        publicId: existing.videoPublicId,
        url: existing.videoUrl,
        resourceType: 'video',
        excludeShoppableVideoId: id,
      }).catch(() => {});
    }
    if (existing.posterUrl && existing.posterUrl !== safePosterUrl) {
      await deleteCloudinaryAssetIfUnused({
        publicId: existing.posterPublicId,
        url: existing.posterUrl,
        resourceType: 'image',
        excludeShoppableVideoId: id,
      }).catch(() => {});
    }

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'SHOPPABLE_VIDEO_UPDATED',
      entityType: 'ShoppableVideo',
      entityId: updated.id,
      details: { title: updated.title, isPublished: updated.isPublished, isFeatured: updated.isFeatured },
    });

    invalidateShoppableVideoCaches();
    return { success: true };
  } catch (error) {
    logger.error('Failed to update shoppable video', error);
    return { success: false, error: 'Failed to update video showcase item.' };
  }
}

export async function toggleShoppableVideoStatus(
  id: string,
  field: 'isPublished' | 'isFeatured',
  value: boolean
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const existing = await prisma.shoppableVideo.findUnique({ where: { id }, select: { id: true, title: true } });
    if (!existing) return { success: false, error: 'Video not found.' };

    await prisma.shoppableVideo.update({
      where: { id },
      data: field === 'isPublished' ? { isPublished: Boolean(value) } : { isFeatured: Boolean(value) },
    });

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: field === 'isPublished' ? 'SHOPPABLE_VIDEO_PUBLISH_TOGGLED' : 'SHOPPABLE_VIDEO_FEATURE_TOGGLED',
      entityType: 'ShoppableVideo',
      entityId: id,
      details: { title: existing.title, [field]: Boolean(value) },
    });

    invalidateShoppableVideoCaches();
    return { success: true };
  } catch (error) {
    logger.error('Failed to toggle shoppable video status', error);
    return { success: false, error: 'Failed to update video status.' };
  }
}

export async function reorderShoppableVideo(
  id: string,
  sortOrder: number
): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const safeOrder = Math.max(0, Math.min(10000, Math.round(Number(sortOrder) || 0)));
    await prisma.shoppableVideo.update({
      where: { id },
      data: { sortOrder: safeOrder },
    });
    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'SHOPPABLE_VIDEO_REORDERED',
      entityType: 'ShoppableVideo',
      entityId: id,
      details: { sortOrder: safeOrder },
    });
    invalidateShoppableVideoCaches();
    return { success: true };
  } catch (error) {
    logger.error('Failed to reorder shoppable video', error);
    return { success: false, error: 'Failed to update sort order.' };
  }
}

export async function deleteShoppableVideo(id: string): Promise<{ success: boolean; error?: string }> {
  const admin = await verifyAdmin();
  try {
    const existing = await prisma.shoppableVideo.findUnique({ where: { id } });
    if (!existing) {
      return { success: false, error: 'Shoppable video not found.' };
    }

    await prisma.shoppableVideo.delete({ where: { id } });

    await deleteCloudinaryAssetIfUnused({
      publicId: existing.videoPublicId,
      url: existing.videoUrl,
      resourceType: 'video',
      excludeShoppableVideoId: id,
    }).catch(() => {});

    if (existing.posterUrl) {
      await deleteCloudinaryAssetIfUnused({
        publicId: existing.posterPublicId,
        url: existing.posterUrl,
        resourceType: 'image',
        excludeShoppableVideoId: id,
      }).catch(() => {});
    }

    await recordAdminAuditLog({
      adminEmail: admin.email,
      action: 'SHOPPABLE_VIDEO_DELETED',
      entityType: 'ShoppableVideo',
      entityId: id,
      details: { title: existing.title },
    });

    invalidateShoppableVideoCaches();
    return { success: true };
  } catch (error) {
    logger.error('Failed to delete shoppable video', error);
    return { success: false, error: 'Failed to delete video.' };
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
