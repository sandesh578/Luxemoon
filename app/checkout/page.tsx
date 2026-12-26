'use client';

import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCart, useLocationContext, useConfig, useI18n } from '@/components/Providers';
import { getOrFetchSession } from '@/lib/session-client';
import { useRouter } from 'next/navigation';
import { Loader2, Truck, AlertCircle, Navigation2, User, Phone, Mail, MapPin, QrCode, Banknote } from 'lucide-react';
import { getAreasForRegion, isCoreUrbanArea, SHIPPING_REGIONS } from '@/lib/region-data';
import { isValidNepalMobile, normalizeNepalPhone } from '@/lib/nepal-validation';

type CheckoutField =
  | 'customerName'
  | 'phone'
  | 'address'
  | 'province'
  | 'district'
  | 'deliveryZone';


const AddressAutocompleteField = dynamic(() => import('@/components/checkout/AddressAutocompleteField'));
const CheckoutSummary = dynamic(() => import('@/components/checkout/CheckoutSummary'));

export default function CheckoutPage() {
  const { items, cartTotal, clearCart } = useCart();
  const { isInsideValley, setInsideValley } = useLocationContext();
  const config = useConfig();
  const { locale } = useI18n();
  const router = useRouter();

  const isNe = locale === 'ne';
  const copy = {
    checkout: isNe ? 'चेकआउट' : 'Checkout',
    contactInfo: isNe ? 'सम्पर्क जानकारी' : 'Contact Information',
    fullName: isNe ? 'पूरा नाम' : 'Full Name',
    phone: isNe ? 'फोन' : 'Phone',
    emailOptional: isNe ? 'इमेल (ऐच्छिक)' : 'Email (optional)',
    fullNamePlaceholder: isNe ? 'उदाहरण: सीता खड्का' : 'e.g. Aavya Sharma',
    phonePlaceholder: '98XXXXXXXX',
    emailPlaceholder: isNe ? 'तपाईंको इमेल' : 'your@email.com',
    deliveryAddress: isNe ? 'डेलिभरी ठेगाना' : 'Delivery Address',
    insideValley: isNe ? 'काठमाडौं उपत्यका' : 'Kathmandu Valley',
    outsideValley: isNe ? 'उपत्यका बाहिर' : 'Outside Kathmandu Valley',
    insideDesc: isNe ? 'काठमाडौं, ललितपुर र भक्तपुरमा छिटो डेलिभरी।' : 'Kathmandu, Lalitpur & Bhaktapur fast delivery.',
    outsideDesc: isNe ? 'अन्य ७४ जिल्लामा भरपर्दो कुरियर सेवा।' : 'Other 74 districts via trusted courier partners.',
    province: isNe ? 'प्रदेश / राज्य' : 'Province / State',
    district: isNe ? 'जिल्ला / शहर' : 'District / City',
    selectProvince: isNe ? 'प्रदेश छान्नुहोस्' : 'Select Province',
    selectDistrict: isNe ? 'जिल्ला छान्नुहोस्' : 'Select District',
    selectProvinceFirst: isNe ? 'पहिले प्रदेश छान्नुहोस्' : 'Select province first',
    fullAddress: isNe ? 'पूरा ठेगाना' : 'Full Address',
    addressPlaceholder: isNe ? 'टोल, घर नम्बर, क्षेत्र' : 'Street, house number, area',
    addressHint: isNe ? 'क्षेत्र टाइप गर्न सुरु गर्नुहोस्' : 'Start typing your area',
    locationSaved: isNe ? 'यो ठेगानाको लोकेशन सुरक्षित गरियो।' : 'Location pin saved for this address.',
    landmark: isNe ? 'ल्यान्डमार्क' : 'Landmark',
    notes: isNe ? 'अर्डर नोट' : 'Order Notes',
    nearPlaceholder: isNe ? 'नजिकै...' : 'Near...',
    specialInstructions: isNe ? 'विशेष निर्देशन' : 'Any special instructions',
    summary: isNe ? 'अर्डर सारांश' : 'Order Summary',
    qty: isNe ? 'परिमाण' : 'Qty',
    promoCode: isNe ? 'प्रोमो कोड' : 'Promo Code',
    enterCode: isNe ? 'कोड लेख्नुहोस्' : 'Enter code',
    remove: isNe ? 'हटाउनुहोस्' : 'Remove',
    apply: isNe ? 'लागु गर्नुहोस्' : 'Apply',
    itemsTotal: isNe ? 'सामान जम्मा' : 'Items Total',
    savings: isNe ? 'बचत' : 'Bulk/Promo Savings',
    coupon: isNe ? 'कुपन' : 'Coupon',
    deliveryCharge: isNe ? 'डेलिभरी शुल्क' : 'Delivery Charge',
    free: isNe ? 'निःशुल्क' : 'Free',
    codFee: isNe ? 'COD शुल्क' : 'COD Fee',
    estDelivery: isNe ? 'अनुमानित डेलिभरी' : 'Est. delivery',
    finalTotal: isNe ? 'अन्तिम कुल' : 'Final Total',
    almostThereTitle: isNe ? 'हामी लगभग पुगेका छौं।' : "We're almost there.",
    almostThereBody: isNe ? 'अर्डर पूरा गर्न हाइलाइट भएका विवरण जाँच गर्नुहोस्।' : 'Please review the highlighted fields to complete your order.',
    placeOrder: isNe ? 'अर्डर गर्नुहोस् (क्यास अन डेलिभरी)' : 'Place Order (Cash on Delivery)',
    thanks: isNe ? 'Luxe Moon छान्नु भएकोमा धन्यवाद।' : 'Thank you for choosing Luxe Moon.',
    termsNote: isNe ? 'अर्डर राखेर तपाईंले हाम्रो नियम तथा सर्तहरू स्वीकार गर्नुहुन्छ।' : 'By placing your order, you agree to our terms & conditions',
    emptyBag: isNe ? 'तपाईंको ब्याग खाली छ' : 'Your cart is empty',
    continueShopping: isNe ? 'किनमेल जारी राख्नुहोस्' : 'Continue Shopping',
    valleyText: isNe ? 'प्रमुख शहर' : 'Major Cities',
    outsideText: isNe ? 'अन्य क्षेत्र' : 'Other Regions',
    couldntFetchAddress: isNe ? 'अहिले सुझाव ल्याउन सकेनौं। कृपया ठेगाना हातैले लेख्नुहोस्।' : 'We couldnt fetch suggestions right now. Please enter your address manually.',
  } as const;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CheckoutField, string>>>({});
  const [showValidationSummary, setShowValidationSummary] = useState(false);

  const [appliedCouponCode, setAppliedCouponCode] = useState<string | undefined>(undefined);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'QR_FONEPAY' | 'QR_ESEWA'>('COD');
  const [paymentReference, setPaymentReference] = useState('');
  const [idempotencyKey] = useState(
    () => `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );

  const [form, setForm] = useState(() => ({
    customerName: '',
    phone: '',
    email: '',
    province: isInsideValley ? 'Bagmati' : 'Gandaki',
    district: isInsideValley ? 'Kathmandu' : 'Kaski',
    address: '',
    landmark: '',
    notes: '',
    website: '',
  }));
  const [deliveryZone, setDeliveryZone] = useState<'inside' | 'outside' | ''>(() =>
    isInsideValley ? 'inside' : 'outside'
  );

  const provinces = useMemo(() => Object.keys(SHIPPING_REGIONS), []);
  const districts = useMemo(() => getAreasForRegion(form.province), [form.province]);

  // Auto-fill from user's default address (only when logged in, avoiding 401 console errors for guests)
  useEffect(() => {
    (async () => {
      try {
        const session = await getOrFetchSession();
        if (!session?.authenticated) return;

        const [addrRes, profileRes] = await Promise.all([
          fetch('/api/user/addresses'),
          fetch('/api/user/profile'),
        ]);
        const addresses = addrRes.ok ? await addrRes.json().catch(() => []) : [];
        const profile = profileRes.ok ? await profileRes.json().catch(() => null) : null;
        if (!Array.isArray(addresses) && !profile) return;
        const defaultAddr = Array.isArray(addresses)
          ? addresses.find((a: any) => a.isDefault) || addresses[0]
          : null;
        if (defaultAddr) {
          setForm(prev => ({
            ...prev,
            customerName: prev.customerName || defaultAddr.fullName || '',
            phone: prev.phone || defaultAddr.phone || '',
            email: prev.email || profile?.email || '',
            province: defaultAddr.province || prev.province,
            district: defaultAddr.district || prev.district,
            address: prev.address || defaultAddr.address || '',
            landmark: prev.landmark || defaultAddr.landmark || '',
          }));
        } else if (profile) {
          setForm(prev => ({
            ...prev,
            customerName: prev.customerName || profile.name || '',
            phone: prev.phone || profile.phone || '',
            email: prev.email || profile.email || '',
          }));
        }
      } catch {
        // Not logged in — guest checkout continues
      }
    })();
  }, []);

  // Auto-detect valley when district changes
  useEffect(() => {
    if (form.district) {
      const inValley = isCoreUrbanArea(form.district);
      setInsideValley(inValley);
      setDeliveryZone(inValley ? 'inside' : 'outside');
    }
  }, [form.district, setInsideValley]);

  // Keep local deliveryZone & province/district consistent when CartDrawer toggles LocationContext
  useEffect(() => {
    setDeliveryZone(isInsideValley ? 'inside' : 'outside');
    setForm(prev => {
      if (!isInsideValley && prev.district && isCoreUrbanArea(prev.district)) {
        return { ...prev, province: 'Gandaki', district: 'Kaski' };
      }
      if (isInsideValley && prev.district && !isCoreUrbanArea(prev.district)) {
        return { ...prev, province: 'Bagmati', district: 'Kathmandu' };
      }
      return prev;
    });
  }, [isInsideValley]);

  // Auto-clear district when province changes
  useEffect(() => {
    const currentDistricts = getAreasForRegion(form.province);
    if (form.district && !currentDistricts.includes(form.district)) {
      setForm(prev => ({ ...prev, district: '' }));
    }
  }, [form.province, form.district]);


  const codFee = paymentMethod === 'COD' ? (config.codFee || 0) : 0;
  const estimatedDelivery = isInsideValley ? config.estimatedDeliveryInside : config.estimatedDeliveryOutside;

  const set = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: value }));

  const setFieldError = (field: CheckoutField, message?: string) => {
    setFieldErrors(prev => ({ ...prev, [field]: message }));
  };

  const fallbackFieldMessage = (field: CheckoutField): string => {
    if (field === 'customerName') return isNe ? 'कृपया तपाईंको पूरा नाम लेख्नुहोस् ताकि हामी सही व्यक्तिलाई डेलिभरी गर्न सकौं।' : 'Please enter your full name so we know who to deliver to.';
    if (field === 'phone') return isNe ? 'कृपया मान्य मोबाइल नम्बर लेख्नुहोस् (98XXXXXXXX)।' : 'Please enter a valid mobile number (98XXXXXXXX).';
    if (field === 'address') return isNe ? 'कृपया डेलिभरी ठेगाना लेख्नुहोस्।' : 'Kindly provide your delivery address.';
    if (field === 'province') return isNe ? 'कृपया प्रदेश छान्नुहोस्।' : 'Please select your province.';
    if (field === 'district') return isNe ? 'कृपया जिल्ला छान्नुहोस्।' : 'Please select your district.';
    if (field === 'deliveryZone') return isNe ? 'कृपया डेलिभरी स्थान छान्नुहोस्।' : 'Please select your delivery location.';
    return isNe ? 'कृपया यो विवरण जाँच गर्नुहोस्।' : 'Please check this field.';
  };


  const isFieldValid = (field: CheckoutField): boolean => {
    if (field === 'customerName') return form.customerName.trim().length >= 1;
    if (field === 'phone') return isValidNepalMobile(form.phone.trim());
    if (field === 'address') return form.address.trim().length >= 1;
    if (field === 'province') return form.province.trim().length >= 1;
    if (field === 'district') return form.district.trim().length >= 1;
    return deliveryZone === 'inside' || deliveryZone === 'outside';
  };

  const validateField = (field: CheckoutField): boolean => {
    if (isFieldValid(field)) {
      setFieldError(field, undefined);
      return true;
    }
    setFieldError(field, fallbackFieldMessage(field));
    return false;
  };

  const validateForm = (): boolean => {
    const fields: CheckoutField[] = [
      'customerName',
      'phone',
      'address',
      'province',
      'district',
      'deliveryZone',
    ];
    const nextErrors: Partial<Record<CheckoutField, string>> = {};
    for (const field of fields) {
      if (!isFieldValid(field)) {
        nextErrors[field] = fallbackFieldMessage(field);
      }
    }
    if (Object.keys(nextErrors).length === 0) {
      setFieldErrors({});
      setShowValidationSummary(false);
      return true;
    }
    setFieldErrors(nextErrors);
    setShowValidationSummary(true);
    return false;
  };


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;
    if (loading) return;
    setError('');
    if (!validateForm()) return;
    setLoading(true);

    try {
      const normalizedPhone = normalizeNepalPhone(form.phone);
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          phone: normalizedPhone,
          isInsideValley: deliveryZone === 'inside',
          orderSource: 'WEB',
          paymentMethod,
          paymentReference: paymentMethod !== 'COD' && paymentReference.trim() ? paymentReference.trim() : undefined,
          idempotencyKey,
          items: items.map(i => ({
            productId: i.id,
            quantity: i.quantity,
            variantLabel: i.variantLabel || undefined,
          })),
          couponCode: appliedCouponCode || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (Array.isArray(data?.details)) {
          const nextErrors: Partial<Record<CheckoutField, string>> = {};
          data.details.forEach((d: { path?: string[]; message?: string }) => {
            const field = d?.path?.[0] as CheckoutField | undefined;
            if (field && d.message && !nextErrors[field]) nextErrors[field] = d.message;
          });
          if (Object.keys(nextErrors).length > 0) {
            setFieldErrors(prev => ({ ...prev, ...nextErrors }));
            setShowValidationSummary(true);
          }
        }
        throw new Error(data.error || 'Just one more detail to complete your order.');
      }

      clearCart();
      router.push(`/order-confirmation/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Just one more detail to complete your order.');
    } finally {
      setLoading(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="bg-[#FAF8F5] min-h-[70vh] flex items-center justify-center px-4 py-16">
        <div className="max-w-lg w-full bg-white rounded-[28px] border border-stone-200/85 p-10 sm:p-14 text-center space-y-4 shadow-[var(--lm-shadow-soft)]">
          <div className="w-12 h-12 rounded-2xl bg-[#FBF7F1] border border-stone-200/70 flex items-center justify-center mx-auto text-[#C68A3C]">
            <Truck className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#2E1F15]">{copy.emptyBag}</h1>
          <p className="text-sm text-[#5C3A21]/80 max-w-sm mx-auto">
            Add your Luxe Moon Nano Botox haircare ritual to your bag to continue to Cash on Delivery or QR checkout.
          </p>
          <Link
            href="/shop"
            className="inline-flex items-center justify-center px-8 py-3 bg-[#2E1F15] text-[#FDFCFB] rounded-full text-xs font-bold uppercase tracking-[0.14em] hover:bg-[#4A3222] transition-colors"
          >
            {copy.continueShopping}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-12 min-h-screen">
      <h1 className="font-serif text-3xl font-bold text-stone-900 mb-8">{copy.checkout}</h1>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
        {/* Form */}
        <div className="lg:col-span-3">
          <form id="checkout-form" onSubmit={handleSubmit} className="space-y-6">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-stone-200 space-y-4">
              <h2 className="text-lg font-bold text-stone-800">{copy.contactInfo}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">{copy.fullName} *</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input required className={`w-full p-2.5 pl-9 border rounded-lg ${fieldErrors.customerName ? 'border-red-300 bg-red-50/30' : 'border-stone-200'}`} value={form.customerName} onChange={e => { set('customerName', e.target.value); if (fieldErrors.customerName) validateField('customerName'); }} onBlur={() => validateField('customerName')} placeholder={copy.fullNamePlaceholder} />
                  </div>
                  {fieldErrors.customerName && <p className="text-xs text-red-600 mt-1">{fieldErrors.customerName}</p>}
                </div>
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">{copy.phone} *</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input required type="tel" inputMode="tel" maxLength={18} className={`w-full p-2.5 pl-9 border rounded-lg ${fieldErrors.phone ? 'border-red-300 bg-red-50/30' : 'border-stone-200'}`} value={form.phone} onChange={e => { set('phone', e.target.value.replace(/[^\d+\s-]/g, '')); if (fieldErrors.phone) validateField('phone'); }} onBlur={() => validateField('phone')} placeholder={copy.phonePlaceholder} />
                  </div>
                  {fieldErrors.phone && <p className="text-xs text-red-600 mt-1">{fieldErrors.phone}</p>}
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold text-stone-600 mb-1">{copy.emailOptional}</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input type="email" pattern="[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$" title="Please enter a valid email address" className="w-full p-2.5 pl-9 border border-stone-200 rounded-lg" value={form.email} onChange={e => set('email', e.target.value)} placeholder={copy.emailPlaceholder} />
                </div>
              </div>
              <input type="text" name="website" className="hidden" tabIndex={-1} autoComplete="off" value={form.website} onChange={e => set('website', e.target.value)} />
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-stone-200 space-y-4">
              <h2 className="text-lg font-bold text-stone-800">{copy.deliveryAddress}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryZone('inside');
                    setInsideValley(true);
                    if (!isCoreUrbanArea(form.district)) {
                      setForm(prev => ({ ...prev, province: 'Bagmati', district: 'Kathmandu' }));
                    }
                    validateField('deliveryZone');
                  }}
                  className={`text-left p-4 rounded-xl border transition-all ${deliveryZone === 'inside' ? 'border-amber-500 bg-amber-50 shadow-md shadow-amber-100' : 'border-stone-200 bg-white hover:border-amber-200'}`}
                >
                  <div className="flex items-center gap-2 font-bold text-stone-800"><Truck className="w-4 h-4 text-amber-600" /> {copy.insideValley}</div>
                  <p className="text-xs text-stone-500 mt-1">{copy.insideDesc}</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryZone('outside');
                    setInsideValley(false);
                    if (isCoreUrbanArea(form.district)) {
                      setForm(prev => ({ ...prev, province: 'Gandaki', district: 'Kaski' }));
                    }
                    validateField('deliveryZone');
                  }}
                  className={`text-left p-4 rounded-xl border transition-all ${deliveryZone === 'outside' ? 'border-amber-500 bg-amber-50 shadow-md shadow-amber-100' : 'border-stone-200 bg-white hover:border-amber-200'}`}
                >
                  <div className="flex items-center gap-2 font-bold text-stone-800"><Navigation2 className="w-4 h-4 text-amber-600" /> {copy.outsideValley}</div>
                  <p className="text-xs text-stone-500 mt-1">{copy.outsideDesc}</p>
                </button>
              </div>
              {fieldErrors.deliveryZone && <p className="text-xs text-red-600 -mt-1">{fieldErrors.deliveryZone}</p>}

              {form.district && (
                <div className="flex items-center gap-2 p-2 bg-amber-50 rounded-lg border border-amber-100">
                  <MapPin className="w-4 h-4 text-amber-600" />
                  <span className="text-xs font-bold text-amber-800">
                    {isInsideValley ? copy.valleyText : copy.outsideText} - delivery: {estimatedDelivery}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">{copy.province}</label>
                  <select
                    className={`w-full p-2.5 border rounded-lg bg-white ${fieldErrors.province ? 'border-red-300 bg-red-50/30' : 'border-stone-200'}`}
                    value={form.province}
                    onChange={e => { set('province', e.target.value); if (fieldErrors.province) setFieldError('province', undefined); }}
                  >
                    <option value="">{copy.selectProvince}</option>
                    {provinces.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  {fieldErrors.province && <p className="text-xs text-red-600 mt-1">{fieldErrors.province}</p>}
                </div>
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">{copy.district}</label>
                  <select
                    className={`w-full p-2.5 border rounded-lg bg-white ${fieldErrors.district ? 'border-red-300 bg-red-50/30' : 'border-stone-200'}`}
                    value={form.district}
                    onChange={e => { set('district', e.target.value); if (fieldErrors.district) setFieldError('district', undefined); }}
                    disabled={!form.province}
                  >
                    <option value="">{form.province ? copy.selectDistrict : copy.selectProvinceFirst}</option>
                    {districts.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                  {fieldErrors.district && <p className="text-xs text-red-600 mt-1">{fieldErrors.district}</p>}
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-stone-600 mb-1">{copy.fullAddress} *</label>
                <AddressAutocompleteField
                  value={form.address}
                  placeholder={copy.addressPlaceholder}
                  hint={copy.addressHint}
                  couldntFetchAddress={copy.couldntFetchAddress}
                  locationSaved={copy.locationSaved}
                  error={fieldErrors.address}
                  onChange={(value) => {
                    set('address', value);
                    if (fieldErrors.address) validateField('address');
                  }}
                  onBlur={() => {
                    validateField('address');
                  }}
                  onProvinceDetected={(value) => set('province', value)}
                  onDistrictDetected={(value) => set('district', value)}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">{copy.landmark}</label>
                  <input className="w-full p-2.5 border border-stone-200 rounded-lg" value={form.landmark} onChange={e => set('landmark', e.target.value)} placeholder={copy.nearPlaceholder} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">{copy.notes}</label>
                  <input className="w-full p-2.5 border border-stone-200 rounded-lg" value={form.notes} onChange={e => set('notes', e.target.value)} placeholder={copy.specialInstructions} />
                </div>
              </div>
            </div>

            {/* Payment Method */}
            <div className="bg-white p-6 rounded-xl shadow-sm border border-stone-200 space-y-4">
              <h2 className="text-lg font-bold text-stone-800">
                {isNe ? 'भुक्तानी विधि छान्नुहोस्' : 'Payment Method'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('COD')}
                  className={`text-left p-4 rounded-xl border transition-all ${paymentMethod === 'COD' ? 'border-amber-500 bg-amber-50 shadow-sm' : 'border-stone-200 hover:border-amber-200'}`}
                >
                  <div className="flex items-center gap-2 font-bold text-stone-900">
                    <Banknote className="w-4 h-4 text-amber-600" />
                    {isNe ? 'क्यास अन डेलिभरी (COD)' : 'Cash on Delivery (COD)'}
                  </div>
                  <p className="text-xs text-stone-500 mt-1">
                    {isNe ? 'सामान पाएपछि नगद वा QR मार्फत तिर्नुहोस्।' : 'Pay cash or QR at your doorstep on delivery.'}
                  </p>
                </button>

                {config.qrPaymentEnabled !== false && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('QR_FONEPAY')}
                    className={`text-left p-4 rounded-xl border transition-all ${paymentMethod !== 'COD' ? 'border-amber-500 bg-amber-50 shadow-sm' : 'border-stone-200 hover:border-amber-200'}`}
                  >
                    <div className="flex items-center gap-2 font-bold text-stone-900">
                      <QrCode className="w-4 h-4 text-amber-600" />
                      {isNe ? 'Fonepay / eSewa QR भुक्तानी' : 'Fonepay / eSewa / Khalti QR'}
                    </div>
                    <p className="text-xs text-stone-500 mt-1">
                      {isNe ? 'QR स्क्यान गरी तुरुन्त पठाउनुहोस् (०% शुल्क)।' : 'Instant zero-fee QR payment with reference check.'}
                    </p>
                  </button>
                )}
              </div>

              {paymentMethod !== 'COD' && (
                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('QR_FONEPAY')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${paymentMethod === 'QR_FONEPAY' ? 'bg-stone-900 text-white' : 'bg-white border border-stone-200 text-stone-700'}`}
                    >
                      Fonepay / Bank QR
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('QR_ESEWA')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${paymentMethod === 'QR_ESEWA' ? 'bg-emerald-600 text-white' : 'bg-white border border-stone-200 text-stone-700'}`}
                    >
                      eSewa / Khalti QR
                    </button>
                  </div>
                  {config.qrPaymentImageUrl && (
                    <div className="flex justify-center bg-white p-3 rounded-xl border border-stone-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={config.qrPaymentImageUrl} alt="Merchant Payment QR" className="w-44 h-44 object-contain rounded-lg" />
                    </div>
                  )}
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {config.qrPaymentInstructions || 'Scan our merchant QR code or send screenshot via WhatsApp after placing order.'}
                  </p>
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 font-medium">
                    {isNe
                      ? 'QR रिफरेन्स / स्क्रिनसट पठाएपछि हाम्रो टोलीले म्यानुअल रुजु गरेपछि मात्र भुक्तानी प्रमाणित हुनेछ।'
                      : 'Submitting a QR reference marks payment as "Proof Submitted" until our team verifies settlement.'}
                  </p>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {isNe ? 'ट्रान्जेक्सन कोड / रिफरेन्स (ऐच्छिक)' : 'Transaction / Reference ID (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={paymentReference}
                      onChange={e => setPaymentReference(e.target.value)}
                      placeholder="e.g. FP-9842102 or eSewa Ref"
                      className="w-full p-2.5 text-sm border border-stone-200 rounded-lg bg-white"
                    />
                  </div>
                </div>
              )}
            </div>
          </form>
        </div>

        {/* Order Summary */}
        {/* Order Summary */}
        <div className="lg:col-span-2">
          <CheckoutSummary
            items={items}
            isInsideValley={isInsideValley}
            freeDeliveryThreshold={config.freeDeliveryThreshold}
            deliveryChargeInside={config.deliveryChargeInside}
            deliveryChargeOutside={config.deliveryChargeOutside}
            codFee={codFee}
            estimatedDelivery={estimatedDelivery}
            formDistrict={form.district}
            copy={copy}
            loading={loading}
            error={error}
            showValidationSummary={showValidationSummary}
            paymentMethod={paymentMethod}
            onCouponCodeChange={setAppliedCouponCode}
          />
        </div>
      </div>
    </div>
  );
}
