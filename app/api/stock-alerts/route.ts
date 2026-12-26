import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { isValidNepalMobile, normalizeNepalPhone } from '@/lib/nepal-validation';
import { assertSameOrigin } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const StockAlertSchema = z.object({
  productId: z.string().min(1),
  contact: z.string().min(5).max(150),
});

export async function POST(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    const ip = getClientIp(req);
    const limit = await checkAndRecordRateLimit({
      scope: 'stock_alert',
      key: ip,
      limit: 10,
      windowMs: 60 * 60_000,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Too many requests. Please try later.' }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const parsed = StockAlertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please enter a valid email address or Nepal mobile number.' },
        { status: 400 }
      );
    }

    const contact = parsed.data.contact.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
    const normalizedPhone = isEmail ? '' : normalizeNepalPhone(contact);
    const isPhone = !isEmail && isValidNepalMobile(normalizedPhone);

    if (!isEmail && !isPhone) {
      return NextResponse.json(
        { error: 'Enter a valid email (e.g. you@example.com) or Nepal mobile (98XXXXXXXX).' },
        { status: 400 }
      );
    }

    const product = await prisma.product.findFirst({
      where: {
        id: parsed.data.productId,
        isActive: true,
        isArchived: false,
        isDraft: false,
        isDeleted: false,
      },
      select: { id: true },
    });
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const normalizedEmail = isEmail ? contact.toLowerCase() : null;
    const contactPhone = isPhone ? normalizedPhone : null;

    const existingAlert = await prisma.stockAlert.findFirst({
      where: {
        productId: product.id,
        notifiedAt: null,
        ...(normalizedEmail ? { email: normalizedEmail } : { phone: contactPhone }),
      },
      select: { id: true },
    });

    if (existingAlert) {
      return NextResponse.json({ success: true, id: existingAlert.id, duplicate: true }, { status: 200 });
    }

    const alert = await prisma.stockAlert.create({
      data: {
        productId: product.id,
        email: normalizedEmail,
        phone: contactPhone,
      },
      select: { id: true, productId: true, createdAt: true },
    });

    return NextResponse.json({ success: true, id: alert.id }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Could not save notification request' }, { status: 500 });
  }
}
