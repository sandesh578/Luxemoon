import { NextResponse } from 'next/server';
import { getPublicLayoutConfig } from '@/lib/settings-server';

export const runtime = 'nodejs';
export const revalidate = 30;

export async function GET() {
  const publicConfig = await getPublicLayoutConfig();
  return NextResponse.json(publicConfig, {
    headers: {
      'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=60',
    },
  });
}
