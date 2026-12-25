'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Grid, Star, Search, Heart, ChevronLeft, ChevronRight } from 'lucide-react';
import { SortDropdown } from './SortDropdown';
import { useConfig, useI18n, useLocationContext, useWishlist } from '@/components/Providers';
import { formatCurrency } from '@/lib/currency';
import { optimizeImage } from '@/lib/image';
import type { StorefrontProduct } from '@/lib/storefront-products';

interface Category {
  id: string;
  slug: string;
  name: string;
}

interface ShopClientProps {
  initialProducts: StorefrontProduct[];
  categories: Category[];
  currencyCode: 'USD' | 'NPR';
  pageSize: number;
  initialTotalCount: number;
  initialTotalPages: number;
}

export function ShopClient({
  initialProducts,
  categories,
  currencyCode,
  pageSize,
  initialTotalCount,
  initialTotalPages,
}: ShopClientProps) {
  const { t } = useI18n();
  const config = useConfig();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isInsideValley } = useLocationContext();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const searchKey = searchParams.toString();
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const urlQuery = (searchParams.get('q') || '').trim();
  const filter = (searchParams.get('filter') || '').trim();
  const sort = (searchParams.get('sort') || '').trim();
  const inStockOnly = searchParams.get('inStock') === '1';
  const urlMinPrice = (searchParams.get('minPrice') || '').trim();
  const urlMaxPrice = (searchParams.get('maxPrice') || '').trim();

  const hasActiveFilters = Boolean(
    page > 1 || urlQuery || filter || sort || inStockOnly || urlMinPrice || urlMaxPrice
  );

  const [products, setProducts] = useState<StorefrontProduct[]>(initialProducts);
  const [totalCount, setTotalCount] = useState(initialTotalCount);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [isFiltering, setIsFiltering] = useState(false);

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [minPriceInput, setMinPriceInput] = useState(urlMinPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(urlMaxPrice);

  useEffect(() => {
    setSearchInput(urlQuery);
    setMinPriceInput(urlMinPrice);
    setMaxPriceInput(urlMaxPrice);
  }, [urlQuery, urlMinPrice, urlMaxPrice]);

  useEffect(() => {
    if (!hasActiveFilters) {
      setProducts(initialProducts);
      setTotalCount(initialTotalCount);
      setTotalPages(initialTotalPages);
      setIsFiltering(false);
      return;
    }

    const controller = new AbortController();
    setIsFiltering(true);

    const apiParams = new URLSearchParams(searchKey);
    apiParams.set('paginated', '1');
    apiParams.set('pageSize', String(pageSize));

    fetch(`/api/products?${apiParams.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        if (Array.isArray(data?.products)) {
          setProducts(data.products);
          setTotalCount(typeof data.totalCount === 'number' ? data.totalCount : data.products.length);
          setTotalPages(typeof data.totalPages === 'number' ? data.totalPages : 1);
        }
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          router.refresh();
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsFiltering(false);
        }
      });

    return () => controller.abort();
  }, [
    hasActiveFilters,
    initialProducts,
    initialTotalCount,
    initialTotalPages,
    pageSize,
    router,
    searchKey,
  ]);

  const formatPrice = (amount: number) => formatCurrency(amount, currencyCode);

  const pushShopParams = (overrides: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, val] of Object.entries(overrides)) {
      if (val === null || val === '') params.delete(key);
      else params.set(key, val);
    }
    const qs = params.toString();
    const target = qs ? `/shop?${qs}` : '/shop';
    window.history.pushState(null, '', target);
  };

  let pageTitle = t('shopPage.title');
  let pageSubtitle = t('shopPage.subtitle');
  if (filter === 'featured') {
    pageTitle = t('shopPage.featuredTitle');
    pageSubtitle = t('shopPage.featuredSubtitle');
  } else if (filter === 'new') {
    pageTitle = t('shopPage.newTitle');
    pageSubtitle = t('shopPage.newSubtitle');
  } else if (filter === 'bestsellers') {
    pageTitle = t('shopPage.bestTitle');
    pageSubtitle = t('shopPage.bestSubtitle');
  }

  return (
    <div className="min-h-screen bg-[#FDFCFB]">
      {/* Shop Header */}
      <section className="bg-stone-900 text-white py-16 px-4">
        <div className="max-w-7xl mx-auto flex flex-col items-center text-center space-y-4">
          <h1 className="font-serif text-4xl md:text-5xl font-bold">{pageTitle}</h1>
          <p className="text-stone-400 max-w-lg">{pageSubtitle}</p>
        </div>
      </section>

      {/* Category Quick Links (clears navbar + optional notice bar cleanly) */}
      <div
        className={`bg-white border-b border-stone-100 sticky z-20 overflow-x-auto no-scrollbar ${
          config.noticeBarEnabled ? 'top-[116px]' : 'top-20'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 flex gap-8 py-4">
          <Link
            href="/shop"
            className={`text-sm font-bold whitespace-nowrap pb-1 ${
              !filter
                ? 'text-amber-600 border-b-2 border-amber-600'
                : 'text-stone-400 hover:text-stone-900'
            }`}
          >
            {t('shopPage.allProducts')}
          </Link>
          {categories.map((cat) => (
            <Link
              key={cat.id}
              href={`/category/${cat.slug}`}
              className="text-sm font-bold text-stone-400 hover:text-stone-900 transition-colors whitespace-nowrap"
            >
              {cat.name}
            </Link>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-14">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-10">
          <div className="flex items-center gap-2 text-stone-500">
            <Grid className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-widest">
              {t('shopPage.showingItems', { count: totalCount })}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                pushShopParams({ q: searchInput.trim() || null, page: null });
              }}
              className="relative flex-1 sm:flex-initial"
            >
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search haircare & press Enter..."
                className="w-full sm:w-64 h-10 pl-9 pr-3 text-xs sm:text-sm border border-stone-200 rounded-xl bg-white focus:outline-none focus:border-amber-500"
              />
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                pushShopParams({
                  minPrice: minPriceInput.trim() || null,
                  maxPrice: maxPriceInput.trim() || null,
                  page: null,
                });
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="number"
                min="0"
                inputMode="numeric"
                aria-label="Minimum price"
                value={minPriceInput}
                onChange={(e) => setMinPriceInput(e.target.value)}
                placeholder="Min"
                className="w-20 h-10 px-2.5 text-xs border border-stone-200 rounded-xl bg-white focus:outline-none focus:border-amber-500"
              />
              <span className="text-xs text-stone-400">–</span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                aria-label="Maximum price"
                value={maxPriceInput}
                onChange={(e) => setMaxPriceInput(e.target.value)}
                placeholder="Max"
                className="w-20 h-10 px-2.5 text-xs border border-stone-200 rounded-xl bg-white focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="h-10 px-3.5 rounded-xl text-xs font-bold border border-stone-200 bg-white text-stone-700 hover:border-amber-400 transition-colors"
              >
                Go
              </button>
            </form>

            <button
              type="button"
              onClick={() =>
                pushShopParams({ inStock: inStockOnly ? null : '1', page: null })
              }
              className={`h-10 px-3.5 rounded-xl text-xs font-bold border transition ${
                inStockOnly
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-amber-400'
              }`}
            >
              In Stock Only
            </button>

            <SortDropdown />
          </div>
        </div>

        {products.length === 0 && !isFiltering ? (
          <div className="py-24 text-center space-y-4">
            <p className="font-serif text-2xl text-stone-500">No products match your search.</p>
            <button
              type="button"
              onClick={() => window.history.pushState(null, '', '/shop')}
              className="px-6 py-2.5 bg-stone-900 text-white text-xs font-bold uppercase tracking-wider rounded-xl"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-12 transition-opacity duration-200 ${
              isFiltering ? 'opacity-60 pointer-events-none' : 'opacity-100'
            }`}
          >
            {products.map((product, index) => {
              const displayPrice = isInsideValley ? product.priceInside : product.priceOutside;
              const saved = isWishlisted(product.id);
              const imgSrc = optimizeImage(product.images[0]);
              return (
                <div key={product.id} className="group relative">
                  <button
                    type="button"
                    aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
                    onClick={() => void toggleWishlist(product.id)}
                    className={`absolute top-4 right-4 z-10 w-9 h-9 rounded-full flex items-center justify-center transition-colors shadow-md ${
                      saved
                        ? 'bg-rose-600 text-white'
                        : 'bg-white/95 text-stone-700 hover:text-rose-600'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                  </button>

                  <Link href={`/products/${product.slug}`} prefetch={index < 8} className="cursor-pointer block rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C] focus-visible:ring-offset-4">
                    <div className="relative aspect-[4/5] overflow-hidden rounded-[20px] bg-[#FBF7F1] p-2 mb-3.5 shadow-[var(--lm-shadow-soft)] group-hover:shadow-lg transition-shadow duration-300 border border-stone-200/75">
                      {imgSrc && (
                        <Image
                          src={imgSrc}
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
                        {product.isFeatured && (
                          <span className="text-[10px] font-bold bg-amber-500/90 text-white px-2 py-1 rounded-full flex items-center gap-1 backdrop-blur-sm shadow-lg">
                            <Star className="w-2 h-2 fill-current" />{' '}
                            {t('shopPage.bestseller').toUpperCase()}
                          </span>
                        )}
                        {product.originalPrice && product.originalPrice > displayPrice && (
                          <span className="text-[10px] font-bold bg-red-600 text-white px-3 py-1 rounded-full shadow-lg">
                            {t('shopPage.offer').toUpperCase()}
                          </span>
                        )}
                      </div>

                      {product.stock <= 0 && (
                        <div className="absolute inset-0 bg-stone-900/40 flex items-center justify-center backdrop-blur-[2px]">
                          <span className="bg-stone-900 border border-stone-800 text-white px-4 py-2 text-[10px] font-bold uppercase tracking-widest rounded-full">
                            {t('shopPage.soldOut')}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="space-y-1.5 px-1">
                      <h3 className="font-serif text-[16px] md:text-lg font-medium text-stone-900 line-clamp-2 min-h-[2.75rem] group-hover:text-amber-800 transition-colors leading-snug">
                        {product.name}
                      </h3>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-stone-900">{formatPrice(displayPrice)}</span>
                        {product.originalPrice && product.originalPrice > displayPrice && (
                          <span className="text-xs text-[#6E5644] line-through font-medium">
                            {formatPrice(product.originalPrice)}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 mt-14 pt-8 border-t border-stone-200">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => pushShopParams({ page: page - 1 <= 1 ? null : String(page - 1) })}
              className="inline-flex items-center gap-1 px-4 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold disabled:opacity-40 hover:border-amber-500"
            >
              <ChevronLeft className="w-4 h-4" /> Prev
            </button>
            <span className="text-xs font-bold text-stone-600 px-3">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => pushShopParams({ page: String(page + 1) })}
              className="inline-flex items-center gap-1 px-4 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold disabled:opacity-40 hover:border-amber-500"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
