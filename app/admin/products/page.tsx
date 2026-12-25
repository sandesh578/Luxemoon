import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { Plus, Search, Star, Sparkles, ChevronLeft, ChevronRight, ShoppingBag } from 'lucide-react';
import { OptimizedImage } from '@/components/OptimizedImage';
import { formatCurrency, normalizeCurrencyCode } from '@/lib/currency';
import { getSiteConfig } from '@/lib/settings-server';
import { decimalToNumber } from '@/lib/decimal';
import { ProductCsvToolbar } from '@/components/admin/ProductCsvModal';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type ProductFilter = 'all' | 'active' | 'low_stock' | 'out_of_stock' | 'drafts' | 'archived';

export default async function AdminProducts({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; page?: string; category?: string; filter?: string; sort?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const search = (params.search || '').trim();
  const rawPage = Number.parseInt(params.page || '1', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const category = params.category || '';
  const filter = (params.filter || 'all') as ProductFilter;
  const sort = params.sort || 'newest';
  const pageSize = 24;

  const config = await getSiteConfig();
  const currencyCode = normalizeCurrencyCode(config.currencyCode);

  const where: any = { isDeleted: false };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { sku: { contains: search, mode: 'insensitive' } },
      { slug: { contains: search, mode: 'insensitive' } },
    ];
  }
  if (category) where.categoryId = category;

  if (filter === 'active') {
    where.isActive = true;
    where.isArchived = false;
    where.isDraft = false;
  } else if (filter === 'low_stock') {
    where.isActive = true;
    where.isArchived = false;
    where.stock = { gt: 0, lte: 10 };
  } else if (filter === 'out_of_stock') {
    where.isArchived = false;
    where.stock = { lte: 0 };
  } else if (filter === 'drafts') {
    where.isDraft = true;
    where.isArchived = false;
  } else if (filter === 'archived') {
    where.isArchived = true;
  }

  let orderBy: any = { createdAt: 'desc' };
  if (sort === 'stock_asc') orderBy = [{ stock: 'asc' }, { createdAt: 'desc' }];
  if (sort === 'bestselling') orderBy = [{ totalOrdersCount: 'desc' }, { createdAt: 'desc' }];
  if (sort === 'price_desc') orderBy = [{ priceInside: 'desc' }];
  if (sort === 'price_asc') orderBy = [{ priceInside: 'asc' }];

  const [products, total, categories, activeCount, lowStockCount, outStockCount] = await Promise.all([
    prisma.product
      .findMany({
        where,
        select: {
          id: true,
          name: true,
          images: true,
          isFeatured: true,
          isNew: true,
          isBestSeller: true,
          stock: true,
          priceInside: true,
          totalOrdersCount: true,
          isActive: true,
          isArchived: true,
          isDraft: true,
          category: { select: { name: true } },
        },
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      })
      .then((rows) =>
        rows.map((p) => ({
          ...p,
          priceInside: decimalToNumber(p.priceInside),
        }))
      ),
    prisma.product.count({ where }),
    prisma.category.findMany({
      where: { isArchived: false, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.product.count({ where: { isActive: true, isArchived: false, isDraft: false, isDeleted: false } }),
    prisma.product.count({ where: { isActive: true, isArchived: false, isDeleted: false, stock: { gt: 0, lte: 10 } } }),
    prisma.product.count({ where: { isArchived: false, isDeleted: false, stock: { lte: 0 } } }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const buildHref = (next: Record<string, string | number>) => {
    const qs = new URLSearchParams({
      ...(search ? { search } : {}),
      ...(category ? { category } : {}),
      ...(filter !== 'all' ? { filter } : {}),
      ...(sort !== 'newest' ? { sort } : {}),
      page: String(page),
    });
    for (const [k, v] of Object.entries(next)) {
      if (!v) qs.delete(k);
      else qs.set(k, String(v));
    }
    return `/admin/products?${qs.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
            Catalog &amp; Inventory
          </span>
          <h1 className="text-3xl font-serif font-bold text-stone-900 flex items-center gap-2.5">
            <ShoppingBag className="w-7 h-7 text-amber-700" /> Products
          </h1>
          <p className="text-sm text-stone-500 mt-0.5">
            {activeCount} active • {lowStockCount} low stock • {outStockCount} out of stock
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProductCsvToolbar />
          <Link
            href="/admin/products/new"
            className="px-4 py-2.5 bg-stone-900 text-white text-xs font-bold rounded-xl flex items-center gap-2 hover:bg-stone-800 shadow-sm"
          >
            <Plus className="w-4 h-4" /> New Product
          </Link>
        </div>
      </div>

      {/* Filter Tabs + Search/Sort */}
      <div className="bg-white rounded-2xl shadow-sm border border-stone-200 p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All'],
              ['active', `Active (${activeCount})`],
              ['low_stock', `Low Stock (${lowStockCount})`],
              ['out_of_stock', `Out of Stock (${outStockCount})`],
              ['drafts', 'Drafts'],
              ['archived', 'Archived'],
            ] as const
          ).map(([key, label]) => (
            <Link
              key={key}
              href={buildHref({ filter: key === 'all' ? '' : key, page: 1 })}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                filter === key
                  ? 'bg-stone-900 text-white'
                  : 'bg-[#FBF8F4] border border-stone-200 text-stone-700 hover:border-amber-400'
              }`}
            >
              {label}
            </Link>
          ))}
        </div>

        <form className="flex flex-col md:flex-row gap-2.5">
          {filter !== 'all' && <input type="hidden" name="filter" value={filter} />}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <input
              name="search"
              defaultValue={search}
              placeholder="Search by product name, SKU, or slug..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-stone-200 rounded-xl focus:border-amber-500 outline-none"
            />
          </div>
          <select
            name="category"
            defaultValue={category}
            className="p-2 text-xs font-semibold border border-stone-200 rounded-xl bg-white"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            name="sort"
            defaultValue={sort}
            className="p-2 text-xs font-semibold border border-stone-200 rounded-xl bg-white"
          >
            <option value="newest">Newest First</option>
            <option value="stock_asc">Lowest Stock First</option>
            <option value="bestselling">Best Selling</option>
            <option value="price_desc">Price: High → Low</option>
            <option value="price_asc">Price: Low → High</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 bg-stone-900 text-white text-xs font-bold rounded-xl hover:bg-stone-800"
          >
            Apply
          </button>
        </form>
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {products.map((product, idx) => (
          <Link
            key={product.id}
            href={`/admin/products/${product.id}`}
            className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden hover:shadow-md hover:border-amber-300 transition-all group"
          >
            <div className="relative aspect-square bg-[#FBF7F1] p-2 border-b border-stone-100">
              {product.images[0] && (
                <OptimizedImage
                  src={product.images[0]}
                  alt={product.name}
                  fill
                  quality={85}
                  priority={idx < 4}
                  className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform duration-500"
                  sizes="(max-width: 768px) 50vw, 25vw"
                />
              )}
              <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                {product.isFeatured && (
                  <span className="text-[10px] font-bold bg-amber-500 text-white px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-sm">
                    <Star className="w-3 h-3" /> Featured
                  </span>
                )}
                {product.isNew && (
                  <span className="text-[10px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-sm">
                    <Sparkles className="w-3 h-3" /> New
                  </span>
                )}
                {product.isDraft && (
                  <span className="text-[10px] font-bold bg-stone-700 text-white px-2 py-0.5 rounded-full">
                    Draft
                  </span>
                )}
                {product.isArchived && (
                  <span className="text-[10px] font-bold bg-red-700 text-white px-2 py-0.5 rounded-full">
                    Archived
                  </span>
                )}
              </div>
              {product.stock <= 0 ? (
                <div className="absolute top-2 right-2 text-[10px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-full shadow-sm">
                  Out of Stock
                </div>
              ) : product.stock <= 10 ? (
                <div className="absolute top-2 right-2 text-[10px] font-bold bg-amber-600 text-white px-2 py-0.5 rounded-full shadow-sm">
                  Low: {product.stock}
                </div>
              ) : null}
            </div>
            <div className="p-3.5 space-y-1.5">
              <h3 className="font-bold text-stone-900 text-sm truncate group-hover:text-amber-700 transition-colors">
                {product.name}
              </h3>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-amber-700 tabular-nums">
                  {formatCurrency(product.priceInside, currencyCode)}
                </span>
                <span className="text-xs text-stone-500 tabular-nums">
                  {product.stock} stock • {product.totalOrdersCount} sold
                </span>
              </div>
              {product.category?.name && (
                <span className="inline-block text-[10px] font-bold bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full">
                  {product.category.name}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>

      {products.length === 0 && (
        <div className="bg-white rounded-2xl border border-stone-200 text-center py-14 text-stone-500 text-sm">
          No products found matching your filters.
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-stone-200">
          <span className="text-xs text-stone-600 font-medium">
            Page {page} of {totalPages} ({total.toLocaleString()} products)
          </span>
          <div className="flex gap-1.5">
            {page > 1 && (
              <Link href={buildHref({ page: page - 1 })} className="p-2 bg-stone-100 rounded-lg hover:bg-stone-200">
                <ChevronLeft className="w-4 h-4" />
              </Link>
            )}
            {page < totalPages && (
              <Link href={buildHref({ page: page + 1 })} className="p-2 bg-stone-100 rounded-lg hover:bg-stone-200">
                <ChevronRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
