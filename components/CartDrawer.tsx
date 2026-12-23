'use client';
import { useState, useEffect } from 'react';
import { useCart, useLocationContext, useConfig, useI18n } from './Providers';
import { X, ShoppingBag, Minus, Plus, MessageCircle, MapPin, Clock3 } from 'lucide-react';
import Link from 'next/link';
import { OptimizedImage } from './OptimizedImage';
import dynamic from 'next/dynamic';
import { formatCurrency } from '@/lib/currency';
import { calculateDiscountedPrice } from '@/lib/settings';

const WhatsAppQuickOrderModal = dynamic(
  () => import('./WhatsAppQuickOrderModal').then((mod) => mod.WhatsAppQuickOrderModal),
  { ssr: false }
);

export const CartDrawer = () => {
  const { items, removeFromCart, updateQuantity, cartTotal, isCartOpen, setIsCartOpen } = useCart();
  const { isInsideValley, setInsideValley } = useLocationContext();
  const config = useConfig();
  const { t, locale } = useI18n();
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [showSavedBagBanner, setShowSavedBagBanner] = useState(false);

  useEffect(() => {
    if (!isCartOpen || items.length === 0) return;
    try {
      const savedTs = Number(localStorage.getItem('lm_cart_updated_at') || '0');
      if (savedTs > 0 && Date.now() - savedTs >= 30 * 60_000) {
        setShowSavedBagBanner(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [isCartOpen, items.length]);

  useEffect(() => {
    if (!isCartOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCartOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCartOpen, setIsCartOpen]);

  const formatPrice = (amount: number) => formatCurrency(amount, config.currencyCode);
  const isNe = locale === 'ne';

  const remainingForFreeDelivery = Math.max(0, config.freeDeliveryThreshold - cartTotal);
  const progressPercent =
    config.freeDeliveryThreshold > 0
      ? Math.min(100, (cartTotal / config.freeDeliveryThreshold) * 100)
      : 100;

  if (!isCartOpen && !waModalOpen) return null;

  return (
    <>
      {isCartOpen && (
        <div className="fixed inset-0 z-[90] flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Bag">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setIsCartOpen(false)} />
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-slide-in-right">
            <div className="p-5 border-b flex justify-between items-center bg-stone-50">
              <h2 className="font-serif text-xl font-bold text-stone-900">
                {t('cart.yourBag')} ({items.length})
              </h2>
              <button
                type="button"
                aria-label="Close cart drawer"
                onClick={() => setIsCartOpen(false)}
                className="p-2 hover:bg-stone-200 rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {items.length > 0 && (
              <div className="bg-amber-50/50 p-4 border-b border-amber-100 space-y-3">
                <div>
                  <div className="flex justify-between text-[11px] font-bold text-amber-900 mb-2 uppercase tracking-wide">
                    <span>
                      {remainingForFreeDelivery > 0
                        ? t('cart.addForFreeDelivery', { amount: formatPrice(remainingForFreeDelivery) })
                        : t('cart.unlockedFreeDelivery')}
                    </span>
                    <span>{Math.round(progressPercent)}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-amber-200/50 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-600 rounded-full transition-all duration-500 ease-out"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className="flex items-center gap-1 text-stone-600 font-semibold">
                    <MapPin className="w-3 h-3 text-amber-700" /> Delivery Zone:
                  </span>
                  <div className="inline-flex rounded-lg border border-amber-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setInsideValley(true)}
                      className={`px-2 py-0.5 font-bold ${isInsideValley ? 'bg-stone-900 text-white' : 'text-stone-600'}`}
                    >
                      Inside Valley
                    </button>
                    <button
                      type="button"
                      onClick={() => setInsideValley(false)}
                      className={`px-2 py-0.5 font-bold ${!isInsideValley ? 'bg-stone-900 text-white' : 'text-stone-600'}`}
                    >
                      Outside
                    </button>
                  </div>
                </div>
                {showSavedBagBanner && (
                  <div className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Clock3 className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      Your saved items are still available — complete checkout before stock sells out.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSavedBagBanner(false)}
                      className="text-stone-400 hover:text-stone-700 font-bold"
                      aria-label="Dismiss reminder"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
                  <ShoppingBag className="w-16 h-16 text-stone-200" />
                  <p className="text-stone-500 font-medium">{t('cart.emptyBag')}</p>
                  <Link
                    href="/shop"
                    onClick={() => setIsCartOpen(false)}
                    className="px-6 py-2 border-2 border-amber-600 text-amber-700 rounded-xl hover:bg-amber-50"
                  >
                    {t('cart.startShopping')}
                  </Link>
                </div>
              ) : (
                items.map((item) => {
                  const key = item.lineKey || item.id;
                  const basePrice = isInsideValley ? item.priceInside : item.priceOutside;
                  const unitPrice = calculateDiscountedPrice(Number(basePrice) || 0, item, config);

                  return (
                    <div key={key} className="flex gap-4 group">
                      <div className="w-20 h-20 bg-stone-100 rounded-lg overflow-hidden flex-shrink-0">
                        <OptimizedImage
                          src={item.images?.[0]}
                          alt={item.name}
                          width={80}
                          height={80}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col justify-between py-1">
                        <div>
                          <h3 className="font-bold text-stone-900 truncate pr-4">{item.name}</h3>
                          <p className="text-xs text-stone-500 uppercase tracking-wide">
                            {item.category}
                            {item.variantLabel ? ` • ${item.variantLabel}` : ''}
                          </p>
                          {item.stock < 5 && item.stock > 0 && (
                            <p className="text-[10px] font-bold text-red-600 mt-0.5">
                              {t('cart.onlyLeft', { count: item.stock })}
                            </p>
                          )}
                        </div>
                        <div className="flex justify-between items-end">
                          <div className="flex items-center border border-stone-200 rounded-lg bg-white">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${item.name}`}
                              onClick={() => updateQuantity(key, item.quantity - 1)}
                              className="p-1 hover:text-amber-600 disabled:opacity-30"
                              disabled={item.quantity <= 1}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${item.name}`}
                              onClick={() => updateQuantity(key, item.quantity + 1)}
                              className="p-1 hover:text-amber-600 disabled:opacity-30"
                              disabled={item.quantity >= item.stock}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-stone-900">
                              {formatPrice(unitPrice * item.quantity)}
                            </p>
                            <button
                              type="button"
                              onClick={() => removeFromCart(key)}
                              className="text-[10px] text-red-500 hover:text-red-700 underline mt-1"
                            >
                              {t('cart.remove')}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {items.length > 0 && (
              <div className="p-6 bg-stone-50 border-t border-stone-100 space-y-3">
                <div className="flex justify-between text-lg font-bold text-stone-900">
                  <span>{t('cart.subtotal')}</span>
                  <span>{formatPrice(cartTotal)}</span>
                </div>
                <p className="text-xs text-stone-500 text-center">{t('cart.shippingAtCheckout')}</p>
                <Link
                  href="/checkout"
                  onClick={() => setIsCartOpen(false)}
                  className="w-full block text-center px-6 py-4 rounded-2xl bg-gradient-to-r from-[#5C3A21] to-[#C7782A] text-white shadow-lg font-bold hover:brightness-105 transition-all"
                >
                  {t('cart.checkoutNow').toUpperCase()}
                </Link>
                {config.whatsappOrderEnabled !== false && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCartOpen(false);
                      setWaModalOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl border-2 border-[#25D366] text-[#128C7E] bg-emerald-50/60 hover:bg-emerald-50 font-bold text-sm transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 text-[#25D366]" />
                    {isNe ? 'WHATSAPP बाट अर्डर गर्नुहोस्' : 'ORDER VIA WHATSAPP'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {waModalOpen && (
        <WhatsAppQuickOrderModal
          isOpen={waModalOpen}
          onClose={() => setWaModalOpen(false)}
          clearCartOnSuccess
          items={items.map((item) => ({
            id: item.id,
            name: item.name,
            priceInside: item.priceInside,
            priceOutside: item.priceOutside,
            quantity: item.quantity,
            image: item.images?.[0],
            variantLabel: item.variantLabel || null,
            discountPercent: item.discountPercent,
            discountFixed: item.discountFixed,
            discountStart: item.discountStart ? String(item.discountStart) : null,
            discountEnd: item.discountEnd ? String(item.discountEnd) : null,
          }))}
        />
      )}
    </>
  );
};
