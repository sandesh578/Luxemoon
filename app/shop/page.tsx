import { prisma } from '@/lib/prisma';
import { unstable_cache } from 'next/cache';
import { Suspense } from 'react';
import { getSiteConfig } from '@/lib/settings-server';
import {
  serializeStorefrontProduct,
  storefrontProductSelect,
  type StorefrontProductRecord,
  visibleStorefrontProductWhere,
} from '@/lib/storefront-products';
import { ShopClient } from './ShopClient';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 24;

function ShopSkeleton() {
  return (
    <div className="min-h-screen bg-[#FDFCFB] animate-pulse">
      <div className="bg-stone-900 py-16 px-4">
        <div className="max-w-7xl mx-auto flex flex-col items-center gap-4">
          <div className="h-10 w-64 bg-stone-700 rounded-lg" />
          <div className="h-4 w-80 bg-stone-800 rounded" />
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-12">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-3">
              <div className="aspect-[3/4] rounded-3xl bg-stone-100" />
              <div className="h-4 bg-stone-100 rounded w-3/4 mx-2" />
              <div className="h-4 bg-stone-100 rounded w-1/3 mx-2" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const getCachedDefaultShopPage = unstable_cache(
  async () => {
    const [config, productsRaw, totalCount, categories] = await Promise.all([
      getSiteConfig(),
      prisma.product.findMany({
        where: visibleStorefrontProductWhere,
        select: storefrontProductSelect as any,
        orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
        take: PAGE_SIZE,
      }) as unknown as Promise<StorefrontProductRecord[]>,
      prisma.product.count({ where: visibleStorefrontProductWhere }),
      prisma.category.findMany({
        where: { isActive: true, isArchived: false, deletedAt: null },
        select: { id: true, slug: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return {
      products: productsRaw.map((product) => serializeStorefrontProduct(product, config)),
      totalCount,
      categories,
      currencyCode: config.currencyCode,
    } as const;
  },
  ['shop-page-default-v3'],
  { tags: ['products', 'categories', 'config'], revalidate: 15 }
);

export default async function ShopPage() {
  const cached = await getCachedDefaultShopPage();
  const currencyCode = cached.currencyCode === 'NPR' ? 'NPR' : 'USD';

  return (
    <Suspense fallback={<ShopSkeleton />}>
      <ShopClient
        initialProducts={cached.products}
        categories={cached.categories}
        currencyCode={currencyCode}
        pageSize={PAGE_SIZE}
        initialTotalCount={cached.totalCount}
        initialTotalPages={Math.max(1, Math.ceil(cached.totalCount / PAGE_SIZE))}
      />
    </Suspense>
  );
}
