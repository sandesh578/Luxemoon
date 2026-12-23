import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { setUserSession } from '@/lib/auth';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';

const LoginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required').max(200),
});

export async function POST(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const ip = getClientIp(request);
    const ipLimit = await checkAndRecordRateLimit({
      scope: 'user_login_ip',
      key: ip,
      limit: 15,
      windowMs: 60_000,
      failClosed: true,
    });
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please wait a minute and try again.' },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) } }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid email and password are required' }, { status: 400 });
    }

    const email = parsed.data.email.toLowerCase();
    const emailLimit = await checkAndRecordRateLimit({
      scope: 'user_login_email',
      key: email,
      limit: 10,
      windowMs: 60_000,
      failClosed: true,
    });
    if (!emailLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many login attempts for this account. Please wait a minute.' },
        { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSeconds) } }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    // Verify password before checking isActive so deactivated accounts cannot be enumerated without credentials
    const isValid = await bcrypt.compare(parsed.data.password, user.password);
    if (!isValid) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json({ error: 'This account has been deactivated' }, { status: 403 });
    }

    await setUserSession({ id: user.id, email: user.email, name: user.name });

    return NextResponse.json({
      success: true,
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch {
    return NextResponse.json({ error: 'Login failed. Please try again.' }, { status: 500 });
  }
}
