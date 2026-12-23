import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { escapeCsvCell } from '@/lib/csv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH_SIZE = 500;

export async function GET(req: Request) {
  try {
    await verifyAdmin();
    const { searchParams } = new URL(req.url);
    const reason = (searchParams.get('reason') || '').trim();
    const q = (searchParams.get('q') || '').trim();

    const where = {
      ...(reason && reason !== 'ALL' ? { reason } : {}),
      ...(q
        ? {
            OR: [
              { product: { name: { contains: q, mode: 'insensitive' as const } } },
              { product: { sku: { contains: q, mode: 'insensitive' as const } } },
              { note: { contains: q, mode: 'insensitive' as const } },
              { actorEmail: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream({
      cancel() {
        cancelled = true;
      },
      async start(controller) {
        try {
          controller.enqueue(
            encoder.encode(
              `${['Timestamp', 'Product', 'SKU', 'Delta', 'Prev Stock', 'New Stock', 'Reason', 'Order Ref', 'Actor', 'Note']
                .map(escapeCsvCell)
                .join(',')}\n`
            )
          );

          let cursorId: string | undefined;
          while (!cancelled) {
            const batch = await prisma.inventoryLog.findMany({
              where,
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              take: BATCH_SIZE,
              ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
              include: {
                product: { select: { name: true, sku: true } },
              },
            });
            if (batch.length === 0) break;

            const chunk = batch
              .map((row) =>
                [
                  row.createdAt.toISOString(),
                  row.product.name,
                  row.product.sku || '',
                  row.delta,
                  row.previousStock,
                  row.newStock,
                  row.reason,
                  row.orderId ? row.orderId.slice(-8).toUpperCase() : '',
                  row.actorEmail || '',
                  row.note || '',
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

    const filename = `luxemoon-inventory-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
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
    return NextResponse.json({ error: 'Failed to export inventory ledger' }, { status: 500 });
  }
}
