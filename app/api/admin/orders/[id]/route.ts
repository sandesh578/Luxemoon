import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyAdmin } from '@/lib/auth';
import { decimalToNumber, decimalToNumberOrNull } from '@/lib/decimal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAdmin();
    const { id } = await params;

    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        subtotal: true,
        deliveryFee: true,
        taxAmount: true,
        total: true,
        couponDiscount: true,
        couponCode: true,
        id: true,
        address: true,
        landmark: true,
        notes: true,
        orderSource: true,
        paymentMethod: true,
        paymentReference: true,
        paymentProofUrl: true,
        paymentReceived: true,
        paymentVerificationStatus: true,
        paymentVerifiedAt: true,
        paymentVerifiedBy: true,
        createdAt: true,
        updatedAt: true,
        trackingNumber: true,
        courierName: true,
        adminNotes: true,
        returnReason: true,
        refundAmount: true,
        refundedAt: true,
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            variantLabel: true,
            product: {
              select: { name: true },
            },
          },
        },
        notifications: {
          orderBy: { sentAt: 'desc' },
          take: 5,
          select: {
            id: true,
            type: true,
            status: true,
            errorMessage: true,
            sentAt: true,
          },
        },
        inventoryLogs: {
          orderBy: { createdAt: 'asc' },
          take: 10,
          select: {
            id: true,
            reason: true,
            delta: true,
            createdAt: true,
            actorEmail: true,
            product: { select: { name: true } },
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    return NextResponse.json({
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
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Failed to fetch order details' }, { status: 500 });
  }
}
