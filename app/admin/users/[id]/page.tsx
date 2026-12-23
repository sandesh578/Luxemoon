import { prisma } from '@/lib/prisma';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, User, MapPin, Package, FileText, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { revalidatePath } from 'next/cache';
import { requireAdminPage, verifyAdmin } from '@/lib/auth';
import { recordAdminAuditLog } from '@/lib/audit';
import { getSiteConfig } from '@/lib/settings-server';
import { formatCurrency, normalizeCurrencyCode } from '@/lib/currency';
import { decimalToNumber } from '@/lib/decimal';
import { formatNepalDate } from '@/lib/nepal-time';
import { toggleUserActive } from '@/app/admin/actions';

export const dynamic = 'force-dynamic';

async function saveAdminNote(formData: FormData) {
  'use server';
  const admin = await verifyAdmin();
  const userId = formData.get('userId') as string;
  const note = formData.get('adminNote') as string;
  await prisma.user.update({
    where: { id: userId },
    data: { adminNote: note || null },
  });
  await recordAdminAuditLog({
    adminEmail: admin.email,
    action: 'USER_ADMIN_NOTE_UPDATED',
    entityType: 'User',
    entityId: userId,
  });
  revalidatePath(`/admin/users/${userId}`);
}

async function toggleUserStatusAction(formData: FormData) {
  'use server';
  const userId = String(formData.get('userId') || '');
  const nextActive = formData.get('nextActive') === 'true';
  await toggleUserActive(userId, nextActive);
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  CONFIRMED: 'bg-blue-100 text-blue-800',
  SHIPPED: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  RETURN_REQUESTED: 'bg-orange-100 text-orange-800',
  RETURNED: 'bg-stone-200 text-stone-700',
  CANCELLED: 'bg-red-100 text-red-800',
  REFUNDED: 'bg-purple-100 text-purple-800',
};

const ORDERS_PER_PAGE = 15;

