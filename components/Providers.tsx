'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { DEFAULT_LOCALE, type Locale, LOCALE_COOKIE_NAME, isLocale, translate } from '@/lib/i18n';
import { calculateDiscountedPrice } from '@/lib/settings';
import { SESSION_CHANGED_EVENT, readCachedSession, type SessionState } from '@/lib/session-client';

export interface ProductVariantOption {
  name: string;
  sku?: string;
  priceInside?: number;
  priceOutside?: number;
  stock?: number;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceInside: number;
  priceOutside: number;
  originalPrice?: number | null;
  category: string;
  images: string[];
  features: string[];
  stock: number;
  videoUrl?: string | null;
  sku?: string | null;
  discountPercent?: number;
  discountFixed?: number | null;
  discountStart?: string | null;
  discountEnd?: string | null;
  isFeatured?: boolean;
  isNew?: boolean;
  tags?: string[];
  variantLabel?: string | null;
  variants?: ProductVariantOption[];
}

export interface CartItem extends Product {
  quantity: number;
  lineKey?: string;
}

export interface SiteConfig {
  storeName: string;
  bannerText: string;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  languageToggleEnabled: boolean;
  showStockOnProduct: boolean;
  currencyCode: 'USD' | 'NPR';
  nprConversionRate: number;
  deliveryChargeInside: number;
  deliveryChargeOutside: number;
  freeDeliveryThreshold: number;
  codFee: number;
  expressDeliveryEnabled: boolean;
  estimatedDeliveryInside: string;
  estimatedDeliveryOutside: string;
  globalDiscountPercent: number;
  globalDiscountStart?: string | null;
  globalDiscountEnd?: string | null;
  allowStacking: boolean;
  contactPhone: string;
  contactEmail: string;
  contactAddress: string;
  whatsappNumber?: string | null;
  whatsappOrderEnabled?: boolean;
  whatsappTemplates?: Record<string, string> | unknown;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  tiktokUrl?: string | null;
  qrPaymentEnabled?: boolean;
  qrPaymentImageUrl?: string | null;
  qrPaymentInstructions?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  footerContent?: string | null;
  taxRatePercent?: number;
  taxIncludedInPrice?: boolean;
  noticeBarEnabled?: boolean;
  noticeBarText?: string | null;
  noticeBarStill?: boolean;
}

interface LocationContextType {
  isInsideValley: boolean;
  toggleLocation: () => void;
  setInsideValley: (isInside: boolean) => void;
}

interface CartContextType {
  items: CartItem[];
  addToCart: (product: Product, quantity: number) => void;
  removeFromCart: (productIdOrKey: string) => void;
  updateQuantity: (productIdOrKey: string, quantity: number) => void;
  clearCart: () => void;
  cartTotal: number;
  deliveryCharge: number;
  finalTotal: number;
  isCartOpen: boolean;
  setIsCartOpen: (isOpen: boolean) => void;
}

interface WishlistContextType {
  wishlistIds: string[];
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (productId: string) => Promise<void>;
}

interface ConfigContextType {
  config: SiteConfig;
}

interface I18nContextType {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const LocationContext = createContext<LocationContextType | null>(null);
const CartContext = createContext<CartContextType | null>(null);
const WishlistContext = createContext<WishlistContextType | null>(null);
const ConfigContext = createContext<ConfigContextType | null>(null);
const I18nContext = createContext<I18nContextType | null>(null);

function makeLineKey(id: string, variantLabel?: string | null) {
  return variantLabel ? `${id}::${variantLabel}` : id;
}

export const Providers = ({
  children,
  config,
  initialLocale,
}: {
  children?: React.ReactNode;
  config: SiteConfig;
  initialLocale: Locale;
}) => {
  const [liveConfig, setLiveConfig] = useState<SiteConfig>(config);
  const [isInsideValley, setInsideValleyState] = useState(true);
  const [items, setItems] = useState<CartItem[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const hasFreshSettingsRef = useRef(false);
  const wishlistIdsRef = useRef<string[]>([]);
  const prevAuthRef = useRef(false);

  useEffect(() => {
    wishlistIdsRef.current = wishlistIds;
  }, [wishlistIds]);

  useEffect(() => {
    const saved = localStorage.getItem('lm_cart');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setItems(
            parsed.map((item) => ({
              ...item,
              lineKey: item.lineKey || makeLineKey(item.id, item.variantLabel),
              priceInside: Number(item.priceInside) || 0,
              priceOutside: Number(item.priceOutside) || 0,
              originalPrice: item.originalPrice ? Number(item.originalPrice) || null : null,
            }))
          );
        }
      } catch {
        localStorage.removeItem('lm_cart');
      }
    }

    const savedWishlist = localStorage.getItem('lm_wishlist');
    if (savedWishlist) {
      try {
        const parsedWishlist = JSON.parse(savedWishlist);
        if (Array.isArray(parsedWishlist)) {
          setWishlistIds(parsedWishlist.filter((x): x is string => typeof x === 'string'));
        }
      } catch {
        localStorage.removeItem('lm_wishlist');
      }
    }

    const cached = readCachedSession();
    if (cached?.authenticated) {
      setIsAuthenticated(true);
    }

    setHydrated(true);

    // Background settings refresh for CDN-cached HTML without blocking page mount or admin routes
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      return;
    }
    try {
      const lastSync = Number(sessionStorage.getItem('lm_settings_sync_ts') || '0');
      if (lastSync > 0 && Date.now() - lastSync < 20_000) {
        return;
      }
    } catch {
      // Ignore sessionStorage restrictions
    }

