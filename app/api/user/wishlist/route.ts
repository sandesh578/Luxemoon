import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserSession } from '@/lib/auth';
import { decimalToNumber, decimalToNumberOrNull } from '@/lib/decimal';
import { assertSameOrigin } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const items = await prisma.wishlistItem.findMany({
      where: { userId: session.userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        product: {
          select: {
            id: true,
            slug: true,
            name: true,
            priceInside: true,
            priceOutside: true,
            originalPrice: true,
            images: true,
            stock: true,
            isActive: true,
            isArchived: true,
            isDraft: true,
            isDeleted: true,
            discountPercent: true,
            discountFixed: true,
            discountStart: true,
            discountEnd: true,
            variants: true,
          },
        },
      },
    });

    return NextResponse.json({
      items: items
        .filter((i) => i.product.isActive && !i.product.isArchived && !i.product.isDraft && !i.product.isDeleted)
        .map((i) => ({
          id: i.id,
          productId: i.productId,
          createdAt: i.createdAt.toISOString(),
          product: {
            ...i.product,
            priceInside: decimalToNumber(i.product.priceInside),
            priceOutside: decimalToNumber(i.product.priceOutside),
            originalPrice: decimalToNumberOrNull(i.product.originalPrice),
            discountStart: i.product.discountStart?.toISOString() ?? null,
            discountEnd: i.product.discountEnd?.toISOString() ?? null,
          },
        })),
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load wishlist' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const rawIds = Array.isArray(body?.productIds)
      ? body.productIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0).map((id: string) => id.trim()).slice(0, 50)
      : typeof body?.productId === 'string' && body.productId.trim()
        ? [body.productId.trim()]
        : [];
    if (rawIds.length === 0) {
      return NextResponse.json({ error: 'productId is required' }, { status: 400 });
    }

    const validProducts = await prisma.product.findMany({
      where: {
        id: { in: rawIds },
        isActive: true,
        isArchived: false,
        isDraft: false,
        isDeleted: false,
      },
      select: { id: true },
    });
    if (validProducts.length === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    if (Array.isArray(body?.productIds)) {
      await prisma.wishlistItem.createMany({
        data: validProducts.map((p) => ({
          userId: session.userId,
          productId: p.id,
        })),
        skipDuplicates: true,
      });
      return NextResponse.json({ success: true, addedCount: validProducts.length }, { status: 201 });
    }

    const item = await prisma.wishlistItem.upsert({
      where: {
        userId_productId: {
          userId: session.userId,
          productId: validProducts[0].id,
        },
      },
      update: {},
      create: {
        userId: session.userId,
        productId: validProducts[0].id,
      },
    });

    return NextResponse.json({ success: true, id: item.id, productId: item.productId }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Failed to save to wishlist' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId')?.trim();
    if (!productId) {
      return NextResponse.json({ error: 'productId is required' }, { status: 400 });
    }

    await prisma.wishlistItem.deleteMany({
      where: {
        userId: session.userId,
        productId,
      },
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Failed to remove from wishlist' }, { status: 500 });
  }
}
