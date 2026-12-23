import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import AdminTransformationsClient from './AdminTransformationsClient';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 18;

export default async function AdminTransformations({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string }>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page || '1', 10) || 1);
  const q = (sp.q || '').trim();

  const where: Prisma.TransformationWhereInput = q
    ? {
        OR: [
          { caption: { contains: q, mode: 'insensitive' } },
          { product: { name: { contains: q, mode: 'insensitive' } } },
        ],
      }
    : {};

  const [totalCount, transformations] = await Promise.all([
    prisma.transformation.count({ where }),
    prisma.transformation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { product: { select: { name: true } } },
    }),
  ]);

  return (
    <AdminTransformationsClient
      transformations={transformations.map((t) => ({
        ...t,
        createdAt: t.createdAt.toISOString(),
      }))}
      page={page}
      totalPages={Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
      totalCount={totalCount}
      q={q}
    />
  );
}
