'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Grid, Star, Search, Heart, ChevronLeft, ChevronRight, X, Check } from 'lucide-react';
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
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSearchInput(urlQuery);
    setMinPriceInput(urlMinPrice);
    setMaxPriceInput(urlMaxPrice);
  }, [urlQuery, urlMinPrice, urlMaxPrice]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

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

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      const normalized = value.trim();
      if (normalized !== urlQuery) {
        pushShopParams({ q: normalized || null, page: null });
      }
    }, 280);
  };

  const resetAllFilters = () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    setSearchInput('');
    setMinPriceInput('');
    setMaxPriceInput('');
    window.history.pushState(null, '', '/shop');
  };

  const collectionPills = [
    { key: '', label: 'All' },
    { key: 'bestsellers', label: 'Best Sellers' },
    { key: 'featured', label: 'Featured' },
    { key: 'new', label: 'New Arrivals' },
  ];

  const sortLabelMap: Record<string, string> = {
    bestselling: t('sort.bestSelling'),
    newest: t('sort.newestArrivals'),
    price_asc: t('sort.priceLowToHigh'),
    price_desc: t('sort.priceHighToLow'),
  };

  const activeChips: Array<{ id: string; label: string; onClear: () => void }> = [];
  if (filter) {
    const colLabel = collectionPills.find((c) => c.key === filter)?.label || filter;
    activeChips.push({
      id: 'filter',
      label: colLabel,
      onClear: () => pushShopParams({ filter: null, page: null }),
    });
  }
  if (urlQuery) {
    activeChips.push({
      id: 'q',
      label: `Search: "${urlQuery}"`,
      onClear: () => {
        if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
        setSearchInput('');
        pushShopParams({ q: null, page: null });
      },
    });
  }
  if (urlMinPrice || urlMaxPrice) {
    const prefix = currencyCode === 'NPR' ? 'NPR ' : '$';
    const rangeLabel =
      urlMinPrice && urlMaxPrice
        ? `${prefix}${urlMinPrice} – ${prefix}${urlMaxPrice}`
        : urlMinPrice
          ? `From ${prefix}${urlMinPrice}`
          : `Up to ${prefix}${urlMaxPrice}`;
    activeChips.push({
      id: 'price',
      label: rangeLabel,
      onClear: () => {
        setMinPriceInput('');
        setMaxPriceInput('');
        pushShopParams({ minPrice: null, maxPrice: null, page: null });
      },
    });
  }
  if (inStockOnly) {
    activeChips.push({
      id: 'inStock',
      label: 'In Stock Only',
      onClear: () => pushShopParams({ inStock: null, page: null }),
    });
  }
  if (sort) {
    activeChips.push({
      id: 'sort',
      label: sortLabelMap[sort] || sort,
      onClear: () => pushShopParams({ sort: null, page: null }),
    });
  }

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

      <div className="max-w-7xl mx-auto px-4 py-10 md:py-14">
        {/* Search, Filter & Sort Toolbar */}
        <div className="bg-white border border-stone-200/85 rounded-2xl p-3.5 sm:p-5 shadow-[var(--lm-shadow-soft)] mb-8 md:mb-10 space-y-3.5">
          {/* Top Bar: Item Count + Collection Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-stone-100">
            <div className="flex items-center gap-2 text-[#5C3A21]">
              <Grid className="w-4 h-4 text-[#C68A3C]" />
              <span className="text-xs font-bold uppercase tracking-widest">
                {t('shopPage.showingItems', { count: totalCount })}
              </span>
              {isFiltering && (
                <span className="text-[11px] font-medium text-[#9E5D1A] animate-pulse">
                  • Updating…
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
              {collectionPills.map((pill) => {
                const active = filter === pill.key;
                return (
                  <button
                    key={pill.key || 'all'}
                    type="button"
                    onClick={() => pushShopParams({ filter: pill.key || null, page: null })}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#2E1F15] text-[#FDFCFB] shadow-xs'
                        : 'bg-[#FAF8F5] text-[#5C3A21] border border-stone-200/80 hover:border-[#C68A3C]/60'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Controls Grid: Cleanly stacked on mobile/tablet, single balanced row on desktop */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            {/* Search Box — full width on mobile/tablet, 4 cols on desktop */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                pushShopParams({ q: searchInput.trim() || null, page: null });
              }}
              className="relative sm:col-span-2 lg:col-span-4"
            >
              <Search className="w-4 h-4 text-[#5C3A21]/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                inputMode="search"
                aria-label="Search products"
                value={searchInput}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search shampoo, mask, serum..."
                className="w-full h-11 pl-10 pr-9 text-sm text-[#2E1F15] placeholder:text-stone-400 border border-stone-200 rounded-xl bg-[#FAF8F5] focus:bg-white focus:outline-none focus:border-[#C68A3C] focus:ring-2 focus:ring-[#C68A3C]/20 transition-colors"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
                    setSearchInput('');
                    if (urlQuery) pushShopParams({ q: null, page: null });
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-stone-400 hover:text-[#2E1F15] hover:bg-stone-200/60 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {/* Price Range Capsule */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const rawMin = minPriceInput.trim();
                const rawMax = maxPriceInput.trim();
                const numMin = rawMin ? Number(rawMin) : NaN;
                const numMax = rawMax ? Number(rawMax) : NaN;
                let finalMin = rawMin || null;
                let finalMax = rawMax || null;
                if (Number.isFinite(numMin) && Number.isFinite(numMax) && numMin > 0 && numMax > 0 && numMin > numMax) {
                  finalMin = String(numMax);
                  finalMax = String(numMin);
                  setMinPriceInput(finalMin);
                  setMaxPriceInput(finalMax);
                }
                pushShopParams({
                  minPrice: finalMin,
                  maxPrice: finalMax,
                  page: null,
                });
              }}
              className="sm:col-span-1 lg:col-span-4 flex items-center gap-1.5 h-11 px-2.5 rounded-xl border border-stone-200 bg-[#FAF8F5] focus-within:bg-white focus-within:border-[#C68A3C]/70 transition-colors"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5C3A21]/70 shrink-0 pl-0.5">
                {currencyCode}
              </span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                aria-label="Minimum price"
                value={minPriceInput}
                onChange={(e) => setMinPriceInput(e.target.value)}
                placeholder="Min"
                className="w-full min-w-0 h-8 px-2 text-xs font-medium text-[#2E1F15] placeholder:text-stone-400 bg-white border border-stone-200/90 rounded-lg focus:outline-none focus:border-[#C68A3C]"
              />
              <span className="text-xs text-stone-400 shrink-0">–</span>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                aria-label="Maximum price"
                value={maxPriceInput}
                onChange={(e) => setMaxPriceInput(e.target.value)}
                placeholder="Max"
                className="w-full min-w-0 h-8 px-2 text-xs font-medium text-[#2E1F15] placeholder:text-stone-400 bg-white border border-stone-200/90 rounded-lg focus:outline-none focus:border-[#C68A3C]"
              />
              <button
                type="submit"
                className="h-8 px-3 rounded-lg text-[11px] font-bold bg-[#2E1F15] text-[#FDFCFB] hover:bg-[#4A3222] transition-colors shrink-0"
              >
                Go
              </button>
            </form>

            {/* In Stock Toggle + Sort Dropdown */}
            <div className="sm:col-span-1 lg:col-span-4 grid grid-cols-2 lg:flex items-center gap-2 min-w-0">
              <button
                type="button"
                aria-pressed={inStockOnly}
                onClick={() =>
                  pushShopParams({ inStock: inStockOnly ? null : '1', page: null })
                }
                className={`h-11 px-3 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  inStockOnly
                    ? 'bg-[#2E1F15] text-[#FDFCFB] border-[#2E1F15]'
                    : 'bg-[#FAF8F5] text-[#5C3A21] border-stone-200 hover:border-[#C68A3C]/60'
                }`}
              >
                {inStockOnly && <Check className="w-3.5 h-3.5 text-[#E6AD6E] shrink-0" />}
                <span>In Stock Only</span>
              </button>

              <SortDropdown className="flex-1 min-w-0" />
            </div>
          </div>

          {/* Active Filter Chips Row */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Active:
              </span>
              {activeChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={chip.onClear}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8F1EA] border border-[#E6D5C3] text-xs font-medium text-[#2E1F15] hover:bg-[#EFE2D3] transition-colors"
                >
                  <span>{chip.label}</span>
                  <X className="w-3 h-3 text-[#5C3A21]/70" />
                </button>
              ))}
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-bold text-[#9E5D1A] hover:text-[#2E1F15] px-2 py-1 rounded-lg hover:bg-stone-100 transition-colors ml-auto"
              >
                Reset all
              </button>
            </div>
          )}
        </div>

        {products.length === 0 && !isFiltering ? (
          <div className="py-20 px-4 text-center space-y-4 bg-white rounded-3xl border border-stone-200/80">
            <p className="font-serif text-2xl text-[#2E1F15]">No products match your filters.</p>
            <p className="text-sm text-stone-500 max-w-md mx-auto">
              Try clearing a price range, switching collections, or searching for shampoo, mask, or serum.
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-6 py-2.5 bg-[#2E1F15] text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-[#4A3222] transition-colors"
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

                      <div className="absolute top-2.5 left-2.5 flex flex-col gap-1.5">
                        {product.isFeatured && (
                          <span className="text-[9px] sm:text-[10px] font-bold bg-amber-500/95 text-white px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                            <Star className="w-2 h-2 fill-current" />{' '}
                            {t('shopPage.bestseller').toUpperCase()}
                          </span>
                        )}
                        {product.originalPrice && product.originalPrice > displayPrice && (
                          <span className="text-[9px] sm:text-[10px] font-bold bg-red-600 text-white px-2 py-0.5 rounded-full shadow-sm">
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
