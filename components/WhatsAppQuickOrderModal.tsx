'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, MessageCircle, Loader2, MapPin, Truck, ShieldCheck, AlertCircle } from 'lucide-react';
import { useCart, useConfig, useI18n, useLocationContext } from './Providers';
import { formatCurrency } from '@/lib/currency';
import { calculateDiscountedPrice } from '@/lib/settings';
import { getAreasForRegion, isCoreUrbanArea, SHIPPING_REGIONS } from '@/lib/region-data';
import { isValidNepalMobile, normalizeNepalPhone } from '@/lib/nepal-validation';
import { buildWhatsAppOrderMessage, buildWhatsAppUrl } from '@/lib/whatsapp';

export interface QuickOrderItem {
  id: string;
  name: string;
  priceInside: number;
  priceOutside: number;
  quantity: number;
  image?: string;
  variantLabel?: string | null;
  discountPercent?: number | null;
  discountFixed?: number | null;
  discountStart?: string | null;
  discountEnd?: string | null;
}

interface WhatsAppQuickOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: QuickOrderItem[];
  clearCartOnSuccess?: boolean;
  couponCode?: string;
}

export function WhatsAppQuickOrderModal({
  isOpen,
  onClose,
  items,
  clearCartOnSuccess = false,
  couponCode,
}: WhatsAppQuickOrderModalProps) {
  const router = useRouter();
  const config = useConfig();
  const { locale } = useI18n();
  const { isInsideValley, setInsideValley } = useLocationContext();
  const { clearCart } = useCart();

  const isNe = locale === 'ne';
  const provinces = useMemo(() => Object.keys(SHIPPING_REGIONS), []);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [province, setProvince] = useState(() => (isInsideValley ? 'Bagmati' : 'Gandaki'));
  const [district, setDistrict] = useState(() => (isInsideValley ? 'Kathmandu' : 'Kaski'));
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sessionIdempotencyKey, setSessionIdempotencyKey] = useState(
    () => `wa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  const districts = useMemo(() => getAreasForRegion(province), [province]);

  useEffect(() => {
    if (isOpen) {
      setSessionIdempotencyKey(`wa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      setError('');
      setProvince(isInsideValley ? 'Bagmati' : 'Gandaki');
      setDistrict(isInsideValley ? 'Kathmandu' : 'Kaski');
    }
    // Sync location fields only when the modal opens, letting user district changes drive zone thereafter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (district) {
      setInsideValley(isCoreUrbanArea(district));
    }
  }, [district, setInsideValley]);

  useEffect(() => {
    if (!districts.includes(district)) {
      setDistrict(districts[0] || '');
    }
  }, [districts, district]);

  if (!isOpen) return null;

  const lineUnitPrice = (item: QuickOrderItem) => {
    const raw = isInsideValley ? Number(item.priceInside) || 0 : Number(item.priceOutside) || 0;
    return calculateDiscountedPrice(raw, item as any, config as any);
  };

  const subtotal = items.reduce((sum, item) => sum + lineUnitPrice(item) * item.quantity, 0);

  const deliveryCharge =
    subtotal >= config.freeDeliveryThreshold
      ? 0
      : isInsideValley
      ? config.deliveryChargeInside
      : config.deliveryChargeOutside;

  const codFee = config.codFee || 0;
  const taxRate = Number(config.taxRatePercent) || 0;
  const extraTax =
    taxRate > 0 && config.taxIncludedInPrice === false
      ? Math.round(subtotal * (taxRate / 100) * 100) / 100
      : 0;
  const total = Math.round((subtotal + deliveryCharge + codFee + extraTax) * 100) / 100;
  const formatPrice = (amount: number) => formatCurrency(amount, config.currencyCode);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || items.length === 0) return;
    setError('');

    const trimmedName = customerName.trim();
    const normalizedPhone = normalizeNepalPhone(phone);
    const trimmedAddress = address.trim();

    if (!trimmedName) {
      setError(isNe ? 'कृपया पूरा नाम लेख्नुहोस्।' : 'Please enter your full name.');
      return;
    }
    if (!isValidNepalMobile(normalizedPhone)) {
      setError(
        isNe
          ? 'कृपया मान्य १० अंकको नेपाल मोबाइल नम्बर लेख्नुहोस् (98XXXXXXXX)।'
          : 'Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX).'
      );
      return;
    }
    if (!trimmedAddress) {
      setError(isNe ? 'कृपया डेलिभरी ठेगाना लेख्नुहोस्।' : 'Please enter your street/tole address.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: trimmedName,
          phone: normalizedPhone,
          province,
          district,
          address: trimmedAddress,
          landmark: landmark.trim() || undefined,
          notes: notes.trim() || undefined,
          isInsideValley,
          orderSource: 'WHATSAPP',
          paymentMethod: 'COD',
          idempotencyKey: sessionIdempotencyKey,
          couponCode: couponCode || undefined,
          items: items.map((item) => ({
            productId: item.id,
            quantity: item.quantity,
            variantLabel: item.variantLabel || undefined,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not place WhatsApp order.');
      }

      const waMessage = buildWhatsAppOrderMessage({
        orderId: data.id,
        customerName: trimmedName,
        phone: normalizedPhone,
        province,
        district,
        address: trimmedAddress,
        landmark: landmark.trim() || undefined,
        notes: notes.trim() || undefined,
        isInsideValley,
        paymentMethod: 'COD',
        couponCode: data.couponCode,
        couponDiscount: data.couponDiscount,
        deliveryCharge: Number(data.deliveryFee ?? deliveryCharge + codFee),
        total: Number(data.total ?? total),
        currencyCode: config.currencyCode,
        storeName: config.storeName,
        templates: config.whatsappTemplates,
        items: items.map((item) => ({
          name: `${item.name}${item.variantLabel ? ` (${item.variantLabel})` : ''}`,
          quantity: item.quantity,
          unitPrice: lineUnitPrice(item),
        })),
      });

      const waUrl = buildWhatsAppUrl(config.whatsappNumber, waMessage);
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      if (clearCartOnSuccess) {
        clearCart();
      }
      onClose();
      router.push(`/order-confirmation/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit order.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isNe ? 'व्हाट्सएप अर्डर' : 'Express WhatsApp Order'}
    >
      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-lg bg-[#FDFCFB] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 max-h-[92vh] flex flex-col overflow-hidden animate-fade-in-up">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#1C1917] to-[#3D2616] text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#25D366] flex items-center justify-center shadow-lg">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-bold tracking-tight">
                {isNe ? 'व्हाट्सएप बाट तुरुन्त अर्डर गर्नुहोस्' : 'Express WhatsApp Order'}
              </h2>
              <p className="text-[11px] text-stone-300">
                {isNe ? 'अर्डर सेभ हुन्छ र सिधै WhatsApp खुल्छ' : 'Saves your order & opens WhatsApp with your slip'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/10 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {/* Summary */}
          <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200/80 space-y-2">
            {items.map((item) => (
              <div key={`${item.id}::${item.variantLabel || ''}`} className="flex justify-between text-xs text-stone-700 gap-2">
                <span className="font-medium truncate">
                  {item.quantity}x {item.name}
                  {item.variantLabel ? ` (${item.variantLabel})` : ''}
                </span>
                <span className="font-bold whitespace-nowrap">
                  {formatPrice(lineUnitPrice(item) * item.quantity)}
                </span>
              </div>
            ))}
            <div className="pt-2 border-t border-stone-200 flex justify-between text-xs text-stone-500">
              <span className="flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-amber-600" />
                {isInsideValley
                  ? `Inside Valley (${config.estimatedDeliveryInside || '1-2 days'})`
                  : `Outside Valley (${config.estimatedDeliveryOutside || '3-5 days'})`}
              </span>
              <span className="font-bold text-stone-700">
                {deliveryCharge === 0 ? 'FREE' : formatPrice(deliveryCharge)}
              </span>
            </div>
            {codFee > 0 && (
              <div className="flex justify-between text-xs text-stone-500">
                <span>COD Fee</span>
                <span className="font-bold text-stone-700">{formatPrice(codFee)}</span>
              </div>
            )}
            {extraTax > 0 && (
              <div className="flex justify-between text-xs text-stone-500">
                <span>Tax / VAT ({taxRate}%)</span>
                <span className="font-bold text-stone-700">{formatPrice(extraTax)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-stone-900">
              <span>{isNe ? 'कुल जम्मा (COD)' : 'Total Payable (COD)'}</span>
              <span className="text-amber-700">{formatPrice(total)}</span>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isNe ? 'पूरा नाम *' : 'Full Name *'}
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={isNe ? 'उदाहरण: सीता खड्का' : 'e.g. Aavya Sharma'}
                className="w-full px-3.5 py-2.5 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isNe ? 'मोबाइल नम्बर *' : 'Mobile Number *'}
              </label>
              <input
                type="tel"
                inputMode="tel"
                maxLength={18}
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d+\s-]/g, ''))}
                placeholder="98XXXXXXXX"
                className="w-full px-3.5 py-2.5 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isNe ? 'प्रदेश *' : 'Province *'}
              </label>
              <select
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
              >
                {provinces.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isNe ? 'जिल्ला / शहर *' : 'District / City *'}
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
              >
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              {isNe ? 'ठेगाना / टोल *' : 'Street / Tole Address *'}
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-stone-400 absolute left-3 top-3 pointer-events-none" />
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={isNe ? 'उदाहरण: नयाँ बानेश्वर, वडा १०' : 'e.g. New Baneshwor, Ward 10'}
                className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isNe ? 'नजिकैको ल्यान्डमार्क' : 'Landmark (Optional)'}
              </label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder={isNe ? 'मन्दिर / चोक नजिकै' : 'Near chowk / temple'}
                className="w-full px-3.5 py-2.5 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isNe ? 'नोट' : 'Delivery Note (Optional)'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isNe ? 'कुनै विशेष समय?' : 'Call before delivery'}
                className="w-full px-3.5 py-2.5 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-5 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <MessageCircle className="w-5 h-5" />
                {isNe ? 'WhatsApp मा अर्डर पठाउनुहोस्' : 'Confirm & Send via WhatsApp'}
              </>
            )}
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-stone-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            {isNe
              ? 'कुनै अनलाइन भुक्तानी आवश्यक छैन — Cash on Delivery उपलब्ध छ'
              : 'No advance payment required • Cash on Delivery across Nepal'}
          </p>
        </form>
      </div>
    </div>
  );
}
