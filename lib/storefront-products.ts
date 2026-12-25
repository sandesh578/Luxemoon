import { Prisma } from '@prisma/client';
import { calculateDiscountedPrice } from './settings';
import { decimalToNumber, decimalToNumberOrNull } from './decimal';

export interface SerializedProductVariant {
  name: string;
  sku?: string;
  priceInside?: number;
  priceOutside?: number;
  stock?: number;
}

export const storefrontProductSelect = {
  id: true,
  slug: true,
  name: true,
  images: true,
  priceInside: true,
  priceOutside: true,
  originalPrice: true,
  stock: true,
  variants: true,
  isFeatured: true,
  isNew: true,
  isBestSeller: true,
  discountPercent: true,
  discountFixed: true,
  discountStart: true,
  discountEnd: true,
  totalOrdersCount: true,
  createdAt: true,
} as const;

export type StorefrontProductRecord = {
  id: string;
  slug: string;
  name: string;
  images: string[];
  priceInside: Prisma.Decimal | number | string;
  priceOutside?: Prisma.Decimal | number | string;
  originalPrice: Prisma.Decimal | number | string | null;
  stock: number;
  variants?: Prisma.JsonValue | SerializedProductVariant[] | null;
  isFeatured: boolean;
  isNew: boolean;
  isBestSeller: boolean;
  discountPercent: number;
  discountFixed: number | null;
  discountStart: Date | null;
  discountEnd: Date | null;
  totalOrdersCount: number | null;
  createdAt: Date;
};

export type DiscountConfig = {
  globalDiscountPercent: number;
  globalDiscountStart?: Date | string | null;
  globalDiscountEnd?: Date | string | null;
  allowStacking?: boolean;
};

export type StorefrontProduct = Omit<
  StorefrontProductRecord,
  'priceInside' | 'priceOutside' | 'originalPrice' | 'discountStart' | 'discountEnd' | 'variants'
> & {
  priceInside: number;
  priceOutside: number;
  basePriceInside: number;
  basePriceOutside: number;
  originalPrice: number | null;
  discountStart: string | null;
  discountEnd: string | null;
  variants: SerializedProductVariant[];
};

export const visibleStorefrontProductWhere = {
  isActive: true,
  isArchived: false,
  isDraft: false,
  isDeleted: false,
} as const;

function normalizeVariants(
  rawVariants: Prisma.JsonValue | SerializedProductVariant[] | null | undefined
): SerializedProductVariant[] {
  if (!Array.isArray(rawVariants)) return [];
  return (rawVariants as unknown[])
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v)))
    .map((v) => ({
      name: typeof v.name === 'string' ? v.name.trim() : '',
      ...(typeof v.sku === 'string' && v.sku.trim() ? { sku: v.sku.trim() } : {}),
      ...(typeof v.priceInside === 'number' && Number.isFinite(v.priceInside)
        ? { priceInside: v.priceInside }
        : {}),
      ...(typeof v.priceOutside === 'number' && Number.isFinite(v.priceOutside)
        ? { priceOutside: v.priceOutside }
        : {}),
      ...(typeof v.stock === 'number' && Number.isFinite(v.stock) ? { stock: v.stock } : {}),
    }))
    .filter((v) => v.name.length > 0);
}

export function serializeStorefrontProduct(
  product: StorefrontProductRecord,
  config: DiscountConfig
): StorefrontProduct {
  const baseInside = decimalToNumber(product.priceInside);
  const baseOutside =
    product.priceOutside !== undefined ? decimalToNumber(product.priceOutside) : baseInside;
  const originalPrice = decimalToNumberOrNull(product.originalPrice);

  return {
    ...product,
    variants: normalizeVariants(product.variants),
    priceInside: calculateDiscountedPrice(baseInside, product, config),
    priceOutside: calculateDiscountedPrice(baseOutside, product, config),
    basePriceInside: baseInside,
    basePriceOutside: baseOutside,
    originalPrice,
    discountStart: product.discountStart?.toISOString() ?? null,
    discountEnd: product.discountEnd?.toISOString() ?? null,
  };
}
