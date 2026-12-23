import { prisma } from '@/lib/prisma';
import AdminReviewsClient from './AdminReviewsClient';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AdminReviews({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; filter?: string; page?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const search = (params.search || '').trim();
  const filter = (params.filter || 'ALL') as 'ALL' | 'PENDING' | 'HIDDEN';
  const rawPage = Number.parseInt(params.page || '1', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = 20;

  const where: any = {};
  if (filter === 'PENDING') where.approved = false;
  if (filter === 'HIDDEN') where.isHidden = true;
  if (search) {
    where.OR = [
      { userName: { contains: search, mode: 'insensitive' } },
      { comment: { contains: search, mode: 'insensitive' } },
      { product: { name: { contains: search, mode: 'insensitive' } } },
    ];
  }

  const [reviews, totalFiltered, totalAll, pendingCount, hiddenCount] = await Promise.all([
    prisma.review.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { product: { select: { id: true, name: true } } },
    }),
    prisma.review.count({ where }),
    prisma.review.count(),
    prisma.review.count({ where: { approved: false } }),
    prisma.review.count({ where: { isHidden: true } }),
  ]);

  const serialized = reviews.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <AdminReviewsClient
      reviews={serialized}
      totalFiltered={totalFiltered}
      page={page}
      pageSize={pageSize}
      currentFilter={filter}
      currentSearch={search}
      counts={{
        all: totalAll,
        pending: pendingCount,
        hidden: hiddenCount,
      }}
    />
  );
}
