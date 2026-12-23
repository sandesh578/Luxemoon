import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getUserSession, setUserSession } from '@/lib/auth';
import { isValidNepalMobile, normalizeNepalPhone } from '@/lib/nepal-validation';
import { assertSameOrigin } from '@/lib/security';

const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  phone: z.string().trim().max(24).optional().nullable(),
});

export async function GET() {
  try {
    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true, phone: true, createdAt: true },
    });

    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    return NextResponse.json(user);
  } catch {
    return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const originErr = assertSameOrigin(request);
    if (originErr) return originErr;

    const session = await getUserSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid profile update' },
        { status: 400 }
      );
    }

    let phoneUpdate: { phone?: string | null } = {};
    if (parsed.data.phone !== undefined) {
      if (parsed.data.phone && parsed.data.phone.trim().length > 0) {
        const candidate = normalizeNepalPhone(parsed.data.phone);
        if (!isValidNepalMobile(candidate)) {
          return NextResponse.json(
            { error: 'Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX).' },
            { status: 400 }
          );
        }
        phoneUpdate = { phone: candidate };
      } else {
        phoneUpdate = { phone: null };
      }
    }

    const user = await prisma.user.update({
      where: { id: session.userId },
      data: {
        ...(parsed.data.name !== undefined && { name: parsed.data.name }),
        ...phoneUpdate,
      },
      select: { id: true, name: true, email: true, phone: true },
    });

    await setUserSession({ id: user.id, email: user.email, name: user.name });
    return NextResponse.json(user);
  } catch {
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}
