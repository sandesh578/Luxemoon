import { Prisma } from '@prisma/client';
import { calculateDiscountedPrice } from './settings';
import { decimalToNumber, decimalToNumberOrNull } from './decimal';

export const storefrontProductSelect = {
  id: true,
  slug: true,
  name: true,
  images: true,
  priceInside: true,
  priceOutside: true,
  originalPrice: true,
  stock: true,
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
  'priceInside' | 'priceOutside' | 'originalPrice' | 'discountStart' | 'discountEnd'
> & {
  priceInside: number;
  priceOutside: number;
  basePriceInside: number;
  basePriceOutside: number;
  originalPrice: number | null;
  discountStart: string | null;
  discountEnd: string | null;
};

export const visibleStorefrontProductWhere = {
  isActive: true,
  isArchived: false,
  isDraft: false,
  isDeleted: false,
} as const;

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
    priceInside: calculateDiscountedPrice(baseInside, product, config),
    priceOutside: calculateDiscountedPrice(baseOutside, product, config),
    basePriceInside: baseInside,
    basePriceOutside: baseOutside,
    originalPrice,
    discountStart: product.discountStart?.toISOString() ?? null,
    discountEnd: product.discountEnd?.toISOString() ?? null,
  };
}
