import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getUserSession } from '@/lib/auth';
import { assertSameOrigin } from '@/lib/security';

export const runtime = 'nodejs';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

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
      const transition = await tx.order.updateMany({
        where: { id, userId: session.userId, status: 'PENDING' },
        data: {
          status: 'CANCELLED',
          rejectionReason: reason,
        },
      });

      if (transition.count === 0) {
        const existing = await tx.order.findFirst({
          where: { id, userId: session.userId },
          select: { status: true },
        });
        if (!existing) {
          return { error: 'Order not found', status: 404 as const };
        }
        return {
          error: 'Only PENDING orders can be cancelled online. Please contact support for assistance.',
          status: 400 as const,
        };
      }

      const order = await tx.order.findUnique({
        where: { id },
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

      // Restore product + variant + bundle component stock deterministically
      const restoreMap = new Map<string, number>();
      const variantRestoreByProduct = new Map<string, Map<string, number>>();
      for (const item of order.items) {
        restoreMap.set(item.productId, (restoreMap.get(item.productId) || 0) + item.quantity);
        if (item.variantLabel) {
          let vMap = variantRestoreByProduct.get(item.productId);
          if (!vMap) {
            vMap = new Map<string, number>();
            variantRestoreByProduct.set(item.productId, vMap);
          }
          vMap.set(item.variantLabel, (vMap.get(item.variantLabel) || 0) + item.quantity);
        }
        if (item.product.isBundle && item.product.bundleItemIds.length > 0) {
          for (const bId of item.product.bundleItemIds) {
            restoreMap.set(bId, (restoreMap.get(bId) || 0) + item.quantity);
          }
        }
      }

      for (const productId of Array.from(restoreMap.keys()).sort()) {
        const qty = restoreMap.get(productId) || 0;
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
        const vRestore = variantRestoreByProduct.get(productId);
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
            orderId: order.id,
            delta: qty,
            previousStock: locked.stock,
            newStock,
            reason: 'ORDER_CANCELLED',
            note: reason,
            actorEmail: session.email,
          },
        });
      }

      if (order.couponId) {
        await tx.coupon.updateMany({
          where: { id: order.couponId, usageCount: { gt: 0 } },
          data: { usageCount: { decrement: 1 } },
        });
      }

      return { success: true, status: 200 as const };
    });

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    try {
      revalidateTag('products');
      revalidateTag('admin-dashboard');
      revalidatePath('/');
      revalidatePath('/shop');
      revalidatePath('/category/[slug]', 'page');
      revalidatePath('/products/[slug]', 'page');
    } catch {
      // Ignore outside request store context
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Failed to cancel order' }, { status: 500 });
  }
}
