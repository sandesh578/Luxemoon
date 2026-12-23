import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import AdminCouponsClient from './AdminCouponsClient';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

interface SearchParams {
  page?: string;
  filter?: string;
  q?: string;
}

export default async function AdminCoupons({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page || '1', 10) || 1);
  const filter = (sp.filter || 'ALL').toUpperCase();
  const q = (sp.q || '').trim();
  const now = new Date();

  const where: Prisma.CouponWhereInput = {
    ...(filter === 'ACTIVE'
      ? {
          isActive: true,
          deletedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        }
      : filter === 'ARCHIVED'
        ? { deletedAt: { not: null } }
        : filter === 'EXPIRED'
          ? { expiresAt: { lt: now } }
          : {}),
    ...(q
      ? {
          AND: [
            {
              OR: [
                { code: { contains: q, mode: 'insensitive' } },
                { description: { contains: q, mode: 'insensitive' } },
              ],
            },
          ],
        }
      : {}),
  };

  const [totalCount, coupons, categories] = await Promise.all([
    prisma.coupon.count({ where }),
    prisma.coupon.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        _count: { select: { orders: true } },
      },
    }),
    prisma.category.findMany({
      where: { isActive: true, isArchived: false, deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return (
    <AdminCouponsClient
      coupons={coupons.map((c) => ({
        ...c,
        startsAt: c.startsAt?.toISOString() || null,
        expiresAt: c.expiresAt?.toISOString() || null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: c.deletedAt?.toISOString() || null,
      }))}
      categories={categories}
      filter={filter as 'ALL' | 'ACTIVE' | 'ARCHIVED' | 'EXPIRED'}
      q={q}
      page={page}
      totalPages={Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
      totalCount={totalCount}
    />
  );
}
