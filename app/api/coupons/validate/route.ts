import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { getUserSession } from '@/lib/auth';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { getSiteConfig } from '@/lib/settings-server';

export const runtime = 'nodejs';

const ValidateCouponSchema = z.object({
  code: z.string().trim().min(1).max(50),
  subtotal: z.number().nonnegative(),
  itemIds: z.array(z.string().trim().min(1)).max(50),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = await checkAndRecordRateLimit({
      scope: 'coupon_validate',
      key: ip,
      limit: 30,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many coupon attempts. Please wait a minute.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const data = ValidateCouponSchema.parse(body);

    const coupon = await prisma.coupon.findUnique({
      where: { code: data.code.trim().toUpperCase() },
    });

    if (!coupon) {
      return NextResponse.json({ error: 'Invalid coupon code.' }, { status: 404 });
    }

    if (!coupon.isActive || coupon.deletedAt) {
      return NextResponse.json({ error: 'This coupon is no longer active.' }, { status: 400 });
    }

    const now = new Date();
    if (coupon.startsAt && now < coupon.startsAt) {
      return NextResponse.json({ error: 'This coupon is not yet active.' }, { status: 400 });
    }
    if (coupon.expiresAt && now > coupon.expiresAt) {
      return NextResponse.json({ error: 'This coupon has expired.' }, { status: 400 });
    }

    if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
      return NextResponse.json(
        { error: 'This coupon usage limit has been reached.' },
        { status: 400 }
      );
    }

    if (coupon.minOrderAmount !== null && data.subtotal < coupon.minOrderAmount) {
      const config = await getSiteConfig();
      const currency = config.currencyCode === 'NPR' ? 'NPR' : 'USD';
      return NextResponse.json(
        { error: `Minimum order amount of ${currency} ${coupon.minOrderAmount.toLocaleString()} required.` },
        { status: 400 }
      );
    }

    if (coupon.perUserLimit !== null && coupon.perUserLimit >= 0) {
      const userSession = await getUserSession().catch(() => null);
      if (userSession?.userId) {
        const priorUses = await prisma.order.count({
          where: {
            couponId: coupon.id,
            status: { not: 'CANCELLED' },
            userId: userSession.userId,
          },
        });
        if (priorUses >= coupon.perUserLimit) {
          return NextResponse.json(
            { error: 'You have already reached the usage limit for this coupon.' },
            { status: 400 }
          );
        }
      }
    }

    // Product & category scoping validation
    let eligibleProductIds: string[] = coupon.productIds;
    if (!coupon.appliesToAll) {
      if (coupon.productIds.length === 0 && coupon.categoryIds.length === 0) {
        return NextResponse.json(
          { error: 'This coupon does not apply to the items in your cart.' },
          { status: 400 }
        );
      }

      const matchedByProduct = data.itemIds.filter((id) => coupon.productIds.includes(id));
      let matchedByCategory: string[] = [];

      if (coupon.categoryIds.length > 0 && data.itemIds.length > 0) {
        const matchedProducts = await prisma.product.findMany({
          where: {
            id: { in: data.itemIds },
            categoryId: { in: coupon.categoryIds },
          },
          select: { id: true },
        });
        matchedByCategory = matchedProducts.map((p) => p.id);
      }

      eligibleProductIds = Array.from(new Set([...matchedByProduct, ...matchedByCategory]));
      if (eligibleProductIds.length === 0) {
        return NextResponse.json(
          { error: 'This coupon does not apply to the items in your cart.' },
          { status: 400 }
        );
      }
    }

    return NextResponse.json({
      id: coupon.id,
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      appliesToAll: coupon.appliesToAll,
      productIds: eligibleProductIds,
      categoryIds: coupon.categoryIds,
      minOrderAmount: coupon.minOrderAmount,
      maxDiscountCap: coupon.maxDiscountCap,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: err.errors },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: 'Failed to validate coupon' }, { status: 500 });
  }
}
