import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getUserSession } from '@/lib/auth';
import { isValidNepalMobile, normalizeNepalPhone } from '@/lib/nepal-validation';
import { isValidRegionArea } from '@/lib/region-data';
import { assertSameOrigin } from '@/lib/security';

const AddressBodySchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(24),
  province: z.string().trim().min(1).max(80),
  district: z.string().trim().min(1).max(80),
  city: z.string().trim().min(1).max(100),
  address: z.string().trim().min(3).max(250),
  landmark: z.string().trim().max(150).optional().nullable(),
  isDefault: z.boolean().optional(),
});

const AddressUpdateSchema = AddressBodySchema.partial().extend({
  id: z.string().trim().min(1),
});

export async function GET() {
  try {
    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const addresses = await prisma.address.findMany({
      where: { userId: session.userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });

    return NextResponse.json(addresses);
  } catch {
    return NextResponse.json({ error: 'Failed to fetch addresses' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const parsed = AddressBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'All required fields must be filled' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const normalizedPhone = normalizeNepalPhone(d.phone);
    if (!isValidNepalMobile(normalizedPhone)) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX).' },
        { status: 400 }
      );
    }
    if (!isValidRegionArea(d.province, d.district)) {
      return NextResponse.json(
        { error: 'Selected district does not match the selected province.' },
        { status: 400 }
      );
    }

    const newAddress = await prisma.$transaction(async (tx) => {
      const existingCount = await tx.address.count({ where: { userId: session.userId } });
      if (existingCount >= 20) {
        throw new Error('MAX_ADDRESSES');
      }

      const makeDefault = Boolean(d.isDefault) || existingCount === 0;
      if (makeDefault) {
        await tx.address.updateMany({
          where: { userId: session.userId, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.address.create({
        data: {
          userId: session.userId,
          fullName: d.fullName,
          phone: normalizedPhone,
          province: d.province,
          district: d.district,
          city: d.city,
          address: d.address,
          landmark: d.landmark && d.landmark.length > 0 ? d.landmark : null,
          isDefault: makeDefault,
        },
      });
    });

    return NextResponse.json(newAddress);
  } catch (error) {
    if (error instanceof Error && error.message === 'MAX_ADDRESSES') {
      return NextResponse.json({ error: 'Maximum of 20 saved addresses allowed.' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Failed to create address' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const parsed = AddressUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid address payload' },
        { status: 400 }
      );
    }

    const { id, isDefault, ...rest } = parsed.data;

    const existing = await prisma.address.findFirst({
      where: { id, userId: session.userId },
    });
    if (!existing) return NextResponse.json({ error: 'Address not found' }, { status: 404 });

    let nextPhone: string | undefined;
    if (rest.phone !== undefined) {
      nextPhone = normalizeNepalPhone(rest.phone);
      if (!isValidNepalMobile(nextPhone)) {
        return NextResponse.json(
          { error: 'Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX).' },
          { status: 400 }
        );
      }
    }

    const nextProvince = rest.province ?? existing.province;
    const nextDistrict = rest.district ?? existing.district;
    if ((rest.province !== undefined || rest.district !== undefined) && !isValidRegionArea(nextProvince, nextDistrict)) {
      return NextResponse.json(
        { error: 'Selected district does not match the selected province.' },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (isDefault && !existing.isDefault) {
        await tx.address.updateMany({
          where: { userId: session.userId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const saved = await tx.address.update({
        where: { id },
        data: {
          ...(rest.fullName !== undefined && { fullName: rest.fullName }),
          ...(nextPhone !== undefined && { phone: nextPhone }),
          ...(rest.province !== undefined && { province: rest.province }),
          ...(rest.district !== undefined && { district: rest.district }),
          ...(rest.city !== undefined && { city: rest.city }),
          ...(rest.address !== undefined && { address: rest.address }),
          ...(rest.landmark !== undefined && {
            landmark: rest.landmark && rest.landmark.length > 0 ? rest.landmark : null,
          }),
          ...(isDefault !== undefined && { isDefault }),
        },
      });

      if (isDefault === false && existing.isDefault) {
        const replacement = await tx.address.findFirst({
          where: { userId: session.userId, id: { not: id } },
          orderBy: { createdAt: 'desc' },
        });
        if (replacement) {
          await tx.address.update({
            where: { id: replacement.id },
            data: { isDefault: true },
          });
        }
      }

      return saved;
    });

    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: 'Failed to update address' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Address ID is required' }, { status: 400 });

    const existing = await prisma.address.findFirst({
      where: { id, userId: session.userId },
    });
    if (!existing) return NextResponse.json({ error: 'Address not found' }, { status: 404 });

    await prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id } });

      if (existing.isDefault) {
        const nextDefault = await tx.address.findFirst({
          where: { userId: session.userId },
          orderBy: { createdAt: 'desc' },
        });
        if (nextDefault) {
          await tx.address.update({
            where: { id: nextDefault.id },
            data: { isDefault: true },
          });
        }
      }
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Failed to delete address' }, { status: 500 });
  }
}
