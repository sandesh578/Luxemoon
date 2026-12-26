import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { setUserSession } from '@/lib/auth';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { isValidNepalMobile, normalizeNepalPhone } from '@/lib/nepal-validation';
import { assertSameOrigin } from '@/lib/security';

const RegisterSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').max(150),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  phone: z.string().trim().max(24).optional().nullable(),
});

export async function POST(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const ip = getClientIp(request);
    const limit = await checkAndRecordRateLimit({
      scope: 'user_register',
      key: ip,
      limit: 10,
      windowMs: 60 * 60_000,
      failClosed: true,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many accounts created from this network. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid registration fields' },
        { status: 400 }
      );
    }

    let normalizedPhone: string | null = null;
    if (parsed.data.phone && parsed.data.phone.trim().length > 0) {
      const candidate = normalizeNepalPhone(parsed.data.phone);
      if (!isValidNepalMobile(candidate)) {
        return NextResponse.json(
          { error: 'Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX).' },
          { status: 400 }
        );
      }
      normalizedPhone = candidate;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      return NextResponse.json({ error: 'An account with this email already exists' }, { status: 409 });
    }

    const hashedPassword = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: normalizedEmail,
        phone: normalizedPhone,
        password: hashedPassword,
      },
    });

    await setUserSession({ id: user.id, email: user.email, name: user.name });

    return NextResponse.json({
      success: true,
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'An account with this email already exists' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Registration failed. Please try again.' }, { status: 500 });
  }
}
