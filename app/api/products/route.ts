import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { decimalToNumber, decimalToNumberOrNull } from '@/lib/decimal';
import { logger } from '@/lib/logger';
import { getSession } from '@/lib/auth';
import { getSiteConfig } from '@/lib/settings-server';
import { serializeStorefrontProduct, type StorefrontProductRecord } from '@/lib/storefront-products';

export const runtime = 'nodejs';

const getCachedDefaultProducts = unstable_cache(
  async () =>
    prisma.product.findMany({
      where: {
        isActive: true,
        isArchived: false,
        isDraft: false,
        isDeleted: false,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        priceInside: true,
        priceOutside: true,
        originalPrice: true,
        stock: true,
        images: true,
        isFeatured: true,
        isNew: true,
        isBestSeller: true,
      },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      take: 60,
    }),
  ['api-products-list-v2'],
  { revalidate: 300, tags: ['products'] }
);

function buildProductSearchClauses(q: string): Prisma.ProductWhereInput[] {
  const tokens = q.split(/\s+/).filter(Boolean).slice(0, 4);
  return tokens.map((token) => ({
    OR: [
      { name: { contains: token, mode: 'insensitive' } },
      { slug: { contains: token, mode: 'insensitive' } },
      { sku: { contains: token, mode: 'insensitive' } },
      { description: { contains: token, mode: 'insensitive' } },
      { tags: { has: token.toLowerCase() } },
    ],
  }));
}

