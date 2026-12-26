import type { NextRequest } from 'next/server';
import { prisma } from './prisma';
import { logger } from './logger';

function isPrivateOrLoopbackIp(ip: string): boolean {
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
  );
}

function isValidIpLiteral(value: string): boolean {
  return /^[\da-fA-F:.]{3,45}$/.test(value);
}

/**
 * Extract the best available client IP address from request headers without trusting
 * client-prependable leftmost X-Forwarded-For values behind CloudFront / ALB.
 */
export function getClientIp(req: NextRequest | Request): string {
  const cfViewer = req.headers.get('cloudfront-viewer-address')?.trim();
  if (cfViewer) {
    // CloudFront sends IPv4:port or [IPv6]:port and overwrites client-supplied headers at the edge
    const host = cfViewer.startsWith('[')
      ? cfViewer.slice(1, cfViewer.indexOf(']') > 0 ? cfViewer.indexOf(']') : undefined)
      : cfViewer.replace(/:\d+$/, '');
    if (host && isValidIpLiteral(host)) return host.slice(0, 64);
  }

  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const hops = forwardedFor
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0 && isValidIpLiteral(part));
    if (hops.length > 0) {
      // Pick the rightmost non-private hop (appended by edge proxy), falling back to rightmost
      const externalRightmost = [...hops].reverse().find((ip) => !isPrivateOrLoopbackIp(ip));
      return (externalRightmost || hops[hops.length - 1]).slice(0, 64);
    }
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp && isValidIpLiteral(realIp)) return realIp.slice(0, 64);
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
    const result = await prisma.$transaction(async (tx) => {
      // Single-RTT atomic lock + window aggregate via materialized CTE
      const statsRows = await tx.$queryRaw<
        Array<{ cnt: number; oldest: Date | null }>
      >`
        WITH lock_guard AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(hashtext(${bucketKey})) AS acquired
        )
        SELECT
          COUNT(la."id")::int AS cnt,
          MIN(la."createdAt") AS oldest
        FROM lock_guard
        LEFT JOIN "LoginAttempt" la
          ON la."ip" = ${bucketKey}
         AND la."createdAt" >= (${windowStart} AT TIME ZONE 'UTC')
      `;

      const recentCount = statsRows[0]?.cnt ?? 0;
      const oldest = statsRows[0]?.oldest ?? null;

      if (recentCount >= options.limit) {
        const resetMs = oldest
          ? Math.max(1000, new Date(oldest).getTime() + options.windowMs - Date.now())
          : options.windowMs;
        return {
          allowed: false as const,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(resetMs / 1000)),
        };
      }

      await tx.loginAttempt.create({
        data: {
          ip: bucketKey,
          email: options.scope,
          success: true,
        },
      });

      return {
        allowed: true as const,
        remaining: Math.max(0, options.limit - recentCount - 1),
        retryAfterSeconds: 0,
      };
    });

    // Probabilistic cleanup of expired rate-limit entries (>24h old) to prevent unbounded table growth
    if (result.allowed && Math.random() < 0.02) {
      prisma.loginAttempt
        .deleteMany({
          where: {
            ip: { startsWith: 'rl:' },
            createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          },
        })
        .catch(() => {});
    }

    return result;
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
