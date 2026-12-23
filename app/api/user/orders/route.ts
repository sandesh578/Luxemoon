import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserSession } from '@/lib/auth';
import { decimalToNumber } from '@/lib/decimal';

export async function GET(request: Request) {
  try {
    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const rawPage = Number.parseInt(searchParams.get('page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const pageSize = 10;

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where: { userId: session.userId },
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  images: true,
                  slug: true,
                  stock: true,
                  priceInside: true,
                  priceOutside: true,
                  discountPercent: true,
                  discountFixed: true,
                  discountStart: true,
                  discountEnd: true,
                  variants: true,
                  isActive: true,
                  isArchived: true,
                  isDeleted: true,
                  isDraft: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.order.count({ where: { userId: session.userId } }),
    ]);

    return NextResponse.json({
      orders: orders.map((o) => ({
        ...o,
        subtotal: decimalToNumber(o.subtotal),
        deliveryFee: decimalToNumber(o.deliveryFee),
        taxAmount: decimalToNumber(o.taxAmount),
        total: decimalToNumber(o.total),
        refundAmount: o.refundAmount ? decimalToNumber(o.refundAmount) : null,
        couponDiscount: o.couponDiscount ? decimalToNumber(o.couponDiscount) : null,
        items: o.items.map((item) => ({
          ...item,
          price: decimalToNumber(item.price),
          product: {
            ...item.product,
            priceInside: decimalToNumber(item.product.priceInside),
            priceOutside: decimalToNumber(item.product.priceOutside),
          },
        })),
      })),
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      currentPage: page,
      total,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}
