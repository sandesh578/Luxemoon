import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { ReviewSchema } from '@/lib/review-validation';
import { getUserSession } from '@/lib/auth';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId')?.trim();
    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(30, Math.max(1, Number.parseInt(searchParams.get('pageSize') || '10', 10) || 10));
    const ratingFilter = Number.parseInt(searchParams.get('rating') || '0', 10);

    if (!productId) {
      return NextResponse.json({ error: 'productId query parameter is required' }, { status: 400 });
    }

    const where = {
      productId,
      approved: true,
      isHidden: false,
      ...(ratingFilter >= 1 && ratingFilter <= 5 ? { rating: ratingFilter } : {}),
    };

    const [totalCount, reviews] = await Promise.all([
      prisma.review.count({ where }),
      prisma.review.findMany({
        where,
        orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          userName: true,
          address: true,
          rating: true,
          comment: true,
          images: true,
          video: true,
          verifiedPurchase: true,
          isVerified: true,
          isFeatured: true,
          createdAt: true,
        },
      }),
    ]);

    return NextResponse.json({
      reviews,
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load reviews' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    const session = await getUserSession();
    if (!session) {
      return NextResponse.json({ error: 'You must be logged in to write a review' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const data = ReviewSchema.parse(body);
    const ip = getClientIp(req);

    // Rate limit: 5 reviews per IP per hour
    const reviewLimit = await checkAndRecordRateLimit({
      scope: 'review_submit',
      key: `${ip}:${session.userId}`,
      limit: 5,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });

    if (!reviewLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many reviews. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(reviewLimit.retryAfterSeconds) } }
      );
    }

    const product = await prisma.product.findUnique({
      where: { id: data.productId },
      select: { id: true, isActive: true, isArchived: true, isDraft: true, isDeleted: true },
    });

    if (!product || !product.isActive || product.isArchived || product.isDraft || product.isDeleted) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const deliveredOrder = await prisma.order.findFirst({
      where: {
        userId: session.userId,
        status: 'DELIVERED',
        items: {
          some: {
            productId: data.productId,
          },
        },
      },
      select: { id: true },
    });

    const isVerifiedBuyer = Boolean(deliveredOrder);

    const review = await prisma.review.create({
      data: {
        userName: data.userName || session.name,
        address: data.address,
        rating: data.rating,
        comment: data.comment,
        productId: data.productId,
        images: data.images,
        video: data.video,
        approved: false,
        ipAddress: ip,
        verifiedPurchase: isVerifiedBuyer,
        isVerified: isVerifiedBuyer,
      },
    });

    return NextResponse.json({ success: true, review: { id: review.id } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid data', details: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to submit review' }, { status: 500 });
  }
}
