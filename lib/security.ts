import { NextResponse } from 'next/server';

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Verify that browser state-changing requests originate from the application's own host.
 * Requests without Origin/Referer (e.g. direct server-to-server or automated CLI callers)
 * are allowed, while mismatched or null Origins (cross-site forms, fetch, sandboxed frames)
 * are blocked with 403 Forbidden.
 */
export function assertSameOrigin(req: Request): NextResponse | null {
  const originHeader = req.headers.get('origin')?.trim();
  const refererHeader = req.headers.get('referer')?.trim();

  if (!originHeader && !refererHeader) {
    return null;
  }

  if (originHeader === 'null') {
    return NextResponse.json({ error: 'Cross-origin request forbidden' }, { status: 403 });
  }

  const allowedHosts = new Set<string>();
  const requestHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (requestHost) {
    for (const part of requestHost.split(',')) {
      const normalized = part.trim().toLowerCase();
      if (normalized) allowedHosts.add(normalized);
    }
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      allowedHosts.add(new URL(siteUrl).host.toLowerCase());
    } catch {
      // Ignore malformed env URL
    }
  }

  if (allowedHosts.size === 0) {
    return null;
  }

  const candidate = originHeader || refererHeader;
  if (!candidate) return null;

  try {
    const candidateHost = new URL(candidate).host.toLowerCase();
    if (!allowedHosts.has(candidateHost)) {
      return NextResponse.json({ error: 'Cross-origin request forbidden' }, { status: 403 });
    }
    return null;
  } catch {
    return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  }
}

/**
 * Validate admin-supplied href URLs (social profiles, hero CTA links) so javascript:/data:
 * URIs can never be rendered into href attributes.
 */
export function sanitizeExternalHref(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return SAFE_URL_PROTOCOLS.has(parsed.protocol) ? trimmed : null;
  } catch {
    return null;
  }
}

export function maskEmail(email?: string | null): string {
  if (!email) return '';
  const at = email.indexOf('@');
  if (at <= 1) return '***';
  return `${email.slice(0, 2)}***${email.slice(at)}`;
}

export function maskPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}
