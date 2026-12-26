import { NextResponse } from 'next/server';
import { clearUserSession } from '@/lib/auth';
import { assertSameOrigin } from '@/lib/security';

export async function POST(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;
    await clearUserSession();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json({ error: 'Logout failed' }, { status: 500 });
  }
}
