import { Check, MessageCircle, ArrowRight, Package, CreditCard, MapPin } from 'lucide-react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getSiteConfig } from '@/lib/settings-server';
import { decimalToNumber, decimalToNumberOrNull } from '@/lib/decimal';
import { formatCurrency, normalizeCurrencyCode } from '@/lib/currency';
import { buildWhatsAppOrderMessage, buildWhatsAppUrl } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

export default async function OrderConfirmation({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;

  const [order, config] = await Promise.all([
    prisma.order
      .findUnique({
        where: { id },
        include: {
          items: {
            include: {
              product: { select: { name: true } },
            },
          },
        },
      })
      .catch(() => null),
    getSiteConfig(),
  ]);

  const currencyCode = normalizeCurrencyCode(config.currencyCode);
  const shortOrderNo = id.slice(-8).toUpperCase();

  const orderTotal = order ? decimalToNumber(order.total) : 0;
  const couponDiscount = order ? decimalToNumberOrNull(order.couponDiscount) : null;

  const waMessage = order
    ? buildWhatsAppOrderMessage({
        orderId: order.id,
        customerName: order.customerName,
        phone: order.phone,
        province: order.province,
        district: order.district,
        address: order.address,
        landmark: order.landmark || undefined,
        notes: order.notes || undefined,
        isInsideValley: order.isInsideValley,
        paymentMethod: order.paymentMethod,
        paymentReference: order.paymentReference,
        couponCode: order.couponCode,
        couponDiscount,
        total: orderTotal,
        currencyCode,
        storeName: config.storeName,
        templates: config.whatsappTemplates,
        items: order.items.map((item) => ({
          name: item.product.name,
          quantity: item.quantity,
          unitPrice: decimalToNumber(item.price),
        })),
      })
    : `Namaste ${config.storeName || 'Luxe Moon Nepal'}! I just placed Order #${shortOrderNo}. Please confirm my order.`;

  const whatsappUrl = buildWhatsAppUrl(config.whatsappNumber, waMessage);

  return (
    <div className="max-w-2xl mx-auto min-h-[75vh] flex flex-col items-center pt-14 pb-20 px-4 text-center animate-fade-in-up">
      <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-6 shadow-sm border border-emerald-200">
        <Check className="w-10 h-10 text-emerald-600" />
      </div>
      <h1 className="font-serif text-4xl md:text-5xl font-bold text-stone-900 mb-3 tracking-tight">
        Order Confirmed
      </h1>
      <p className="text-stone-600 mb-8 max-w-md text-sm md:text-base leading-relaxed">
        Thank you for choosing {config.storeName || 'Luxe Moon Nepal'}. Your order has been recorded and our Kathmandu team will verify &amp; dispatch shortly.
      </p>

      <div className="bg-white w-full rounded-3xl p-6 md:p-8 space-y-5 mb-8 border border-stone-200 shadow-sm text-left">
        <div className="flex justify-between items-center border-b border-stone-200 pb-4">
          <span className="text-stone-500 font-medium text-sm">Order Number</span>
          <span className="font-mono font-bold text-stone-900 tracking-wider text-base">
            #{shortOrderNo}
          </span>
        </div>

        {order && (
          <>
            <div className="space-y-2 border-b border-stone-100 pb-4">
              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between text-sm text-stone-700 gap-2">
                  <span>
                    <strong className="text-stone-900">{item.quantity}x</strong> {item.product.name}
                  </span>
                  <span className="font-bold whitespace-nowrap">
                    {formatCurrency(decimalToNumber(item.price) * item.quantity, currencyCode)}
                  </span>
                </div>
              ))}
              {couponDiscount && couponDiscount > 0 && (
                <div className="flex justify-between text-xs text-emerald-700 font-semibold">
                  <span>Coupon ({order.couponCode})</span>
                  <span>-{formatCurrency(couponDiscount, currencyCode)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-stone-900 pt-2 border-t border-stone-100">
                <span>Total</span>
                <span className="text-amber-700">{formatCurrency(orderTotal, currencyCode)}</span>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-100">
                <MapPin className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-xs text-stone-600 space-y-0.5">
                <p className="font-bold text-stone-900 text-sm">{order.customerName} • {order.phone}</p>
                <p>{order.address}, {order.district}, {order.province}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-100">
                <CreditCard className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-xs text-stone-600">
                <p className="font-bold text-stone-900 text-sm">
                  Payment: {order.paymentMethod === 'COD' ? 'Cash on Delivery (COD)' : order.paymentMethod.replace('QR_', '') + ' QR'}
                </p>
                <p className="text-[11px] font-semibold mt-0.5 text-amber-800">
                  {order.paymentReceived
                    ? 'Status: Verified / Paid'
                    : order.paymentVerificationStatus === 'PROOF_SUBMITTED'
                      ? 'Status: Proof Submitted — Pending Store Verification'
                      : order.paymentMethod === 'COD'
                        ? 'Status: Payable on Delivery'
                        : 'Status: Awaiting QR Payment Proof / Verification'}
                </p>
                {order.paymentReference && (
                  <p className="text-stone-500 mt-0.5">Txn Ref: {order.paymentReference}</p>
                )}
              </div>
            </div>
          </>
        )}

        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-100">
            <Package className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h3 className="font-bold text-stone-900 text-sm">Delivery Expectation</h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Inside Valley: {config.estimatedDeliveryInside} | Outside Valley: {config.estimatedDeliveryOutside}
            </p>
          </div>
        </div>

        <div className="pt-2">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 px-5 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all text-sm"
          >
            <MessageCircle className="w-5 h-5" /> Send Order Confirmation on WhatsApp
          </a>
          <p className="text-[11px] text-stone-400 text-center mt-2">
            Speeds up dispatch &amp; lets you share QR screenshots or delivery landmarks directly.
          </p>
        </div>
      </div>

      <Link
        href="/shop"
        className="group flex items-center justify-center gap-2 w-full md:w-auto px-8 py-4 bg-stone-900 text-white rounded-2xl font-bold hover:bg-stone-800 transition-all shadow-xl shadow-stone-900/10"
      >
        Continue Shopping <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
      </Link>
    </div>
  );
}
