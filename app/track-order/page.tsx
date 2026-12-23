'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Package, Search, Truck, CheckCircle2, Clock, XCircle, Loader2 } from 'lucide-react';
import { useConfig } from '@/components/Providers';
import { formatCurrency } from '@/lib/currency';
import { optimizeImage } from '@/lib/image';
import { formatNepalDateTime } from '@/lib/nepal-time';

interface TrackedOrder {
  id: string;
  status: string;
  paymentMethod: string;
  paymentReceived: boolean;
  paymentVerificationStatus?: string;
  courierName: string | null;
  trackingNumber: string | null;
  rejectionReason: string | null;
  returnReason?: string | null;
  isInsideValley: boolean;
  province: string;
  district: string;
  total: number;
  createdAt: string;
  items: Array<{
    id: string;
    quantity: number;
    price: number;
    variantLabel?: string | null;
    product: { name: string; slug: string; images: string[] };
  }>;
}

const STEPS = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const;

function TrackOrderContent() {
  const config = useConfig();
  const searchParams = useSearchParams();
  const initialRef = searchParams.get('orderId') || '';
  const [orderId, setOrderId] = useState(initialRef);
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<TrackedOrder | null>(null);

  useEffect(() => {
    const paramOrderId = searchParams.get('orderId');
    if (paramOrderId) {
      setOrderId(paramOrderId);
    }
  }, [searchParams]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setOrder(null);
    try {
      const qs = new URLSearchParams({
        orderId: orderId.trim(),
        phone: phone.trim(),
      });
      const res = await fetch(`/api/orders/track?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Order not found');
        return;
      }
      setOrder(data);
    } catch {
      setError('Unable to look up order right now.');
    } finally {
      setLoading(false);
    }
  };

  const currentStepIdx = order ? STEPS.indexOf(order.status as (typeof STEPS)[number]) : -1;
  const isTerminalNegative =
    order && ['CANCELLED', 'RETURN_REQUESTED', 'RETURNED', 'REFUNDED'].includes(order.status);

  return (
    <div className="min-h-screen bg-[#FAF8F5] py-14 px-4">
      <div className="max-w-2xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-amber-700">
            Live Order Lookup
          </span>
          <h1 className="text-3xl md:text-4xl font-serif font-bold text-stone-900">
            Track Your Luxe Moon Order
          </h1>
          <p className="text-sm text-stone-500">
            Enter your 8-character order reference and the mobile number used at checkout.
          </p>
        </div>

        <form
          onSubmit={handleTrack}
          className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 md:p-8 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="track-order-id"
                className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5"
              >
                Order Reference *
              </label>
              <input
                id="track-order-id"
                required
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="e.g. A1B2C3D4"
                className="w-full px-4 py-3 rounded-xl border border-stone-200 text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>
            <div>
              <label
                htmlFor="track-phone"
                className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5"
              >
                Mobile Number *
              </label>
              <input
                id="track-phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full px-4 py-3 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-stone-900 hover:bg-stone-800 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Track Order
          </button>
        </form>

        {order && (
          <div className="bg-white rounded-3xl border border-stone-200 shadow-sm p-6 md:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <p className="text-xs text-stone-400 font-bold uppercase tracking-wider">Order Ref</p>
                <p className="text-lg font-mono font-bold text-stone-900">
                  #{order.id.slice(-8).toUpperCase()}
                </p>
                <p className="text-xs text-stone-500 mt-0.5">
                  Placed {formatNepalDateTime(order.createdAt)} • {order.district}, {order.province}
                </p>
              </div>
              <div className="text-right space-y-1">
                <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                  {order.status}
                </span>
                <div>
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      order.paymentReceived
                        ? 'bg-emerald-100 text-emerald-800'
                        : order.paymentVerificationStatus === 'PROOF_SUBMITTED'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-stone-100 text-stone-700'
                    }`}
                  >
                    {order.paymentReceived
                      ? 'Payment Verified'
                      : order.paymentVerificationStatus === 'PROOF_SUBMITTED'
                        ? 'QR Proof Submitted — Pending Verification'
                        : order.paymentMethod === 'COD'
                          ? 'Cash on Delivery (COD)'
                          : 'Payment Pending'}
                  </span>
                </div>
                <p className="text-lg font-bold text-stone-900 mt-1">
                  {formatCurrency(order.total, config.currencyCode)}
                </p>
              </div>
            </div>

            {isTerminalNegative ? (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-sm text-rose-800">
                <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Status: {order.status}</p>
                  {(order.rejectionReason || order.returnReason) && (
                    <p className="text-xs mt-1">{order.rejectionReason || order.returnReason}</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {STEPS.map((step, idx) => {
                  const active = idx <= currentStepIdx;
                  return (
                    <div key={step} className="text-center space-y-2">
                      <div
                        className={`h-2 rounded-full ${active ? 'bg-amber-600' : 'bg-stone-200'}`}
                      />
                      <div className="flex items-center justify-center gap-1 text-[11px] font-bold">
                        {active ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-amber-700" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-stone-400" />
                        )}
                        <span className={active ? 'text-stone-900' : 'text-stone-400'}>{step}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {order.trackingNumber && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center gap-3 text-sm text-amber-900">
                <Truck className="w-5 h-5 text-amber-700 shrink-0" />
                <div>
                  <span className="font-bold">{order.courierName || 'Courier'}:</span>{' '}
                  <span className="font-mono font-bold">{order.trackingNumber}</span>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                <Package className="w-4 h-4" /> Items
              </h3>
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-stone-50 border border-stone-100"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.product.images?.[0] && (
                      <Image
                        src={optimizeImage(item.product.images[0])}
                        alt={item.product.name}
                        width={44}
                        height={44}
                        className="w-11 h-11 rounded-xl object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <Link
                        href={`/products/${item.product.slug}`}
                        className="text-sm font-bold text-stone-900 hover:underline truncate block"
                      >
                        {item.product.name}
                        {item.variantLabel ? ` (${item.variantLabel})` : ''}
                      </Link>
                      <span className="text-xs text-stone-500">Qty: {item.quantity}</span>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-stone-900 shrink-0">
                    {formatCurrency(item.price * item.quantity, config.currencyCode)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#fbfaf8] pt-36 pb-20 px-4 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-stone-400" />
        </div>
      }
    >
      <TrackOrderContent />
    </Suspense>
  );
}
