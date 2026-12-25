'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Check, ShoppingBag, X } from 'lucide-react';
import { toast } from 'sonner';
import { useCart, useConfig, useLocationContext, type ProductVariantOption } from '@/components/Providers';
import { formatCurrency } from '@/lib/currency';
import { calculateDiscountedPrice } from '@/lib/settings';

export function QuickAddButton({
  product,
  className,
  label,
  showIcon = true,
  disabled = false,
}: {
  product: any;
  className?: string;
  label?: string;
  showIcon?: boolean;
  disabled?: boolean;
}) {
  const { addToCart } = useCart();
  const { isInsideValley } = useLocationContext();
  const config = useConfig();

  const variantList: ProductVariantOption[] = useMemo(
    () =>
      Array.isArray(product?.variants)
        ? product.variants.filter((v: any) => v && typeof v.name === 'string' && v.name.trim())
        : [],
    [product?.variants]
  );

  const hasVariants = variantList.length > 0;
  const totalProductStock = Number(product?.stock) || 0;

  const hasAnyAvailableVariant = useMemo(() => {
    if (!hasVariants) return totalProductStock > 0;
    return variantList.some((v) => {
      const vStock = typeof v.stock === 'number' ? Math.min(totalProductStock, Math.max(0, v.stock)) : totalProductStock;
      return vStock > 0;
    });
  }, [hasVariants, totalProductStock, variantList]);

  const isUnavailable = disabled || !hasAnyAvailableVariant;

  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [selectedVariantName, setSelectedVariantName] = useState<string>('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!variantModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVariantModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [variantModalOpen]);

  const getVariantEffectiveStock = (variant: ProductVariantOption) =>
    typeof variant.stock === 'number'
      ? Math.min(totalProductStock, Math.max(0, variant.stock))
      : totalProductStock;

  const getVariantPrices = (variant: ProductVariantOption | null) => {
    const rawInside =
      variant?.priceInside && variant.priceInside > 0
        ? variant.priceInside
        : Number(product?.basePriceInside ?? product?.priceInside ?? 0);
    const rawOutside =
      variant?.priceOutside && variant.priceOutside > 0
        ? variant.priceOutside
        : Number(product?.basePriceOutside ?? product?.priceOutside ?? rawInside);
    return {
      rawInside,
      rawOutside,
      displayPrice: calculateDiscountedPrice(
        isInsideValley ? rawInside : rawOutside,
        product,
        config as any
      ),
    };
  };

  const handleConfirmVariant = () => {
    const chosen = variantList.find((v) => v.name === selectedVariantName);
    if (!chosen) {
      toast.error('Please select a variant option first.');
      return;
    }
    const vStock = getVariantEffectiveStock(chosen);
    if (vStock <= 0) {
      toast.error('Selected variant is out of stock.');
      return;
    }
    const { rawInside, rawOutside } = getVariantPrices(chosen);
    addToCart(
      {
        ...(product as any),
        priceInside: rawInside,
        priceOutside: rawOutside,
        stock: vStock,
        variantLabel: chosen.name,
      },
      1
    );
    setVariantModalOpen(false);
    setSelectedVariantName('');
    toast.success(`Added ${chosen.name} to cart!`);
  };

  const handlePrimaryClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isUnavailable) {
      toast.error('This product is currently unavailable.');
      return;
    }

    if (hasVariants) {
      // Never silently add variants[0] when variants exist — require explicit selection
      setSelectedVariantName('');
      setVariantModalOpen(true);
      return;
    }

    addToCart(
      {
        ...(product as any),
        priceInside: Number(product?.basePriceInside ?? product?.priceInside ?? 0),
        priceOutside: Number(
          product?.basePriceOutside ?? product?.priceOutside ?? product?.priceInside ?? 0
        ),
        stock: totalProductStock,
        variantLabel: product?.variantLabel || null,
      },
      1
    );
    toast.success('Added to cart!');
  };

  return (
    <>
      <button
        type="button"
        disabled={isUnavailable}
        onClick={handlePrimaryClick}
        className={
          className ||
          'w-full py-3 bg-stone-900 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-amber-700 transition-colors shadow-lg shadow-stone-900/10 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed'
        }
      >
        {showIcon ? <ShoppingBag className="w-4 h-4" /> : null}
        {disabled ? 'UNAVAILABLE' : !hasAnyAvailableVariant ? 'OUT OF STOCK' : hasVariants && !label ? 'SELECT OPTION' : label || 'QUICK ADD'}
      </button>

      {mounted &&
        variantModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              e.stopPropagation();
              setVariantModalOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={`variant-dialog-title-${product?.id}`}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-stone-200 p-6 space-y-5 text-left"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-700">
                    Required Option
                  </span>
                  <h3
                    id={`variant-dialog-title-${product?.id}`}
                    className="font-serif text-lg font-bold text-stone-900 mt-0.5 leading-snug"
                  >
                    {product?.name}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close variant selector"
                  onClick={() => setVariantModalOpen(false)}
                  className="p-1.5 rounded-full text-stone-400 hover:text-stone-900 hover:bg-stone-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {variantList.map((variant) => {
                  const vStock = getVariantEffectiveStock(variant);
                  const out = vStock <= 0;
                  const chosen = selectedVariantName === variant.name;
                  const { displayPrice } = getVariantPrices(variant);

                  return (
                    <button
                      key={variant.name}
                      type="button"
                      disabled={out}
                      onClick={() => setSelectedVariantName(variant.name)}
                      className={`w-full px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all ${
                        out
                          ? 'border-stone-200 bg-stone-50 text-stone-400 cursor-not-allowed'
                          : chosen
                            ? 'border-stone-900 bg-amber-50/70 text-stone-900 ring-1 ring-stone-900'
                            : 'border-stone-200 bg-white text-stone-800 hover:border-amber-500'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold flex items-center gap-2">
                          <span>{variant.name}</span>
                          {chosen && <Check className="w-4 h-4 text-amber-700 shrink-0" />}
                        </div>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          {out ? 'Out of stock' : `${vStock} available`}
                        </div>
                      </div>
                      <span className="text-sm font-bold text-stone-900 shrink-0">
                        {formatCurrency(displayPrice, config.currencyCode)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={!selectedVariantName}
                  onClick={handleConfirmVariant}
                  className="w-full sm:flex-1 py-3 px-5 rounded-full bg-stone-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-amber-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Add Selected to Cart
                </button>
                {product?.slug && (
                  <Link
                    href={`/products/${product.slug}`}
                    onClick={() => setVariantModalOpen(false)}
                    className="w-full sm:w-auto text-center py-3 px-4 rounded-full border border-stone-200 text-xs font-semibold text-stone-700 hover:border-stone-900 transition-colors"
                  >
                    View Details
                  </Link>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
