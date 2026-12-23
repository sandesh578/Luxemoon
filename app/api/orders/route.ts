import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { sendOrderNotificationEmail } from '@/lib/notifications';
import { logger } from '@/lib/logger';
import { calculateDiscountedPrice } from '@/lib/settings';
import { getSiteConfig } from '@/lib/settings-server';
import { isValidRegionArea } from '@/lib/region-data';
import { decimalToNumber, decimalToNumberOrNull } from '@/lib/decimal';
import { getUserSession } from '@/lib/auth';
import { isValidNepalMobile, normalizeNepalPhone } from '@/lib/nepal-validation';
import { getClientIp } from '@/lib/rate-limit';
import { isSafeHttpUrl } from '@/lib/review-validation';

export const runtime = 'nodejs';

interface VariantOption {
  name: string;
  sku?: string;
  priceInside?: number;
  priceOutside?: number;
  stock?: number;
}

const OrderSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(1, 'Please enter your full name so we know who to deliver to.')
    .max(100),
  phone: z.string().trim().min(7, 'Please enter a valid Nepal mobile number (e.g. 98XXXXXXXX).'),
  province: z.string().trim().optional().default('N/A'),
  district: z.string().trim().optional().default('N/A'),
  address: z.string().trim().min(1, 'Kindly provide your delivery address.').max(500),
  landmark: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(500).optional(),
  website: z.string().max(100).optional(),
  email: z.string().email().max(200).optional().or(z.literal('')),
  isInsideValley: z.boolean(),
  orderSource: z.enum(['WEB', 'WHATSAPP']).optional().default('WEB'),
  paymentMethod: z.enum(['COD', 'QR_FONEPAY', 'QR_ESEWA', 'BANK_TRANSFER']).optional().default('COD'),
  paymentReference: z.string().trim().max(120).optional(),
  paymentProofUrl: z
    .string()
    .trim()
    .max(500)
    .refine((val) => val === '' || isSafeHttpUrl(val), 'Invalid payment proof URL')
    .optional()
    .or(z.literal('')),
  idempotencyKey: z.string().trim().max(120).optional(),
  couponCode: z.string().trim().max(50).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(100),
        variantLabel: z.string().trim().max(80).optional().nullable(),
      })
    )
    .min(1),
});

