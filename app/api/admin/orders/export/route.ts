import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { buildAdminOrderSort, buildAdminOrderWhere } from '@/lib/admin-orders';
import { decimalToNumber } from '@/lib/decimal';
import { escapeCsvCell } from '@/lib/csv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH_SIZE = 500;

export async function GET(req: Request) {
  try {
    await verifyAdmin();
    const { searchParams } = new URL(req.url);

    const where = buildAdminOrderWhere({
      status: searchParams.get('status') || 'ALL',
      source: searchParams.get('source') || 'ALL',
      payment: searchParams.get('payment') || 'ALL',
      zone: searchParams.get('zone') || 'ALL',
      startDate: searchParams.get('startDate') || undefined,
      endDate: searchParams.get('endDate') || undefined,
      search: searchParams.get('search') || undefined,
    });
    const orderBy = [...buildAdminOrderSort(searchParams.get('sort') || 'newest'), { id: 'asc' as const }];

    const headers = [
      'Order ID',
      'Created At',
      'Customer',
      'Phone',
      'Province',
      'District',
      'Address',
      'Zone',
      'Source',
      'Payment Method',
      'Payment Ref',
      'Payment Status',
      'Order Status',
      'Courier',
      'Tracking',
      'Subtotal',
      'Delivery Fee',
      'Tax',
      'Discount',
      'Total',
      'Items',
    ];

    const encoder = new TextEncoder();

    let cancelled = false;
    const stream = new ReadableStream({
      cancel() {
        cancelled = true;
      },
      async start(controller) {
        try {
          controller.enqueue(encoder.encode(`${headers.map(escapeCsvCell).join(',')}\n`));

          let cursorId: string | undefined;
          while (!cancelled) {
            const batch = await prisma.order.findMany({
              where,
              orderBy,
              take: BATCH_SIZE,
              ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
              select: {
                id: true,
                createdAt: true,
                customerName: true,
                phone: true,
                province: true,
                district: true,
                address: true,
                isInsideValley: true,
                orderSource: true,
                paymentMethod: true,
                paymentReference: true,
                paymentReceived: true,
                status: true,
                courierName: true,
                trackingNumber: true,
                subtotal: true,
                deliveryFee: true,
                taxAmount: true,
                couponDiscount: true,
                total: true,
                items: {
                  select: {
                    quantity: true,
                    variantLabel: true,
                    product: { select: { name: true } },
                  },
                },
              },
            });

            if (batch.length === 0) break;

            const chunk = batch
              .map((o) =>
                [
                  o.id.slice(-8).toUpperCase(),
                  o.createdAt.toISOString(),
                  o.customerName,
                  o.phone,
                  o.province,
                  o.district,
                  o.address,
                  o.isInsideValley ? 'Inside Valley' : 'Outside Valley',
                  o.orderSource,
                  o.paymentMethod,
                  o.paymentReference || '',
                  o.paymentReceived ? 'PAID' : 'PENDING',
                  o.status,
                  o.courierName || '',
                  o.trackingNumber || '',
                  decimalToNumber(o.subtotal),
                  decimalToNumber(o.deliveryFee),
                  decimalToNumber(o.taxAmount),
                  o.couponDiscount ? decimalToNumber(o.couponDiscount) : 0,
                  decimalToNumber(o.total),
                  o.items
                    .map(
                      (i) =>
                        `${i.quantity}x ${i.product.name}${i.variantLabel ? ` (${i.variantLabel})` : ''}`
                    )
                    .join('; '),
                ]
                  .map(escapeCsvCell)
                  .join(',')
              )
              .join('\n');

            if (cancelled) return;
            controller.enqueue(encoder.encode(`${chunk}\n`));
            cursorId = batch[batch.length - 1].id;
            if (batch.length < BATCH_SIZE) break;
          }

          if (!cancelled) controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    const filename = `luxemoon-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    return new NextResponse(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Failed to export orders' }, { status: 500 });
  }
}
