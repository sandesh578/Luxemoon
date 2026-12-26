'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart, Trash2 } from 'lucide-react';
import { useConfig, useLocationContext, useWishlist, type ProductVariantOption } from '@/components/Providers';
import { QuickAddButton } from '@/components/QuickAddButton';
import { formatCurrency } from '@/lib/currency';
import { optimizeImage } from '@/lib/image';

interface WishlistProduct {
  id: string;
  slug: string;
  name: string;
  priceInside: number;
  priceOutside: number;
  basePriceInside?: number;
  basePriceOutside?: number;
  originalPrice?: number | null;
  discountPercent?: number;
  discountFixed?: number | null;
  discountStart?: string | null;
  discountEnd?: string | null;
  variants?: ProductVariantOption[];
  images: string[];
  stock: number;
}

export default function WishlistPage() {
  const { wishlistIds, toggleWishlist } = useWishlist();
  const { isInsideValley } = useLocationContext();
  const config = useConfig();
  const [products, setProducts] = useState<WishlistProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    if (wishlistIds.length === 0) {
      setProducts([]);
      setFetchError('');
      setLoading(false);
      return;
    }

    setProducts((prev) => prev.filter((p) => wishlistIds.includes(p.id)));
    const loadedIds = new Set(products.map((p) => p.id));
    if (wishlistIds.every((id) => loadedIds.has(id))) {
      setLoading(false);
      return;
    }

    const load = async () => {
      setLoading(true);
      setFetchError('');
      try {
        const res = await fetch(
          `/api/products?ids=${encodeURIComponent(wishlistIds.slice(0, 100).join(','))}&pageSize=60`
        );
        if (!res.ok) {
          throw new Error('Could not load saved items right now.');
        }
        const data = await res.json();
        const fetched: WishlistProduct[] = Array.isArray(data.products) ? data.products : [];
        if (active) {
          setProducts(fetched.filter((p) => wishlistIds.includes(p.id)));
        }
      } catch (err) {
        if (active) {
          setFetchError(err instanceof Error ? err.message : 'Unable to load your wishlist.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wishlistIds, retryTick]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] py-14 px-4">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-amber-700">
            Saved Rituals
          </span>
          <h1 className="text-3xl md:text-4xl font-serif font-bold text-stone-900">
            My Wishlist ({loading ? wishlistIds.length : products.length})
          </h1>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-72 rounded-3xl bg-white animate-pulse border border-stone-100" />
            ))}
          </div>
        ) : fetchError ? (
          <div className="bg-white rounded-3xl border border-rose-200 p-12 text-center space-y-4">
            <p className="text-sm font-medium text-rose-700">{fetchError}</p>
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="px-6 py-2.5 bg-[#2E1F15] text-white rounded-full text-xs font-bold uppercase tracking-wider"
            >
              Retry
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="bg-white rounded-3xl border border-stone-200 p-16 text-center space-y-4">
            <Heart className="w-12 h-12 text-stone-300 mx-auto" />
            <h2 className="font-serif text-2xl text-stone-900">Your wishlist is empty</h2>
            <p className="text-sm text-stone-500">
              Tap the heart icon on any Nano Botox treatment to save it here.
            </p>
            <Link
              href="/shop"
              className="inline-block px-8 py-3 bg-stone-900 text-white rounded-full text-xs font-bold uppercase tracking-wider"
            >
              Browse Shop
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {products.map((p) => {
              const displayPrice = isInsideValley ? p.priceInside : p.priceOutside;
              return (
                <div
                  key={p.id}
                  className="bg-white rounded-3xl border border-stone-200/80 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col group"
                >
                  <Link href={`/products/${p.slug}`} className="relative aspect-[4/5] bg-[#FBF7F1] p-3 border-b border-stone-100 block">
                    {p.images?.[0] && (
                      <Image
                        src={optimizeImage(p.images[0])}
                        alt={p.name}
                        fill
                        sizes="(max-width:768px) 100vw, 25vw"
                        className="object-contain p-1 transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    )}
                  </Link>
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <Link
                        href={`/products/${p.slug}`}
                        className="font-serif text-lg font-bold text-stone-900 hover:text-amber-700 line-clamp-2 min-h-[3rem]"
                      >
                        {p.name}
                      </Link>
                      <p className="text-sm font-bold text-amber-800 mt-1 tabular-nums">
                        {formatCurrency(displayPrice, config.currencyCode)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <QuickAddButton
                        product={{
                          ...p,
                          description: '',
                          category: 'Haircare',
                          features: [],
                        }}
                        disabled={p.stock <= 0}
                        label={
                          p.stock <= 0
                            ? 'Sold Out'
                            : p.variants && p.variants.length > 0
                              ? 'Select Option'
                              : 'Add to Bag'
                        }
                        className="flex-1 py-2.5 bg-[#2E1F15] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-[#4A3222] disabled:opacity-40 transition-colors"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${p.name} from wishlist`}
                        onClick={() => void toggleWishlist(p.id)}
                        className="p-2.5 border border-stone-200 rounded-xl text-stone-500 hover:text-rose-600 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
