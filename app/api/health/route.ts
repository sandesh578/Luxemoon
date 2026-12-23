import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

/**
 * Lightweight health-check endpoint.
 * Pass `?db=1` for readiness verification against PostgreSQL.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const checkDb = url.searchParams.get('db') === '1';

  if (checkDb) {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      return NextResponse.json(
        { status: 'degraded', db: 'unreachable', ts: Date.now() },
        {
          status: 503,
          headers: {
            'Cache-Control': 'no-store, no-cache',
            'X-Robots-Tag': 'noindex',
          },
        }
      );
    }
  }

  return NextResponse.json(
    { status: 'ok', ...(checkDb ? { db: 'connected' } : {}), ts: Date.now() },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache',
        'X-Robots-Tag': 'noindex',
      },
    }
  );
}
