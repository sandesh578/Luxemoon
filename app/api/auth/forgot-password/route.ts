import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Resend } from 'resend';
import { encryptWithExpiration } from '@/lib/auth-edge';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { assertSameOrigin } from '@/lib/security';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function POST(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const ip = getClientIp(request);
    const limit = await checkAndRecordRateLimit({
      scope: 'forgot_password',
      key: ip,
      limit: 5,
      windowMs: 15 * 60_000,
      failClosed: true,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many reset requests. Please try again in 15 minutes.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || '').toLowerCase().trim();

    if (!email || !EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: 'Please provide a valid email address' }, { status: 400 });
    }

    const emailLimit = await checkAndRecordRateLimit({
      scope: 'forgot_password_email',
      key: email,
      limit: 3,
      windowMs: 15 * 60_000,
      failClosed: true,
    });
    if (!emailLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many reset requests for this email. Please wait 15 minutes.' },
        { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSeconds) } }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ success: true });
    }

    const resendKey = process.env.RESEND_API_KEY;
    if (!resendKey) {
      return NextResponse.json({ success: true });
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.luxemoonbeauty.com';
    const resetToken = await encryptWithExpiration(
      {
        type: 'password_reset',
        userId: user.id,
        email: user.email,
        issuedAtMs: Date.now(),
      },
      '15m'
    );
    const resetUrl = `${siteUrl}/login?reset=${encodeURIComponent(resetToken)}`;
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'no-reply@luxemoonbeauty.com';

    const resend = new Resend(resendKey);
    const { error } = await resend.emails.send({
      from: `Luxe Moon <${fromEmail}>`,
      to: [user.email],
      subject: 'Reset your Luxe Moon password',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;">
          <h2 style="margin:0 0 12px;color:#1c1917;">Password reset request</h2>
          <p style="margin:0 0 12px;color:#44403c;">Hi ${escapeHtml(user.name)},</p>
          <p style="margin:0 0 18px;color:#44403c;">We received a request to reset your password. Use the button below to continue.</p>
          <p style="margin:0 0 20px;">
            <a href="${escapeHtml(resetUrl)}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#1c1917;color:#fff;text-decoration:none;font-weight:600;">Reset Password</a>
          </p>
          <p style="margin:0;color:#78716c;font-size:13px;">If you did not request this, you can safely ignore this email.</p>
        </div>
      `,
    });
    if (error) {
      logger.warn('Password reset email delivery failed', { userId: user.id, error: error.message });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: true });
  }
}
