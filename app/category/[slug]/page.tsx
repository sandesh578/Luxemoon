import { prisma } from '@/lib/prisma';
import { unstable_cache } from 'next/cache';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Star, ChevronRight, ChevronLeft } from 'lucide-react';
import { formatCurrency } from '@/lib/currency';
import { calculateDiscountedPrice } from '@/lib/settings';
import { optimizeImage } from '@/lib/image';
import { getPublicLayoutConfig } from '@/lib/settings-server';

export const revalidate = 60;

const PAGE_SIZE = 24;

const getCachedCategoryPageData = (slug: string, page: number) =>
  unstable_cache(
    async () => {
      const [config, categoryData] = await Promise.all([
        getPublicLayoutConfig(),
        prisma.category.findFirst({
          where: { slug, isActive: true, isArchived: false, deletedAt: null },
          select: {
            id: true,
            name: true,
            description: true,
            image: true,
          },
        }),
      ]);

      if (!categoryData) return null;

      const productWhere = {
        categoryId: categoryData.id,
        isActive: true,
        isArchived: false,
        isDraft: false,
        isDeleted: false,
      };

      const [totalCount, productsRaw] = await Promise.all([
        prisma.product.count({ where: productWhere }),
        prisma.product.findMany({
          where: productWhere,
          select: {
            id: true,
            slug: true,
            name: true,
            images: true,
            priceInside: true,
            originalPrice: true,
            isFeatured: true,
            stock: true,
            discountPercent: true,
            discountFixed: true,
            discountStart: true,
            discountEnd: true,
          },
          orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
          skip: (page - 1) * PAGE_SIZE,
          take: PAGE_SIZE,
        }),
      ]);

      const currencyCode = (config.currencyCode === 'NPR' ? 'NPR' : 'USD') as 'NPR' | 'USD';
      const products = productsRaw.map((p) => ({
        ...p,
        priceInside: calculateDiscountedPrice(Number(p.priceInside), p as any, config as any),
        originalPrice: p.originalPrice ? Number(p.originalPrice) : null,
      }));

      return { categoryData, totalCount, currencyCode, products };
    },
    ['category-page-v1', slug, String(page)],
    { tags: ['products', 'categories', 'config'], revalidate: 60 }
  )();

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page || '1', 10) || 1);

  const data = await getCachedCategoryPageData(slug, page);
  if (!data) notFound();

  const { categoryData, totalCount, currencyCode, products } = data;
  const formatPrice = (amount: number) => formatCurrency(amount, currencyCode);
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="min-h-screen bg-[#FDFCFB]">
      <section className="relative h-[40vh] flex items-center justify-center bg-stone-900 overflow-hidden">
        {categoryData.image ? (
          <Image
            src={categoryData.image}
            fill
            className="object-cover opacity-60"
            alt={categoryData.name}
            sizes="100vw"
            priority
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-stone-800 to-stone-950 opacity-50" />
        )}
        <div className="absolute inset-0 bg-black/30" />

        <div className="relative z-10 text-center px-4 max-w-3xl space-y-4">
          <nav className="flex items-center justify-center gap-2 text-stone-300 text-xs font-bold uppercase tracking-widest mb-6">
            <Link href="/" className="hover:text-amber-500 transition-colors">
              Home
            </Link>
            <ChevronRight className="w-3 h-3" />
            <Link href="/shop" className="hover:text-amber-500 transition-colors">
              Shop
            </Link>
          </nav>
          <h1 className="text-4xl md:text-6xl font-serif text-white">{categoryData.name}</h1>
          {categoryData.description && (
            <p className="text-stone-200 text-lg font-light max-w-xl mx-auto leading-relaxed">
              {categoryData.description}
            </p>
          )}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 py-20">
        <div className="flex justify-between items-center mb-12">
          <h2 className="text-sm font-bold text-stone-400 uppercase tracking-[0.2em]">
            Showing {products.length} of {totalCount} Products
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-10">
          {products.map((product, index) => (
            <Link key={product.id} href={`/products/${product.slug}`} className="group cursor-pointer block rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C] focus-visible:ring-offset-4">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[20px] bg-[#FBF7F1] p-2 mb-3.5 shadow-[var(--lm-shadow-soft)] group-hover:shadow-lg transition-shadow duration-300 border border-stone-200/75">
                {product.images[0] && (
                  <Image
                    src={optimizeImage(product.images[0])}
                    fill
                    quality={75}
                    className="object-contain p-1 transition-transform duration-500 group-hover:scale-[1.03]"
                    alt={product.name}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                    priority={index < 4}
                    loading={index < 4 ? 'eager' : 'lazy'}
                  />
                )}

                <div className="absolute top-4 left-4 flex flex-col gap-2">
                  {product.originalPrice && product.originalPrice > product.priceInside && (
                    <span className="text-[10px] font-bold bg-amber-600 text-white px-3 py-1 rounded-full shadow-lg">
                      OFFER
                    </span>
                  )}
                </div>

                {product.stock <= 0 && (
                  <div className="absolute inset-0 bg-stone-900/40 flex items-center justify-center backdrop-blur-[2px]">
                    <span className="bg-stone-900 border border-stone-800 text-white px-5 py-2 text-[10px] font-bold uppercase tracking-[0.2em] rounded-full">
                      Out of Stock
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 px-1">
                <h3 className="font-serif text-[16px] md:text-lg font-medium text-stone-900 line-clamp-2 min-h-[2.75rem] group-hover:text-amber-800 transition-colors leading-snug">
                  {product.name}
                </h3>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-stone-900">{formatPrice(product.priceInside)}</span>
                  {product.originalPrice && product.originalPrice > product.priceInside && (
                    <span className="text-xs text-[#6E5644] line-through font-medium">
                      {formatPrice(product.originalPrice)}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>

        {products.length === 0 && (
          <div className="py-32 text-center space-y-4">
            <div className="w-20 h-20 bg-stone-50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Star className="w-8 h-8 text-stone-200" />
            </div>
            <p className="text-stone-400 font-serif text-2xl">
              New arrivals coming soon to this collection.
            </p>
            <Link
              href="/shop"
              className="inline-block text-amber-600 font-bold border-b-2 border-amber-600 pb-1"
            >
              Browse All Products
            </Link>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 mt-14 pt-8 border-t border-stone-200">
            {page > 1 && (
              <Link
                href={`/category/${slug}?page=${page - 1}`}
                className="inline-flex items-center gap-1 px-4 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </Link>
            )}
            <span className="text-xs font-bold text-stone-600">
              Page {page} of {totalPages}
            </span>
            {page < totalPages && (
              <Link
                href={`/category/${slug}?page=${page + 1}`}
                className="inline-flex items-center gap-1 px-4 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold"
              >
                Next <ChevronRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
