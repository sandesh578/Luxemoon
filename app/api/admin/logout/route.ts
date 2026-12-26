import { NextResponse } from 'next/server';
import { clearAdminSession, getSession } from '@/lib/auth';
import { recordAdminAuditLog } from '@/lib/audit';
import { getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';

export async function POST(req: Request) {
  const originErr = assertSameOrigin(req);
  if (originErr) return originErr;
  const session = await getSession();
  await clearAdminSession();
  if (session) {
    await recordAdminAuditLog({
      adminEmail: session.email,
      action: 'ADMIN_LOGOUT',
      entityType: 'AdminSession',
      ipAddress: getClientIp(req),
    });
  }
  return NextResponse.json({ success: true });
}
