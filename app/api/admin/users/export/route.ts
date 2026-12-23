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
    const q = (searchParams.get('q') || '').trim();
    const status = searchParams.get('status') || 'ALL';

    const where = {
      ...(status === 'ACTIVE' ? { isActive: true } : status === 'INACTIVE' ? { isActive: false } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' as const } },
              { email: { contains: q, mode: 'insensitive' as const } },
              { phone: { contains: q } },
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
              `${['User ID', 'Name', 'Email', 'Phone', 'Active', 'Orders Count', 'Joined At']
                .map(escapeCsvCell)
                .join(',')}\n`
            )
          );

          let cursorId: string | undefined;
          while (!cancelled) {
            const batch = await prisma.user.findMany({
              where,
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              take: BATCH_SIZE,
              ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                isActive: true,
                createdAt: true,
                _count: { select: { orders: true } },
              },
            });
            if (batch.length === 0) break;

            const chunk = batch
              .map((u) =>
                [
                  u.id,
                  u.name,
                  u.email,
                  u.phone || '',
                  u.isActive ? 'ACTIVE' : 'INACTIVE',
                  u._count.orders,
                  u.createdAt.toISOString(),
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

    const filename = `luxemoon-users-${new Date().toISOString().slice(0, 10)}.csv`;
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
    return NextResponse.json({ error: 'Failed to export users' }, { status: 500 });
  }
}
