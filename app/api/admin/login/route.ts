import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { encrypt } from '@/lib/auth-edge';
import { validateServerEnv } from '@/lib/env';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';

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

async function safeCountRecentFailedAttempts(ip: string): Promise<number | null> {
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
    return null;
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
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    const { adminEmail, adminPass } = getAdminCredentials();
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      return NextResponse.json({ error: 'Invalid login payload.' }, { status: 400 });
    }
    const { email, password } = rawBody as { email?: unknown; password?: unknown };
    const ip = getClientIp(req);

    const submittedEmail = typeof email === 'string' ? email.trim() : '';
    const submittedPassword = typeof password === 'string' ? password : '';

    // Atomic transactional check+record avoids concurrent brute-force TOCTOU races and fails closed on DB errors
    const authResult = await prisma
      .$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`admin_login:${ip}`}))`;
        const recentFailed = await tx.loginAttempt.count({
          where: {
            ip,
            success: false,
            createdAt: { gt: new Date(Date.now() - 60 * 1000) },
          },
        });
        if (recentFailed >= 5) {
          return { status: 'rate_limited' as const };
        }

        const isValid =
          constantTimeEquals(submittedEmail.toLowerCase(), adminEmail.toLowerCase()) &&
          constantTimeEquals(submittedPassword, adminPass);

        if (!isValid) {
          await tx.loginAttempt.create({
            data: { ip, email: submittedEmail.substring(0, 50), success: false },
          });
          return { status: 'invalid' as const };
        }

        await tx.loginAttempt.deleteMany({
          where: { ip, success: false },
        });
        await tx.loginAttempt.create({
          data: { ip, email: submittedEmail.substring(0, 50), success: true },
        });
        return { status: 'valid' as const };
      })
      .catch(async (error) => {
        logger.error('Admin login transactional guard failed', error);
        const fallbackCheck = await safeCountRecentFailedAttempts(ip);
        if (fallbackCheck === null) {
          return { status: 'unavailable' as const };
        }
        return { status: 'unavailable' as const };
      });

    if (authResult.status === 'unavailable') {
      return NextResponse.json(
        { error: 'Admin login is temporarily unavailable. Please try again shortly.' },
        { status: 503 }
      );
    }

    if (authResult.status === 'rate_limited') {
      logger.warn('Admin login rate limit exceeded', { ip });
      return NextResponse.json(
        { error: 'Too many failed login attempts. Please wait 1 minute.' },
        { status: 429 }
      );
    }

    if (authResult.status === 'invalid') {
      logger.warn('Invalid admin login attempt', { ip });
      return NextResponse.json(
        { error: 'Incorrect admin email or password.' },
        { status: 401 }
      );
    }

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
