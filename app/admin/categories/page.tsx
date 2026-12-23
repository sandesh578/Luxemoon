import { prisma } from '@/lib/prisma';
import { requireAdminPage } from '@/lib/auth';
import CategoriesClient from './CategoriesClient';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  await requireAdminPage();

  const categories = await prisma.category.findMany({
    orderBy: [{ isArchived: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      slug: true,
      image: true,
      description: true,
      isActive: true,
      isArchived: true,
      _count: { select: { products: true } },
    },
  });

  return <CategoriesClient initialCategories={categories} />;
}
