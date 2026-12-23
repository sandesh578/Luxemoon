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
    const entityType = (searchParams.get('entityType') || '').trim();

    const where = {
      ...(entityType && entityType !== 'ALL' ? { entityType } : {}),
      ...(q
        ? {
            OR: [
              { adminEmail: { contains: q, mode: 'insensitive' as const } },
              { action: { contains: q, mode: 'insensitive' as const } },
              { entityId: { contains: q, mode: 'insensitive' as const } },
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
              `${['Timestamp', 'Admin', 'Action', 'Entity Type', 'Entity ID', 'Details']
                .map(escapeCsvCell)
                .join(',')}\n`
            )
          );

          let cursorId: string | undefined;
          while (!cancelled) {
            const batch = await prisma.adminAuditLog.findMany({
              where,
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              take: BATCH_SIZE,
              ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
            });
            if (batch.length === 0) break;

            const chunk = batch
              .map((log) =>
                [
                  log.createdAt.toISOString(),
                  log.adminEmail,
                  log.action,
                  log.entityType,
                  log.entityId || '',
                  log.details ? JSON.stringify(log.details) : '',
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

    const filename = `luxemoon-audit-${new Date().toISOString().slice(0, 10)}.csv`;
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
    return NextResponse.json({ error: 'Failed to export audit logs' }, { status: 500 });
  }
}
