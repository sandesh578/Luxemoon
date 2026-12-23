import { NextResponse } from 'next/server';
import { getSiteConfig } from '@/lib/settings-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const config = await getSiteConfig();
  const {
    emailNotificationsEnabled: _emailFlags,
    smsNotificationsEnabled: _smsFlags,
    ...publicConfig
  } = config;
  return NextResponse.json(publicConfig);
}
