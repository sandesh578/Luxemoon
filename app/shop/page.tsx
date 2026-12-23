import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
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

export const revalidate = 60;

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
  ['shop-page-default-v2'],
  { tags: ['products', 'categories', 'config'], revalidate: 120 }
);

interface ShopSearchParams {
  page?: string;
  q?: string;
  filter?: string;
  sort?: string;
  inStock?: string;
  minPrice?: string;
  maxPrice?: string;
}

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<ShopSearchParams>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page || '1', 10) || 1);
  const q = (sp.q || '').trim();
  const filter = (sp.filter || '').trim();
  const sort = (sp.sort || '').trim();
  const inStock = sp.inStock === '1';
  const minPrice = sp.minPrice ? Number(sp.minPrice) : 0;
  const maxPrice = sp.maxPrice ? Number(sp.maxPrice) : 0;

  const isDefaultFirstPage =
    page === 1 && !q && !filter && !sort && !inStock && !minPrice && !maxPrice;

  if (isDefaultFirstPage) {
    const cached = await getCachedDefaultShopPage();
    const currencyCode = cached.currencyCode === 'NPR' ? 'NPR' : 'USD';
    return (
      <Suspense fallback={<ShopSkeleton />}>
        <ShopClient
          products={cached.products}
          categories={cached.categories}
          currencyCode={currencyCode}
          page={1}
          pageSize={PAGE_SIZE}
          totalCount={cached.totalCount}
          totalPages={Math.max(1, Math.ceil(cached.totalCount / PAGE_SIZE))}
        />
      </Suspense>
    );
  }

  const where: Prisma.ProductWhereInput = {
    ...visibleStorefrontProductWhere,
    ...(filter === 'featured' ? { isFeatured: true } : {}),
    ...(filter === 'new' ? { isNew: true } : {}),
    ...(filter === 'bestsellers' ? { isBestSeller: true } : {}),
    ...(inStock ? { stock: { gt: 0 } } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { slug: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
            { tags: { has: q.toLowerCase() } },
          ],
        }
      : {}),
  };

  if ((Number.isFinite(minPrice) && minPrice > 0) || (Number.isFinite(maxPrice) && maxPrice > 0)) {
    where.priceInside = {
      ...(Number.isFinite(minPrice) && minPrice > 0 ? { gte: minPrice } : {}),
      ...(Number.isFinite(maxPrice) && maxPrice > 0 ? { lte: maxPrice } : {}),
    };
  }

  let orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ isFeatured: 'desc' }, { createdAt: 'desc' }];
  if (sort === 'bestselling') {
    orderBy = [{ totalOrdersCount: 'desc' }, { createdAt: 'desc' }];
  } else if (sort === 'price_asc') {
    orderBy = [{ priceInside: 'asc' }, { createdAt: 'desc' }];
  } else if (sort === 'price_desc') {
    orderBy = [{ priceInside: 'desc' }, { createdAt: 'desc' }];
  } else if (sort === 'newest') {
    orderBy = [{ createdAt: 'desc' }];
  } else if (filter === 'bestsellers') {
    orderBy = [{ totalOrdersCount: 'desc' }, { createdAt: 'desc' }];
  }

  const [config, productsRaw, totalCount, categories] = await Promise.all([
    getSiteConfig(),
    prisma.product.findMany({
      where,
      select: storefrontProductSelect as any,
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }) as unknown as Promise<StorefrontProductRecord[]>,
    prisma.product.count({ where }),
    prisma.category.findMany({
      where: { isActive: true, isArchived: false, deletedAt: null },
      select: { id: true, slug: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const currencyCode = config.currencyCode === 'NPR' ? 'NPR' : 'USD';
  const products = productsRaw.map((product) => serializeStorefrontProduct(product, config));

  return (
    <Suspense fallback={<ShopSkeleton />}>
      <ShopClient
        products={products}
        categories={categories}
        currencyCode={currencyCode}
        page={page}
        pageSize={PAGE_SIZE}
        totalCount={totalCount}
        totalPages={Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
      />
    </Suspense>
  );
}