export default async function AdminUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ orderPage?: string }>;
}) {
  await requireAdminPage();
  const { id } = await params;
  const sp = await searchParams;
  const orderPage = Math.max(1, Number.parseInt(sp.orderPage || '1', 10) || 1);

  const [config, user, orders, orderTotals] = await Promise.all([
    getSiteConfig(),
    prisma.user.findUnique({
      where: { id },
      include: {
        addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] },
      },
    }),
    prisma.order.findMany({
      where: { userId: id },
      include: {
        items: {
          include: {
            product: { select: { name: true, slug: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (orderPage - 1) * ORDERS_PER_PAGE,
      take: ORDERS_PER_PAGE,
    }),
    prisma.order.aggregate({
      where: { userId: id },
      _sum: { total: true },
      _count: { id: true },
    }),
  ]);

  if (!user) notFound();

  const currencyCode = normalizeCurrencyCode(config.currencyCode);
  const totalSpend = decimalToNumber(orderTotals._sum.total);
  const totalOrdersCount = orderTotals._count.id;
  const totalOrderPages = Math.max(1, Math.ceil(totalOrdersCount / ORDERS_PER_PAGE));
  const lastPurchaseDate = orders[0]?.createdAt ?? null;
  const isRepeatCustomer = totalOrdersCount >= 2;

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1 text-sm text-stone-500 hover:text-stone-700 mb-4"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Users
          </Link>
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-stone-200 flex items-center justify-center">
              <User className="w-7 h-7 text-stone-500" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-serif font-bold text-stone-900">{user.name}</h1>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    user.isActive
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {user.isActive ? 'ACTIVE' : 'DEACTIVATED'}
                </span>
                {isRepeatCustomer && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                    REPEAT CUSTOMER
                  </span>
                )}
              </div>
              <p className="text-sm text-stone-500">
                {user.email} {user.phone && `• ${user.phone}`}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {user.phone && (
            <a
              href={buildWhatsAppUrl(
                user.phone,
                `Namaste ${user.name} ji from ${config.storeName || 'Luxe Moon Nepal'}!`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#25D366] text-white hover:bg-[#1ebe5d] transition inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Customer
            </a>
          )}
          <form action={toggleUserStatusAction}>
          <input type="hidden" name="userId" value={user.id} />
          <input type="hidden" name="nextActive" value={String(!user.isActive)} />
          <button
            type="submit"
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              user.isActive
                ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            {user.isActive ? 'Deactivate Account' : 'Reactivate Account'}
          </button>
          </form>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm">
          <p className="text-xs text-stone-500 font-bold uppercase tracking-wider">Total Orders</p>
          <p className="text-2xl font-bold text-stone-900 mt-1 tabular-nums">{totalOrdersCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-sm">
          <p className="text-xs text-stone-500 font-bold uppercase tracking-wider">Total Spend</p>
          <p className="text-2xl font-bold text-stone-900 mt-1 tabular-nums">
            {formatCurrency(totalSpend, currencyCode)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500 font-medium">Last Purchase</p>
          <p className="text-lg font-bold text-stone-900 mt-1">
            {lastPurchaseDate ? formatNepalDate(lastPurchaseDate) : 'No orders yet'}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs text-stone-500 font-medium">Joined</p>
          <p className="text-lg font-bold text-stone-900 mt-1">{formatNepalDate(user.createdAt)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <div className="bg-white rounded-xl border border-stone-200 p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900 mb-4">
              <FileText className="w-4 h-4" /> Admin Notes
            </h2>
            <form action={saveAdminNote}>
              <input type="hidden" name="userId" value={user.id} />
              <textarea
                name="adminNote"
                defaultValue={user.adminNote || ''}
                rows={4}
                placeholder="Internal notes about this customer..."
                className="w-full px-3 py-2 rounded-lg border border-stone-200 bg-stone-50 text-sm focus:outline-none focus:border-stone-900 resize-none"
              />
              <button
                type="submit"
                className="mt-3 w-full py-2 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800 transition"
              >
                Save Note
              </button>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 p-5 mt-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900 mb-4">
              <MapPin className="w-4 h-4" /> Addresses ({user.addresses.length})
            </h2>
            {user.addresses.length === 0 ? (
              <p className="text-sm text-stone-400">No saved addresses</p>
            ) : (
              <div className="space-y-3">
                {user.addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="p-3 bg-stone-50 rounded-lg border border-stone-100"
                  >
                    <div className="flex items-start justify-between">
                      <p className="text-sm font-semibold text-stone-900">{addr.fullName}</p>
                      {addr.isDefault && (
                        <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 mt-1">{addr.phone}</p>
                    <p className="text-xs text-stone-600 mt-1">
                      {addr.address}, {addr.city}, {addr.district}, {addr.province}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
            <h2 className="flex items-center gap-2 text-sm font-bold text-stone-900 p-5 border-b border-stone-200">
              <Package className="w-4 h-4" /> Order History ({totalOrdersCount})
            </h2>
            {orders.length === 0 ? (
              <p className="p-8 text-center text-sm text-stone-400">No orders yet</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {orders.map((order) => (
                  <div key={order.id} className="p-4 hover:bg-stone-50 transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs text-stone-500">
                          #{order.id.slice(-8).toUpperCase()}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            STATUS_COLORS[order.status] || 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {order.status}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-stone-900 text-sm tabular-nums">
                          {formatCurrency(decimalToNumber(order.total), currencyCode)}
                        </span>
                        <p className="text-[10px] text-stone-400">
                          {formatNepalDate(order.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {order.items.map((item) => (
                        <span
                          key={item.id}
                          className="text-xs text-stone-600 bg-stone-100 px-2 py-1 rounded-lg"
                        >
                          {item.product.name} × {item.quantity}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {totalOrderPages > 1 && (
              <div className="flex items-center justify-between px-5 py-3 border-t border-stone-200 bg-stone-50 text-xs text-stone-600">
                <span>
                  Page {orderPage} of {totalOrderPages}
                </span>
                <div className="flex gap-2">
                  {orderPage > 1 && (
                    <Link
                      href={`/admin/users/${id}?orderPage=${orderPage - 1}`}
                      className="p-1.5 bg-white border border-stone-200 rounded-lg"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Link>
                  )}
                  {orderPage < totalOrderPages && (
                    <Link
                      href={`/admin/users/${id}?orderPage=${orderPage + 1}`}
                      className="p-1.5 bg-white border border-stone-200 rounded-lg"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
