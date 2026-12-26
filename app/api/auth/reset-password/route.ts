import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { decrypt } from '@/lib/auth-edge';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;

type ResetPayload = {
  type?: unknown;
  userId?: unknown;
  email?: unknown;
  issuedAtMs?: unknown;
  iat?: unknown;
};

export async function POST(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const ip = getClientIp(request);
    const limit = await checkAndRecordRateLimit({
      scope: 'reset_password',
      key: ip,
      limit: 10,
      windowMs: 15 * 60_000,
      failClosed: true,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many reset attempts. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const body = await request.json().catch(() => ({}));
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!token || !password) {
      return NextResponse.json({ error: 'Reset token and new password are required.' }, { status: 400 });
    }

    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.` },
        { status: 400 }
      );
    }

    const payload = (await decrypt(token)) as ResetPayload;
    if (payload.type !== 'password_reset' || typeof payload.userId !== 'string' || typeof payload.email !== 'string') {
      return NextResponse.json({ error: 'Invalid or expired reset link.' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, isActive: true, passwordUpdatedAt: true },
    });

    if (!user || !user.isActive || user.email.toLowerCase() !== payload.email.toLowerCase()) {
      return NextResponse.json({ error: 'Invalid or expired reset link.' }, { status: 400 });
    }

    const issuedMs =
      typeof payload.issuedAtMs === 'number'
        ? payload.issuedAtMs
        : typeof payload.iat === 'number'
          ? payload.iat * 1000
          : 0;

    // Enforce single-use invalidation once password has been updated after token issue time
    if (user.passwordUpdatedAt) {
      const updatedMs = user.passwordUpdatedAt.getTime();
      if (issuedMs <= updatedMs) {
        return NextResponse.json({ error: 'This reset link has already been used.' }, { status: 400 });
      }
    }

    const nextHash = await bcrypt.hash(password, 12);
    const updated = await prisma.user.updateMany({
      where: {
        id: user.id,
        isActive: true,
        OR: [
          { passwordUpdatedAt: null },
          ...(issuedMs > 0 ? [{ passwordUpdatedAt: { lt: new Date(issuedMs) } }] : []),
        ],
      },
      data: { password: nextHash, passwordUpdatedAt: new Date() },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: 'This reset link has already been used.' }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Invalid or expired reset link.' }, { status: 400 });
  }
}
