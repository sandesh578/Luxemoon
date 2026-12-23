'use client';

import React from 'react';
import { ShoppingBag } from 'lucide-react';
import { useCart } from '@/components/Providers';
import { toast } from 'sonner';

export function QuickAddButton({
    product,
    className,
    label,
    showIcon = true,
}: {
    product: any,
    className?: string,
    label?: string,
    showIcon?: boolean,
}) {
    const { addToCart } = useCart();
    const firstVariant =
        Array.isArray(product?.variants) && product.variants.length > 0 ? product.variants[0] : null;
    const effectiveStock =
        typeof firstVariant?.stock === 'number'
            ? Math.min(Number(product?.stock) || 0, firstVariant.stock)
            : Number(product?.stock) || 0;
    const isOutOfStock = effectiveStock <= 0;

    return (
        <button
            type="button"
            disabled={isOutOfStock}
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isOutOfStock) {
                    toast.error('This product is currently out of stock.');
                    return;
                }
                addToCart(
                    {
                        ...(product as any),
                        priceInside:
                            typeof firstVariant?.priceInside === 'number' && firstVariant.priceInside > 0
                                ? firstVariant.priceInside
                                : product.basePriceInside ?? product.priceInside,
                        priceOutside:
                            typeof firstVariant?.priceOutside === 'number' && firstVariant.priceOutside > 0
                                ? firstVariant.priceOutside
                                : product.basePriceOutside ?? product.priceOutside,
                        stock: effectiveStock,
                        variantLabel: firstVariant?.name || product?.variantLabel || null,
                    },
                    1
                );
                toast.success('Added to cart!');
            }}
            className={className || "w-full py-3 bg-stone-900 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-amber-700 transition-colors shadow-lg shadow-stone-900/10 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"}
        >
            {showIcon ? <ShoppingBag className="w-4 h-4" /> : null}
            {isOutOfStock ? 'OUT OF STOCK' : label || 'QUICK ADD'}
        </button>
    );
}
