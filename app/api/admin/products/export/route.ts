import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyAdmin } from '@/lib/auth';
import { formatCsvRow } from '@/lib/csv';
import { decimalToNumber, decimalToNumberOrNull } from '@/lib/decimal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH_SIZE = 500;

export async function GET() {
  try {
    await verifyAdmin();

    const header = formatCsvRow([
      'slug',
      'name',
      'sku',
      'priceInside',
      'priceOutside',
      'originalPrice',
      'stock',
      'expiryDate',
      'isActive',
      'isFeatured',
      'isBestSeller',
      'description',
    ]);

    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true;
      },
      async start(controller) {
        try {
          controller.enqueue(encoder.encode(`${header}\n`));
          let cursorId: string | undefined;

          while (!cancelled) {
            const batch = await prisma.product.findMany({
              where: { isDeleted: false },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              take: BATCH_SIZE,
              ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
              select: {
                id: true,
                slug: true,
                name: true,
                sku: true,
                priceInside: true,
                priceOutside: true,
                originalPrice: true,
                stock: true,
                expiryDate: true,
                isActive: true,
                isFeatured: true,
                isBestSeller: true,
                description: true,
              },
            });

            if (batch.length === 0) break;

            const lines = batch.map((p) =>
              formatCsvRow([
                p.slug,
                p.name,
                p.sku || '',
                decimalToNumber(p.priceInside),
                decimalToNumber(p.priceOutside),
                decimalToNumberOrNull(p.originalPrice) ?? '',
                p.stock,
                p.expiryDate ? p.expiryDate.toISOString().slice(0, 10) : '',
                p.isActive ? 'true' : 'false',
                p.isFeatured ? 'true' : 'false',
                p.isBestSeller ? 'true' : 'false',
                p.description.replace(/\r?\n/g, ' ').slice(0, 400),
              ])
            );
            if (cancelled) return;
            controller.enqueue(encoder.encode(`${lines.join('\n')}\n`));

            cursorId = batch[batch.length - 1].id;
            if (batch.length < BATCH_SIZE) break;
          }

          if (!cancelled) controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="luxemoon-products.csv"',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Product export failed' }, { status: 500 });
  }
}
