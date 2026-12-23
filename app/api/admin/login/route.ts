import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { encrypt } from '@/lib/auth-edge';
import { validateServerEnv } from '@/lib/env';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

function constantTimeEquals(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a).digest();
  const digestB = createHash('sha256').update(b).digest();
  return timingSafeEqual(digestA, digestB);
}

function getAdminCredentials(): { adminEmail: string; adminPass: string } {
  validateServerEnv();
  const rawAdminEmail = process.env.ADMIN_EMAIL;
  const rawAdminPass = process.env.ADMIN_PASSWORD;
  if (!rawAdminEmail || !rawAdminPass) {
    throw new Error('Missing required environment variables: ADMIN_EMAIL, ADMIN_PASSWORD');
  }
  return { adminEmail: rawAdminEmail.trim(), adminPass: rawAdminPass };
}

async function safeCountRecentFailedAttempts(ip: string) {
  try {
    return await prisma.loginAttempt.count({
      where: {
        ip,
        success: false,
        createdAt: { gt: new Date(Date.now() - 60 * 1000) },
      },
    });
  } catch (error) {
    logger.error('Admin login rate-limit check failed', error);
    return 0;
  }
}

async function safeRecordLoginAttempt(ip: string, email: string, success: boolean) {
  try {
    await prisma.loginAttempt.create({
      data: { ip, email: email.substring(0, 50), success },
    });
  } catch (error) {
    logger.error('Admin login attempt log failed', error);
  }
}

async function safeClearFailedAttempts(ip: string) {
  try {
    await prisma.loginAttempt.deleteMany({
      where: { ip, success: false },
    });
  } catch (error) {
    logger.error('Admin login failed-attempt cleanup failed', error);
  }
}

export async function POST(req: Request) {
  try {
    const { adminEmail, adminPass } = getAdminCredentials();
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return NextResponse.json({ error: 'Invalid login payload.' }, { status: 400 });
    }
    const { email, password } = rawBody as { email?: unknown; password?: unknown };
    const ip = getClientIp(req);

    const recentFailedAttempts = await safeCountRecentFailedAttempts(ip);

    if (recentFailedAttempts >= 5) {
      logger.warn('Admin login rate limit exceeded', { ip });
      return NextResponse.json(
        { error: 'Too many failed login attempts. Please wait 1 minute.' },
        { status: 429 }
      );
    }

    const submittedEmail = typeof email === 'string' ? email.trim() : '';
    const submittedPassword = typeof password === 'string' ? password : '';

    const isValid =
      constantTimeEquals(submittedEmail.toLowerCase(), adminEmail.toLowerCase()) &&
      constantTimeEquals(submittedPassword, adminPass);

    if (!isValid) {
      await safeRecordLoginAttempt(ip, submittedEmail, false);
      logger.warn('Invalid admin login attempt', { ip, email: submittedEmail });
      return NextResponse.json(
        { error: 'Incorrect admin email or password.' },
        { status: 401 }
      );
    }

    await safeClearFailedAttempts(ip);
    await safeRecordLoginAttempt(ip, submittedEmail, true);

    const token = await encrypt({ email: adminEmail, role: 'admin' });

    const response = NextResponse.json({ success: true });
    response.cookies.set('session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24,
    });

    logger.info('Admin logged in successfully', { ip });
    return response;
  } catch (error) {
    logger.error('Login error', error);
    return NextResponse.json(
      { error: 'Admin login is temporarily unavailable. Please try again shortly.' },
      { status: 500 }
    );
  }
}
