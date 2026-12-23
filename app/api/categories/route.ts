import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag, unstable_cache } from 'next/cache';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { verifyAdmin } from '@/lib/auth';
import { recordAdminAuditLog } from '@/lib/audit';
import { getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';

export const revalidate = 300;

const CreateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  slug: z.string().trim().min(1, 'Slug is required').max(120),
  image: z.string().trim().max(500).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
});

const getCachedPublicCategories = unstable_cache(
  async () =>
    prisma.category.findMany({
      where: { isActive: true, isArchived: false, deletedAt: null },
      orderBy: { name: 'asc' },
    }),
  ['api-categories-public-list'],
  { revalidate: 300, tags: ['categories'] }
);

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get('includeArchived') === '1';

    if (includeArchived) {
      await verifyAdmin();
      const categories = await prisma.category.findMany({
        orderBy: [{ isArchived: 'asc' }, { name: 'asc' }],
        include: {
          _count: { select: { products: true } },
        },
      });
      return NextResponse.json(categories, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const categories = await getCachedPublicCategories();
    return NextResponse.json(categories, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Failed to fetch categories' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    const session = await verifyAdmin();

    const body = await req.json().catch(() => ({}));
    const data = CreateCategorySchema.parse(body);

    const category = await prisma.category.create({
      data: {
        name: data.name,
        slug: data.slug,
        image: data.image ?? null,
        description: data.description ?? null,
      },
    });

    await recordAdminAuditLog({
      adminEmail: session.email,
      action: 'CATEGORY_CREATED',
      entityType: 'Category',
      entityId: category.id,
      details: { name: category.name, slug: category.slug },
      ipAddress: getClientIp(req),
    });

    revalidateTag('categories');
    revalidatePath('/shop');
    revalidatePath('/category/[slug]', 'page');
    return NextResponse.json(category);
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid category payload', details: error.errors },
        { status: 400 }
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json(
        { error: 'A category with this slug already exists.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: 'Failed to create category' }, { status: 500 });
  }
}
