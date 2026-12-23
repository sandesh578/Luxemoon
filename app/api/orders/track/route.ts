import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { decimalToNumber } from '@/lib/decimal';
import { normalizeNepalPhone } from '@/lib/nepal-validation';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ip = getClientIp(req);
    const limit = await checkAndRecordRateLimit({
      scope: 'order_track',
      key: ip,
      limit: 30,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many tracking requests. Please wait a minute.' },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(req.url);
    const rawOrderId = (searchParams.get('orderId') || '').trim().replace(/^#/, '');
    const rawPhone = (searchParams.get('phone') || '').trim();

    if (!rawOrderId || rawOrderId.length < 6 || !rawPhone) {
      return NextResponse.json(
        { error: 'Both Order Reference (full ID or last 8 chars) and Phone are required.' },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeNepalPhone(rawPhone);
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const suffix = rawOrderId.toLowerCase();

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id: rawOrderId }, { id: { endsWith: suffix, mode: 'insensitive' } }],
        phone: { in: [normalizedPhone, rawPhone, phoneDigits] },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        paymentMethod: true,
        paymentReceived: true,
        paymentVerificationStatus: true,
        paymentReference: true,
        courierName: true,
        trackingNumber: true,
        rejectionReason: true,
        returnReason: true,
        isInsideValley: true,
        province: true,
        district: true,
        subtotal: true,
        deliveryFee: true,
        taxAmount: true,
        couponDiscount: true,
        total: true,
        createdAt: true,
        updatedAt: true,
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            variantLabel: true,
            product: { select: { name: true, slug: true, images: true } },
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { error: 'No matching order found for that reference and phone number.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...order,
      subtotal: decimalToNumber(order.subtotal),
      deliveryFee: decimalToNumber(order.deliveryFee),
      taxAmount: decimalToNumber(order.taxAmount),
      couponDiscount: order.couponDiscount ? decimalToNumber(order.couponDiscount) : null,
      total: decimalToNumber(order.total),
      items: order.items.map((item) => ({
        ...item,
        price: decimalToNumber(item.price),
      })),
    });
  } catch {
    return NextResponse.json({ error: 'Unable to track order right now.' }, { status: 500 });
  }
}