    const syncTimer = window.setTimeout(() => {
      fetch('/api/settings')
        .then((res) => (res.ok ? res.json() : null))
        .then((fresh) => {
          if (fresh && typeof fresh === 'object' && fresh.storeName) {
            hasFreshSettingsRef.current = true;
            try {
              sessionStorage.setItem('lm_settings_sync_ts', String(Date.now()));
            } catch {
              // Ignore storage quota errors
            }
            setLiveConfig((prev) => ({
              ...prev,
              ...fresh,
              noticeBarText: prev.noticeBarText,
              noticeBarEnabled: prev.noticeBarEnabled,
              noticeBarStill: prev.noticeBarStill,
            }));
          }
        })
        .catch(() => {});
    }, 120);

    return () => window.clearTimeout(syncTimer);
  }, []);

  useEffect(() => {
    setLiveConfig((prev) =>
      hasFreshSettingsRef.current
        ? {
            ...prev,
            noticeBarText: config.noticeBarText,
            noticeBarEnabled: config.noticeBarEnabled,
            noticeBarStill: config.noticeBarStill,
          }
        : config
    );
  }, [config]);

  useEffect(() => {
    const onSessionChange = (ev: Event) => {
      const detail = (ev as CustomEvent<SessionState>).detail;
      const nextAuth = Boolean(detail?.authenticated);
      if (prevAuthRef.current && !nextAuth) {
        setWishlistIds([]);
        try {
          localStorage.removeItem('lm_wishlist');
        } catch {
          // Ignore storage error
        }
      }
      prevAuthRef.current = nextAuth;
      setIsAuthenticated(nextAuth);
    };
    window.addEventListener(SESSION_CHANGED_EVENT, onSessionChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onSessionChange);
  }, []);

  // Sync wishlist with server when authenticated (persisting guest items first)
  useEffect(() => {
    prevAuthRef.current = isAuthenticated;
    if (!isAuthenticated) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch('/api/user/wishlist');
        const data = res.ok ? await res.json() : null;
        if (cancelled || !data || !Array.isArray(data.items)) return;

        const serverIds: string[] = data.items.map((i: { productId: string }) => i.productId);
        const guestOnly = wishlistIdsRef.current.filter((id) => !serverIds.includes(id));

        if (guestOnly.length > 0) {
          const postRes = await fetch('/api/user/wishlist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productIds: guestOnly }),
          }).catch(() => null);
          const postedOk = Boolean(postRes?.ok);
          if (!cancelled) {
            setWishlistIds(postedOk ? Array.from(new Set([...serverIds, ...guestOnly])) : serverIds);
          }
          return;
        }

        if (!cancelled) {
          setWishlistIds(serverIds);
        }
      } catch {
        // Ignore transient sync failures
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem('lm_cart', JSON.stringify(items));
    if (items.length > 0) {
      if (!localStorage.getItem('lm_cart_updated_at')) {
        localStorage.setItem('lm_cart_updated_at', String(Date.now()));
      }
    } else {
      localStorage.removeItem('lm_cart_updated_at');
    }
  }, [items, hydrated]);

  useEffect(() => {
    if (hydrated) localStorage.setItem('lm_wishlist', JSON.stringify(wishlistIds));
  }, [wishlistIds, hydrated]);

  useEffect(() => {
    const cookieLocale = document.cookie
      .split('; ')
      .find((entry) => entry.startsWith(`${LOCALE_COOKIE_NAME}=`))
      ?.split('=')[1];

    if (isLocale(cookieLocale) && cookieLocale !== locale) {
      setLocaleState(cookieLocale);
      document.documentElement.lang = cookieLocale;
      return;
    }

    document.documentElement.lang = initialLocale || DEFAULT_LOCALE;
  }, [initialLocale, locale]);

  const toggleLocation = useCallback(() => setInsideValleyState((prev) => !prev), []);
  const setInsideValley = useCallback((val: boolean) => setInsideValleyState(val), []);
  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale);
    document.cookie = `${LOCALE_COOKIE_NAME}=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = nextLocale;
  }, []);

  const addToCart = useCallback((product: Product, quantity: number) => {
    const key = makeLineKey(product.id, product.variantLabel);
    const maxStock = Math.max(0, Number(product.stock) || 0);
    if (maxStock <= 0) return;

    const rawPriceSource = product as Product & {
      basePriceInside?: number;
      basePriceOutside?: number;
    };

    const sanitizedProduct = {
      ...product,
      lineKey: key,
      priceInside: Number(rawPriceSource.basePriceInside ?? product.priceInside) || 0,
      priceOutside: Number(rawPriceSource.basePriceOutside ?? product.priceOutside) || 0,
      originalPrice: product.originalPrice ? Number(product.originalPrice) || null : null,
      stock: maxStock,
    };

    setItems((prev) => {
      const existing = prev.find((item) => (item.lineKey || item.id) === key);
      if (existing) {
        const clampedQty = Math.min(maxStock, existing.quantity + Math.max(1, quantity));
        return prev.map((item) =>
          (item.lineKey || item.id) === key
            ? { ...sanitizedProduct, quantity: clampedQty }
            : item
        );
      }
      return [...prev, { ...sanitizedProduct, quantity: Math.min(maxStock, Math.max(1, quantity)) }];
    });
    setIsCartOpen(true);
  }, []);

  const removeFromCart = useCallback((productIdOrKey: string) => {
    setItems((prev) =>
      prev.filter((item) => (item.lineKey ? item.lineKey !== productIdOrKey : item.id !== productIdOrKey))
    );
  }, []);

  const updateQuantity = useCallback((productIdOrKey: string, qty: number) => {
    if (qty < 1) return;
    setItems((prev) =>
      prev.flatMap((item) => {
        const matches = item.lineKey ? item.lineKey === productIdOrKey : item.id === productIdOrKey;
        if (!matches) return [item];
        const maxStock = Math.max(0, Number(item.stock) || 0);
        if (maxStock <= 0) return [];
        return [{ ...item, quantity: Math.min(maxStock, qty) }];
      })
    );
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  const toggleWishlist = useCallback(
    async (productId: string) => {
      const currentlyIn = wishlistIdsRef.current.includes(productId);
      setWishlistIds((prev) =>
        prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
      );

      if (isAuthenticated) {
        try {
          if (currentlyIn) {
            await fetch(`/api/user/wishlist?productId=${encodeURIComponent(productId)}`, {
              method: 'DELETE',
            });
          } else {
            await fetch('/api/user/wishlist', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ productId }),
            });
          }
        } catch {
          // Retain local state silently on transient network issue
        }
      }
    },
    [isAuthenticated]
  );

  const cartTotal = useMemo(() => {
    return items.reduce((sum, item) => {
      const price = isInsideValley ? item.priceInside : item.priceOutside;
      const basePrice = Number(price) || 0;
      const unitPrice = calculateDiscountedPrice(basePrice, item, liveConfig);
      return sum + unitPrice * item.quantity;
    }, 0);
  }, [items, isInsideValley, liveConfig]);

  const deliveryCharge = useMemo(
    () =>
      cartTotal >= liveConfig.freeDeliveryThreshold
        ? 0
        : isInsideValley
          ? liveConfig.deliveryChargeInside
          : liveConfig.deliveryChargeOutside,
    [
      cartTotal,
      liveConfig.freeDeliveryThreshold,
      liveConfig.deliveryChargeInside,
      liveConfig.deliveryChargeOutside,
      isInsideValley,
    ]
  );

  const finalTotal = useMemo(() => cartTotal + deliveryCharge, [cartTotal, deliveryCharge]);
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale]
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const configValue = useMemo(() => ({ config: liveConfig }), [liveConfig]);
  const i18nValue = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  const locationValue = useMemo(
    () => ({ isInsideValley, toggleLocation, setInsideValley }),
    [isInsideValley, toggleLocation, setInsideValley]
  );
  const wishlistValue = useMemo(
    () => ({ wishlistIds, isWishlisted, toggleWishlist }),
    [wishlistIds, isWishlisted, toggleWishlist]
  );
  const cartValue = useMemo(
    () => ({
      items,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      cartTotal,
      deliveryCharge,
      finalTotal,
      isCartOpen,
      setIsCartOpen,
    }),
    [
      items,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      cartTotal,
      deliveryCharge,
      finalTotal,
      isCartOpen,
      setIsCartOpen,
    ]
  );

  return (
    <ConfigContext.Provider value={configValue}>
      <I18nContext.Provider value={i18nValue}>
        <LocationContext.Provider value={locationValue}>
          <WishlistContext.Provider value={wishlistValue}>
            <CartContext.Provider value={cartValue}>{children}</CartContext.Provider>
          </WishlistContext.Provider>
        </LocationContext.Provider>
      </I18nContext.Provider>
    </ConfigContext.Provider>
  );
};

export const useLocationContext = () => {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocationContext missing');
  return ctx;
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart missing');
  return ctx;
};

export const useWishlist = () => {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist missing');
  return ctx;
};

export const useConfig = () => {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error('useConfig missing');
  return ctx.config;
};

export const useI18n = () => {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n missing');
  return ctx;
};