export async function GET(req: Request) {
  const startedAt = Date.now();
  try {
    const { searchParams } = new URL(req.url);
    const suggest = searchParams.get('suggest') === '1';
    const idsParam = (searchParams.get('ids') || '').trim();
    const hasFilterParams =
      searchParams.has('category') ||
      searchParams.has('filter') ||
      searchParams.has('sort') ||
      searchParams.has('inStock') ||
      searchParams.has('minPrice') ||
      searchParams.has('maxPrice') ||
      idsParam.length > 0;
    const paginated =
      searchParams.get('paginated') === '1' ||
      searchParams.has('page') ||
      searchParams.has('q') ||
      hasFilterParams;
    const includeAll = searchParams.get('includeAll') === '1';

    if (includeAll) {
      const admin = await getSession();
      if (!admin) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    // Fast lightweight autocomplete suggestions
    if (suggest) {
      const q = (searchParams.get('q') || '').trim();
      if (q.length < 1) {
        return NextResponse.json({ suggestions: [] });
      }
      const matches = await prisma.product.findMany({
        where: {
          isActive: true,
          isArchived: false,
          isDraft: false,
          isDeleted: false,
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { slug: { contains: q, mode: 'insensitive' } },
            { tags: { has: q.toLowerCase() } },
          ],
        },
        select: {
          id: true,
          name: true,
          slug: true,
          priceInside: true,
          priceOutside: true,
          images: true,
          stock: true,
        },
        orderBy: [{ totalOrdersCount: 'desc' }, { isFeatured: 'desc' }],
        take: 8,
      });

      return NextResponse.json(
        {
          suggestions: matches.map((p) => ({
            ...p,
            priceInside: decimalToNumber(p.priceInside),
            priceOutside: decimalToNumber(p.priceOutside),
          })),
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
          },
        }
      );
    }

    if (!paginated && !includeAll) {
      const products = await getCachedDefaultProducts();
      const payload = products.map((product) => ({
        ...product,
        priceInside: decimalToNumber(product.priceInside),
        priceOutside: decimalToNumber(product.priceOutside),
        originalPrice: decimalToNumberOrNull(product.originalPrice),
      }));

      logger.info('api.products.success', { durationMs: Date.now() - startedAt, count: products.length });
      return NextResponse.json(payload, {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      });
    }

    // Paginated DB search & filtering (supports 10,000+ products smoothly)
    const page = Math.min(1000, Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1));
    const pageSize = Math.min(60, Math.max(1, Number.parseInt(searchParams.get('pageSize') || '24', 10) || 24));
    const q = (searchParams.get('q') || '').trim().slice(0, 120);
    const category = (searchParams.get('category') || '').trim();
    const filter = (searchParams.get('filter') || '').trim();
    const sort = (searchParams.get('sort') || '').trim();
    const inStock = searchParams.get('inStock') === '1';
    const minPrice = Number(searchParams.get('minPrice'));
    const maxPrice = Number(searchParams.get('maxPrice'));

    const where: Prisma.ProductWhereInput = includeAll
      ? { isDeleted: false, isArchived: false }
      : {
          isActive: true,
          isArchived: false,
          isDraft: false,
          isDeleted: false,
        };

    if (q) {
      const searchClauses = buildProductSearchClauses(q);
      where.AND = Array.isArray(where.AND) ? [...where.AND, ...searchClauses] : searchClauses;
    }

    if (idsParam) {
      const ids = idsParam.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 100);
      where.id = { in: ids };
    }

    if (category && category !== 'ALL') {
      const categoryClause: Prisma.ProductWhereInput = {
        OR: [{ categoryId: category }, { category: { slug: category } }],
      };
      where.AND = Array.isArray(where.AND) ? [...where.AND, categoryClause] : [categoryClause];
    }

    if (filter === 'featured') where.isFeatured = true;
    else if (filter === 'new') where.isNew = true;
    else if (filter === 'bestsellers') where.isBestSeller = true;

    if (inStock) {
      where.stock = { gt: 0 };
    }

    const hasMin = Number.isFinite(minPrice) && minPrice > 0 && minPrice <= 10_000_000;
    const hasMax = Number.isFinite(maxPrice) && maxPrice > 0 && maxPrice <= 10_000_000;
    if (hasMin && hasMax) {
      const low = Math.min(minPrice, maxPrice);
      const high = Math.max(minPrice, maxPrice);
      where.priceInside = { ...(where.priceInside as object), gte: low, lte: high };
    } else if (hasMin) {
      where.priceInside = { ...(where.priceInside as object), gte: minPrice };
    } else if (hasMax) {
      where.priceInside = { ...(where.priceInside as object), lte: maxPrice };
    }

    let orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ isFeatured: 'desc' }, { createdAt: 'desc' }];
    if (sort === 'newest') orderBy = [{ createdAt: 'desc' }];
    else if (sort === 'price_asc') orderBy = [{ priceInside: 'asc' }, { createdAt: 'desc' }];
    else if (sort === 'price_desc') orderBy = [{ priceInside: 'desc' }, { createdAt: 'desc' }];
    else if (sort === 'bestselling' || (!sort && filter === 'bestsellers')) {
      orderBy = [{ totalOrdersCount: 'desc' }, { createdAt: 'desc' }];
    } else if (sort === 'featured') orderBy = [{ isFeatured: 'desc' }, { createdAt: 'desc' }];

    const [totalCount, rows, config] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          slug: true,
          sku: true,
          priceInside: true,
          priceOutside: true,
          originalPrice: true,
          stock: true,
          images: true,
          isFeatured: true,
          isNew: true,
          isBestSeller: true,
          discountPercent: true,
          discountFixed: true,
          discountStart: true,
          discountEnd: true,
          totalOrdersCount: true,
          createdAt: true,
          ...(idsParam ? { variants: true } : {}),
          category: { select: { id: true, name: true, slug: true } },
        },
      }),
      includeAll ? Promise.resolve(null) : getSiteConfig(),
    ]);

    return NextResponse.json(
      {
        products: rows.map((p) => {
          if (config) {
            const serialized = serializeStorefrontProduct(p as unknown as StorefrontProductRecord, config);
            return {
              ...serialized,
              sku: p.sku,
              category: p.category,
            };
          }
          return {
            ...p,
            priceInside: decimalToNumber(p.priceInside),
            priceOutside: decimalToNumber(p.priceOutside),
            originalPrice: decimalToNumberOrNull(p.originalPrice),
          };
        }),
        totalCount,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
      },
      {
        headers: {
          'Cache-Control': includeAll
            ? 'private, no-store'
            : 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );
  } catch (error) {
    logger.error('api.products.failed', error, { durationMs: Date.now() - startedAt });
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 });
  }
}
