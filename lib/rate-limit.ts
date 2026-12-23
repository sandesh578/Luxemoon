import type { NextRequest } from 'next/server';
import { prisma } from './prisma';
import { logger } from './logger';

/**
 * Extract the best available client IP address from request headers.
 */
export function getClientIp(req: NextRequest | Request): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

interface RateLimitOptions {
  scope: string;
  key: string;
  limit: number;
  windowMs: number;
  /** If true, errors block the request rather than allowing it through. */
  failClosed?: boolean;
}

/**
 * PostgreSQL-backed sliding-window rate limiter using LoginAttempt as an indexed event bucket.
 * Works consistently across AWS Amplify / Lambda instances without requiring external Redis.
 */
export async function checkAndRecordRateLimit(options: RateLimitOptions): Promise<{
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}> {
  const bucketKey = `rl:${options.scope}:${options.key}`.slice(0, 180);
  const windowStart = new Date(Date.now() - options.windowMs);

  try {
    const recentCount = await prisma.loginAttempt.count({
      where: {
        ip: bucketKey,
        createdAt: { gte: windowStart },
      },
    });

    if (recentCount >= options.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(options.windowMs / 1000)),
      };
    }

    await prisma.loginAttempt.create({
      data: {
        ip: bucketKey,
        email: options.scope,
        success: true,
      },
    });

    // Probabilistic cleanup of expired rate-limit entries (>24h old) to prevent unbounded table growth
    if (Math.random() < 0.02) {
      prisma.loginAttempt
        .deleteMany({
          where: {
            ip: { startsWith: 'rl:' },
            createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          },
        })
        .catch(() => {});
    }

    return {
      allowed: true,
      remaining: Math.max(0, options.limit - recentCount - 1),
      retryAfterSeconds: 0,
    };
  } catch (error) {
    logger.warn('Rate-limit storage check failed', { scope: options.scope, error: String(error) });
    if (options.failClosed) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(options.windowMs / 1000)),
      };
    }
    return {
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 0,
    };
  }
}
