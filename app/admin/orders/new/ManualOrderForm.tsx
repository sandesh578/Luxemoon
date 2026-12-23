'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createAdminOrder } from '@/app/admin/actions';
import { Plus, Minus, Trash2, Loader2, Navigation2, Truck, Banknote, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import Image from 'next/image';
import { useConfig } from '@/components/Providers';
import { formatCurrency } from '@/lib/currency';
import { getAreasForRegion, isCoreUrbanArea, SHIPPING_REGIONS } from '@/lib/region-data';
import { ProductSearchPicker, type PickerProductOption } from '@/components/admin/ProductSearchPicker';

interface ProductMin {
  id: string;
  name: string;
  slug?: string;
  sku?: string | null;
  priceInside: number;
  priceOutside: number;
  stock: number;
  images: string[];
}

export default function ManualOrderForm({ products }: { products: ProductMin[] }) {
  const router = useRouter();
  const config = useConfig();
  const formatPrice = (amount: number) => formatCurrency(amount, config.currencyCode);
  const [loading, setLoading] = useState(false);

  // Cache searched/picked product metadata so 10,000+ product catalogs never overload RSC or DOM
  const [knownProducts, setKnownProducts] = useState<Record<string, ProductMin>>(() => {
    const map: Record<string, ProductMin> = {};
    for (const p of products) map[p.id] = p;
    return map;
  });

  const [form, setForm] = useState({
    customerName: '',
    phone: '',
    email: '',
    address: '',
    province: 'Bagmati',
    district: 'Kathmandu',
    landmark: '',
    notes: '',
    paymentReference: '',
  });

  const [isInsideValley, setIsInsideValley] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'QR_FONEPAY' | 'QR_ESEWA'>('COD');
  const [orderItems, setOrderItems] = useState<{ productId: string; quantity: number }[]>([]);
  const [pickerSelectedId, setPickerSelectedId] = useState('');

  const provinces = useMemo(() => Object.keys(SHIPPING_REGIONS), []);
  const districts = useMemo(() => getAreasForRegion(form.province), [form.province]);

  useEffect(() => {
    if (!districts.includes(form.district)) {
      const first = districts[0] || '';
      setForm((prev) => ({ ...prev, district: first }));
      if (first) setIsInsideValley(isCoreUrbanArea(first));
    }
  }, [districts, form.district]);

  const handleAddPicked = (p: PickerProductOption) => {
    setKnownProducts((prev) => ({
      ...prev,
      [p.id]: {
        id: p.id,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        priceInside: p.priceInside,
        priceOutside: p.priceOutside,
        stock: p.stock,
        images: p.images || [],
      },
    }));
    setPickerSelectedId(p.id);
    setOrderItems((prev) => {
      const existing = prev.find((i) => i.productId === p.id);
      if (existing) {
        return prev.map((i) => (i.productId === p.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { productId: p.id, quantity: 1 }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setOrderItems((prev) =>
      prev.map((i) =>
        i.productId === productId ? { ...i, quantity: Math.max(1, i.quantity + delta) } : i
      )
    );
  };

  const removeItem = (productId: string) => {
    setOrderItems((prev) => prev.filter((i) => i.productId !== productId));
  };

  const calculateSubtotal = () => {
    return orderItems.reduce((acc, item) => {
      const p = knownProducts[item.productId];
      if (!p) return acc;
      const price = isInsideValley ? p.priceInside : p.priceOutside;
      return acc + price * item.quantity;
    }, 0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (orderItems.length === 0) {
      toast.error('Please add at least one item');
      return;
    }

    setLoading(true);
    try {
      const res = await createAdminOrder({
        ...form,
        isInsideValley,
        paymentMethod,
        items: orderItems,
      });

      if (res.success) {
        toast.success('Order created successfully');
        router.push('/admin');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to create order');
      }
    } catch {
      toast.error('An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-8 content-auto">
      <div className="lg:col-span-2 space-y-6">
        <div className="bg-white p-6 rounded-xl border border-stone-200">
          <h2 className="text-xl font-bold text-stone-900 mb-4">Customer Details</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-stone-700 mb-1">Full Name *</label>
              <input
                required
                className="w-full p-2.5 border rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-700 mb-1">Phone *</label>
              <input
                required
                className="w-full p-2.5 border rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                value={form.phone}
                onChange={(e) =>
                  setForm({ ...form, phone: e.target.value.replace(/[^\d+\s-]/g, '') })
                }
                placeholder="98XXXXXXXX"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-bold text-stone-700 mb-1">Address *</label>
              <input
                required
                className="w-full p-2.5 border rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-700 mb-1">Province</label>
              <select
                className="w-full p-2.5 border rounded-lg bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
              >
                {provinces.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-700 mb-1">District</label>
              <select
                className="w-full p-2.5 border rounded-lg bg-white focus:ring-2 focus:ring-amber-500 outline-none"
                value={form.district}
                onChange={(e) => {
                  const d = e.target.value;
                  setForm({ ...form, district: d });
                  setIsInsideValley(isCoreUrbanArea(d));
                }}
              >
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-700 mb-1">
                Email (Optional)
              </label>
              <input
                type="email"
                className="w-full p-2.5 border rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-700 mb-1">
                Landmark (Optional)
              </label>
              <input
                className="w-full p-2.5 border rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                value={form.landmark}
                onChange={(e) => setForm({ ...form, landmark: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-stone-200">
          <h2 className="text-xl font-bold text-stone-900 mb-4">Delivery Zone</h2>
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setIsInsideValley(true)}
              className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-colors ${
                isInsideValley
                  ? 'border-amber-500 bg-amber-50'
                  : 'border-stone-200 hover:border-amber-200'
              }`}
            >
              <Truck
                className={`w-5 h-5 mt-0.5 ${isInsideValley ? 'text-amber-600' : 'text-stone-400'}`}
              />
              <div>
                <div className="font-bold text-stone-900">Major Cities</div>
                <div className="text-sm text-stone-500">Standard urban delivery</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIsInsideValley(false)}
              className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-colors ${
                !isInsideValley
                  ? 'border-amber-500 bg-amber-50'
                  : 'border-stone-200 hover:border-amber-200'
              }`}
            >
              <Navigation2
                className={`w-5 h-5 mt-0.5 ${!isInsideValley ? 'text-amber-600' : 'text-stone-400'}`}
              />
              <div>
                <div className="font-bold text-stone-900">Other Regions</div>
                <div className="text-sm text-stone-500">Standard nationwide delivery</div>
              </div>
            </button>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-stone-200 space-y-4">
          <h2 className="text-xl font-bold text-stone-900">Payment Method</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setPaymentMethod('COD')}
              className={`p-3 rounded-xl border text-left flex items-center gap-2 text-sm font-bold ${
                paymentMethod === 'COD'
                  ? 'border-amber-500 bg-amber-50 text-stone-900'
                  : 'border-stone-200 text-stone-600'
              }`}
            >
              <Banknote className="w-4 h-4 text-amber-600" /> COD
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('QR_FONEPAY')}
              className={`p-3 rounded-xl border text-left flex items-center gap-2 text-sm font-bold ${
                paymentMethod === 'QR_FONEPAY'
                  ? 'border-amber-500 bg-amber-50 text-stone-900'
                  : 'border-stone-200 text-stone-600'
              }`}
            >
              <QrCode className="w-4 h-4 text-amber-600" /> Fonepay QR
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('QR_ESEWA')}
              className={`p-3 rounded-xl border text-left flex items-center gap-2 text-sm font-bold ${
                paymentMethod === 'QR_ESEWA'
                  ? 'border-amber-500 bg-amber-50 text-stone-900'
                  : 'border-stone-200 text-stone-600'
              }`}
            >
              <QrCode className="w-4 h-4 text-emerald-600" /> eSewa QR
            </button>
          </div>
          {paymentMethod !== 'COD' && (
            <input
              placeholder="Transaction / QR Reference (Optional)"
              className="w-full p-2.5 border rounded-lg text-sm"
              value={form.paymentReference}
              onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
            />
          )}
        </div>
      </div>

      {/* Order Items & Summary */}
      <div className="space-y-6">
        <div className="bg-white p-6 rounded-xl border border-stone-200 space-y-4">
          <h2 className="text-xl font-bold text-stone-900">Order Items</h2>
          <ProductSearchPicker
            mode="single"
            value={pickerSelectedId}
            onSelect={handleAddPicked}
            placeholder="Search catalog to add product..."
          />

          <div className="space-y-3">
            {orderItems.map((item) => {
              const product = knownProducts[item.productId];
              if (!product) return null;

              const price = isInsideValley ? product.priceInside : product.priceOutside;

              return (
                <div
                  key={item.productId}
                  className="flex items-center gap-3 p-3 bg-stone-50 rounded-lg border border-stone-100"
                >
                  {product.images?.[0] && (
                    <div className="relative w-12 h-12 rounded-md overflow-hidden shrink-0">
                      <Image
                        src={product.images[0]}
                        alt={product.name}
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm text-stone-900 truncate">{product.name}</div>
                    <div className="text-xs text-stone-500">{formatPrice(price)}</div>
                  </div>
                  <div className="flex items-center gap-2 bg-white rounded-lg border border-stone-200 p-1">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, -1)}
                      className="p-1 hover:bg-stone-50 rounded"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-sm font-bold w-4 text-center">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, 1)}
                      className="p-1 hover:bg-stone-50 rounded"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.productId)}
                    className="p-2 text-red-500 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}

            {orderItems.length === 0 && (
              <div className="text-center py-6 text-sm text-stone-500 border-2 border-dashed border-stone-200 rounded-lg">
                Search and click a product above to add items
              </div>
            )}
          </div>
        </div>

        <div className="bg-stone-900 p-6 rounded-xl text-white">
          <h2 className="text-lg font-bold mb-4">Summary</h2>
          <div className="space-y-2 text-sm text-stone-400">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="text-white">{formatPrice(calculateSubtotal())}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery (Auto-calculated)</span>
              <span className="text-white">Applied on Save</span>
            </div>
          </div>
          <div className="border-t border-stone-700 my-4" />
          <button
            type="submit"
            disabled={loading || orderItems.length === 0}
            className="w-full py-3 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Create Order'}
          </button>
        </div>
      </div>
    </form>
  );
}
