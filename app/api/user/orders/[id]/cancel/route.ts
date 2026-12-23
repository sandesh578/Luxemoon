import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getUserSession } from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getUserSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason =
      typeof body?.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 300)
        : 'Cancelled by customer';

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id, userId: session.userId },
        include: {
          items: {
            include: {
              product: { select: { id: true, isBundle: true, bundleItemIds: true } },
            },
          },
        },
      });

      if (!order) {
        return { error: 'Order not found', status: 404 as const };
      }

      if (order.status !== 'PENDING') {
        return {
          error: 'Only PENDING orders can be cancelled online. Please contact support for assistance.',
          status: 400 as const,
        };
      }

      // Restore product stock + bundle components deterministically
      const restoreMap = new Map<string, number>();
      for (const item of order.items) {
        restoreMap.set(item.productId, (restoreMap.get(item.productId) || 0) + item.quantity);
        if (item.product.isBundle && item.product.bundleItemIds.length > 0) {
          for (const bId of item.product.bundleItemIds) {
            restoreMap.set(bId, (restoreMap.get(bId) || 0) + item.quantity);
          }
        }
      }

      for (const productId of Array.from(restoreMap.keys()).sort()) {
        const qty = restoreMap.get(productId) || 0;
        const rows = await tx.$queryRaw<Array<{ stock: number }>>`
          UPDATE "Product"
          SET "stock" = "stock" + ${qty},
              "updatedAt" = NOW()
          WHERE "id" = ${productId}
          RETURNING "stock"
        `;
        if (rows[0]) {
          await tx.inventoryLog.create({
            data: {
              productId,
              orderId: order.id,
              delta: qty,
              previousStock: rows[0].stock - qty,
              newStock: rows[0].stock,
              reason: 'ORDER_CANCELLED',
              note: reason,
              actorEmail: session.email,
            },
          });
        }
      }

      if (order.couponId) {
        await tx.coupon.updateMany({
          where: { id: order.couponId, usageCount: { gt: 0 } },
          data: { usageCount: { decrement: 1 } },
        });
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'CANCELLED',
          rejectionReason: reason,
        },
      });

      return { success: true, status: 200 as const };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    try {
      revalidateTag('products');
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/products/[slug]', 'page');
    } catch {
      // Ignore outside request store context
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Failed to cancel order' }, { status: 500 });
  }
}