class OrderBusinessError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const ip = getClientIp(req);

    // 1. Rate Limiting (5 orders per IP in 60 seconds)
    const recentOrders = await prisma.order.count({
      where: {
        ipAddress: ip,
        createdAt: { gt: new Date(Date.now() - 60 * 1000) },
      },
    });

    if (recentOrders >= 5) {
      return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
    }

    const data = OrderSchema.parse(body);

    // Honeypot check for bots
    if (data.website) {
      return NextResponse.json({ id: 'bot-' + Date.now() });
    }

    const normalizedPhone = normalizeNepalPhone(data.phone);
    if (!isValidNepalMobile(normalizedPhone)) {
      return NextResponse.json(
        {
          error: 'Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX).',
          details: [
            {
              path: ['phone'],
              message: 'Please enter a valid 10-digit Nepal mobile number (98XXXXXXXX).',
            },
          ],
        },
        { status: 400 }
      );
    }

    if (
      data.province &&
      data.province !== 'N/A' &&
      data.district &&
      data.district !== 'N/A' &&
      !isValidRegionArea(data.province, data.district)
    ) {
      return NextResponse.json(
        { error: 'Selected district does not match the selected province.' },
        { status: 400 }
      );
    }

    const userSession = await getUserSession().catch(() => null);
    const idempotencyKey =
      data.idempotencyKey && data.idempotencyKey.length > 0
        ? data.idempotencyKey
        : `${normalizedPhone}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const blocked = await prisma.blockedCustomer.findFirst({
      where: { phone: { in: [normalizedPhone, data.phone.trim()] } },
    });

    if (blocked) {
      return NextResponse.json({ error: 'Order cannot be processed.' }, { status: 403 });
    }

    // 2. Idempotency check with ownership check to avoid cross-customer PII leakage
    if (data.idempotencyKey) {
      const existingOrder = await prisma.order.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
        include: {
          items: {
            include: {
              product: { select: { name: true } },
            },
          },
        },
      });
      if (existingOrder) {
        const ownsReplay =
          (userSession && existingOrder.userId === userSession.userId) ||
          existingOrder.phone === normalizedPhone ||
          (ip !== 'unknown' && existingOrder.ipAddress === ip);
        if (!ownsReplay) {
          return NextResponse.json(
            { error: 'Duplicate idempotency key for a different order.' },
            { status: 409 }
          );
        }
        return NextResponse.json({
          ...existingOrder,
          subtotal: decimalToNumber(existingOrder.subtotal),
          deliveryFee: decimalToNumber(existingOrder.deliveryFee),
          taxAmount: decimalToNumber(existingOrder.taxAmount),
          total: decimalToNumber(existingOrder.total),
          refundAmount: decimalToNumberOrNull(existingOrder.refundAmount),
          couponDiscount: decimalToNumberOrNull(existingOrder.couponDiscount),
          items: existingOrder.items.map((item) => ({
            ...item,
            price: decimalToNumber(item.price),
          })),
        });
      }
    }

    // Consolidate duplicate lines by (productId, variantLabel)
    const consolidatedMap = new Map<
      string,
      { productId: string; quantity: number; variantLabel: string | null }
    >();
    for (const item of data.items) {
      const label = item.variantLabel ? item.variantLabel.trim() : null;
      const key = `${item.productId}::${label || ''}`;
      const existing = consolidatedMap.get(key);
      if (existing) {
        existing.quantity += item.quantity;
        if (existing.quantity > 100) {
          throw new OrderBusinessError('Maximum quantity per product line is 100.');
        }
      } else {
        consolidatedMap.set(key, {
          productId: item.productId,
          quantity: item.quantity,
          variantLabel: label,
        });
      }
    }
    const consolidatedItems = Array.from(consolidatedMap.values());

    // Aggregate quantities per productId sorted deterministically to prevent deadlocks
    const productQtyTotals = new Map<string, number>();
    for (const item of consolidatedItems) {
      productQtyTotals.set(
        item.productId,
        (productQtyTotals.get(item.productId) || 0) + item.quantity
      );
    }
    const sortedProductIds = Array.from(productQtyTotals.keys()).sort();

    const config = await getSiteConfig();

    const order = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const products = await tx.product.findMany({
        where: {
          id: { in: sortedProductIds },
          isActive: true,
          isArchived: false,
          isDraft: false,
          isDeleted: false,
        },
        select: {
          id: true,
          name: true,
          categoryId: true,
          priceInside: true,
          priceOutside: true,
          discountPercent: true,
          discountFixed: true,
          discountStart: true,
          discountEnd: true,
          isBundle: true,
          bundleItemIds: true,
          variants: true,
        },
      });

      const productMap = new Map(products.map((p) => [p.id, p]));

      let subtotal = 0;
      const orderItemsData: Array<{
        productId: string;
        quantity: number;
        price: number;
        variantLabel: string | null;
      }> = [];
      const lineEligibilityMeta: Array<{
        productId: string;
        categoryId: string | null;
        lineTotal: number;
      }> = [];

      for (const item of consolidatedItems) {
        const product = productMap.get(item.productId);
        if (!product) {
          throw new OrderBusinessError(`Product unavailable or not found: ${item.productId}`, 400);
        }

        let priceInsideValue = decimalToNumber(product.priceInside);
        let priceOutsideValue = decimalToNumber(product.priceOutside);

        if (item.variantLabel && Array.isArray(product.variants)) {
          const variants = product.variants as unknown as VariantOption[];
          if (variants.length > 0) {
            const matchedVariant = variants.find((v) => v?.name === item.variantLabel);
            if (!matchedVariant) {
              throw new OrderBusinessError(`Selected option "${item.variantLabel}" is no longer available for ${product.name}.`);
            }
            if (typeof matchedVariant.stock === 'number' && matchedVariant.stock < item.quantity) {
              throw new OrderBusinessError(`Insufficient stock for ${product.name} (${item.variantLabel}).`);
            }
            if (typeof matchedVariant.priceInside === 'number' && matchedVariant.priceInside > 0) {
              priceInsideValue = matchedVariant.priceInside;
            }
            if (
              typeof matchedVariant.priceOutside === 'number' &&
              matchedVariant.priceOutside > 0
            ) {
              priceOutsideValue = matchedVariant.priceOutside;
            }
          }
        }

        const basePrice = data.isInsideValley ? priceInsideValue : priceOutsideValue;
        const unitPrice = calculateDiscountedPrice(basePrice, product, config);
        const lineTotal = Math.round(unitPrice * item.quantity * 100) / 100;
        subtotal = Math.round((subtotal + lineTotal) * 100) / 100;

        orderItemsData.push({
          productId: item.productId,
          quantity: item.quantity,
          price: unitPrice,
          variantLabel: item.variantLabel,
        });
        lineEligibilityMeta.push({
          productId: item.productId,
          categoryId: product.categoryId,
          lineTotal,
        });
      }

      // Coupon processing with category + product scoping and atomic usage increment
      let appliedCouponId: string | null = null;
      let appliedCouponCode: string | null = null;
      let couponDiscountAmount = 0;

      if (data.couponCode) {
        const coupon = await tx.coupon.findUnique({
          where: { code: data.couponCode.trim().toUpperCase() },
        });

        if (!coupon) throw new OrderBusinessError('Invalid coupon code');
        if (!coupon.isActive || coupon.deletedAt) {
          throw new OrderBusinessError('Coupon is no longer active');
        }

        const now = new Date();
        if (coupon.startsAt && now < coupon.startsAt) {
          throw new OrderBusinessError('Coupon is not yet active');
        }
        if (coupon.expiresAt && now > coupon.expiresAt) {
          throw new OrderBusinessError('Coupon has expired');
        }
        if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
          throw new OrderBusinessError('Coupon usage limit reached');
        }
        if (coupon.minOrderAmount !== null && subtotal < coupon.minOrderAmount) {
          throw new OrderBusinessError(
            `Minimum order amount of ${config.currencyCode} ${coupon.minOrderAmount} required`
          );
        }

        let eligibleSubtotal = subtotal;
        if (
          !coupon.appliesToAll &&
          (coupon.productIds.length > 0 || coupon.categoryIds.length > 0)
        ) {
          const matchingLines = lineEligibilityMeta.filter(
            (line) =>
              coupon.productIds.includes(line.productId) ||
              (line.categoryId !== null && coupon.categoryIds.includes(line.categoryId))
          );
          if (matchingLines.length === 0) {
            throw new OrderBusinessError('Coupon does not apply to items in cart');
          }
          eligibleSubtotal = matchingLines.reduce((acc, l) => acc + l.lineTotal, 0);
        }

        if (coupon.discountType === 'FIXED') {
          couponDiscountAmount = coupon.discountValue;
        } else if (coupon.discountType === 'PERCENTAGE') {
          couponDiscountAmount = eligibleSubtotal * (coupon.discountValue / 100);
        }
        couponDiscountAmount = Math.round(couponDiscountAmount * 100) / 100;

        if (coupon.maxDiscountCap && couponDiscountAmount > coupon.maxDiscountCap) {
          couponDiscountAmount = coupon.maxDiscountCap;
        }
        couponDiscountAmount = Math.min(eligibleSubtotal, couponDiscountAmount);

        if (coupon.perUserLimit !== null && coupon.perUserLimit > 0) {
          const priorUses = await tx.order.count({
            where: {
              couponId: coupon.id,
              status: { not: 'CANCELLED' },
              OR: [
                { phone: normalizedPhone },
                ...(userSession?.userId ? [{ userId: userSession.userId }] : []),
              ],
            },
          });
          if (priorUses >= coupon.perUserLimit) {
            throw new OrderBusinessError(
              'You have already reached the usage limit for this coupon.'
            );
          }
        }

        // Atomic conditional increment prevents concurrent exceeding of usageLimit
        const incremented = await tx.coupon.updateMany({
          where: {
            id: coupon.id,
            isActive: true,
            deletedAt: null,
            ...(coupon.usageLimit !== null ? { usageCount: { lt: coupon.usageLimit } } : {}),
          },
          data: { usageCount: { increment: 1 } },
        });
        if (incremented.count === 0) {
          throw new OrderBusinessError('Coupon usage limit reached');
        }

        appliedCouponId = coupon.id;
        appliedCouponCode = coupon.code;
      }

      // Compute delivery, tax & final total
      const discountedSubtotal = Math.max(
        0,
        Math.round((subtotal - couponDiscountAmount) * 100) / 100
      );
      let deliveryCharge = 0;
      if (discountedSubtotal < config.freeDeliveryThreshold) {
        deliveryCharge = data.isInsideValley
          ? config.deliveryChargeInside
          : config.deliveryChargeOutside;
      }
      const codFee = data.paymentMethod === 'COD' ? config.codFee || 0 : 0;
      const totalDeliveryFee = deliveryCharge + codFee;

      const taxRate = config.taxRatePercent || 0;
      let taxAmount = 0;
      let extraTaxToAdd = 0;
      if (taxRate > 0) {
        if (config.taxIncludedInPrice) {
          taxAmount =
            Math.round((discountedSubtotal - discountedSubtotal / (1 + taxRate / 100)) * 100) / 100;
        } else {
          taxAmount = Math.round(discountedSubtotal * (taxRate / 100) * 100) / 100;
          extraTaxToAdd = taxAmount;
        }
      }

      const finalTotal = Math.max(
        0,
        Math.round((discountedSubtotal + totalDeliveryFee + extraTaxToAdd) * 100) / 100
      );

      // Atomic stock decrement + ledger capture (sorted productIds avoids deadlocks)
      const inventoryMovements: Array<{
        productId: string;
        delta: number;
        previousStock: number;
        newStock: number;
        note: string;
      }> = [];

      for (const productId of sortedProductIds) {
        const qty = productQtyTotals.get(productId) || 0;
        const rows = await tx.$queryRaw<Array<{ stock: number }>>`
          UPDATE "Product"
          SET "stock" = "stock" - ${qty},
              "totalOrdersCount" = "totalOrdersCount" + ${qty},
              "updatedAt" = NOW()
          WHERE "id" = ${productId}
            AND "isActive" = true
            AND "isArchived" = false
            AND "isDraft" = false
            AND "isDeleted" = false
            AND "stock" >= ${qty}
          RETURNING "stock"
        `;

        if (!rows || rows.length === 0) {
          const p = productMap.get(productId);
          throw new OrderBusinessError(`Insufficient stock for: ${p?.name ?? productId}`);
        }

        const newStock = rows[0].stock;
        inventoryMovements.push({
          productId,
          delta: -qty,
          previousStock: newStock + qty,
          newStock,
          note: `Order checkout (${data.orderSource})`,
        });
      }

      // Deterministic bundle component stock decrement
      const bundleDeductions = new Map<string, number>();
      for (const item of consolidatedItems) {
        const product = productMap.get(item.productId);
        if (!product?.isBundle || product.bundleItemIds.length === 0) continue;
        for (const bundleItemId of product.bundleItemIds) {
          bundleDeductions.set(
            bundleItemId,
            (bundleDeductions.get(bundleItemId) || 0) + item.quantity
          );
        }
      }

      for (const bundleItemId of Array.from(bundleDeductions.keys()).sort()) {
        const qty = bundleDeductions.get(bundleItemId) || 0;
        const rows = await tx.$queryRaw<Array<{ stock: number }>>`
          UPDATE "Product"
          SET "stock" = "stock" - ${qty},
              "updatedAt" = NOW()
          WHERE "id" = ${bundleItemId}
            AND "isArchived" = false
            AND "isDeleted" = false
            AND "stock" >= ${qty}
          RETURNING "stock"
        `;
        if (!rows || rows.length === 0) {
          throw new OrderBusinessError('Insufficient stock for bundled item');
        }
        const newStock = rows[0].stock;
        inventoryMovements.push({
          productId: bundleItemId,
          delta: -qty,
          previousStock: newStock + qty,
          newStock,
          note: 'Bundle component deduction from checkout',
        });
      }

      const createdOrder = await tx.order.create({
        data: {
          customerName: data.customerName,
          phone: normalizedPhone,
          email: data.email || null,
          province: data.province,
          district: data.district,
          address: data.address,
          landmark: data.landmark,
          notes: data.notes,
          isInsideValley: data.isInsideValley,
          orderSource: data.orderSource,
          paymentMethod: data.paymentMethod,
          paymentReference: data.paymentReference || null,
          paymentProofUrl: data.paymentProofUrl || null,
          paymentVerificationStatus:
            data.paymentMethod !== 'COD' && (data.paymentReference || data.paymentProofUrl)
              ? 'PROOF_SUBMITTED'
              : 'UNPAID',
          subtotal,
          deliveryFee: totalDeliveryFee,
          taxAmount,
          total: finalTotal,
          ipAddress: ip,
          idempotencyKey,
          couponId: appliedCouponId,
          couponCode: appliedCouponCode,
          couponDiscount: couponDiscountAmount > 0 ? couponDiscountAmount : null,
          items: {
            create: orderItemsData,
          },
          userId: userSession?.userId || null,
        },
        include: {
          items: {
            include: {
              product: { select: { name: true } },
            },
          },
        },
      });

      if (inventoryMovements.length > 0) {
        await tx.inventoryLog.createMany({
          data: inventoryMovements.map((m) => ({
            productId: m.productId,
            orderId: createdOrder.id,
            delta: m.delta,
            previousStock: m.previousStock,
            newStock: m.newStock,
            reason: 'ORDER_PLACED',
            note: m.note,
            actorEmail: data.email || userSession?.email || normalizedPhone,
          })),
        });
      }

      return createdOrder;
    });

    const serializedOrder = {
      ...order,
      subtotal: decimalToNumber(order.subtotal),
      deliveryFee: decimalToNumber(order.deliveryFee),
      taxAmount: decimalToNumber(order.taxAmount),
      total: decimalToNumber(order.total),
      refundAmount: decimalToNumberOrNull(order.refundAmount),
      couponDiscount: decimalToNumberOrNull(order.couponDiscount),
      items: order.items.map((item) => ({
        ...item,
        price: decimalToNumber(item.price),
      })),
    };

    sendOrderNotificationEmail(serializedOrder).catch((err: unknown) =>
      logger.error('Async email error', err)
    );

    try {
      revalidateTag('products');
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/products/[slug]', 'page');
    } catch {
      // Ignore outside request store context
    }

    return NextResponse.json(serializedOrder);
  } catch (error) {
    logger.error('Order creation failed', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: 'Please review the highlighted fields to complete your order.',
          details: error.errors,
        },
        { status: 400 }
      );
    }
    if (error instanceof OrderBusinessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Unable to process order right now.' }, { status: 500 });
  }
}
