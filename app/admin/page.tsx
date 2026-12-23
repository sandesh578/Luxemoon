import { prisma } from '@/lib/prisma';
import { AdminOrderTable } from './AdminOrderTable';
import Link from 'next/link';
import {
  Plus,
  MessageCircle,
  AlertTriangle,
  Truck,
  TrendingUp,
  ShoppingBag,
  Boxes,
  Clock3,
  Award,
} from 'lucide-react';
import { decimalToNumber } from '@/lib/decimal';
import { formatCurrency, normalizeCurrencyCode } from '@/lib/currency';
import { getSiteConfig } from '@/lib/settings-server';
import { RevenueChart, type DailyMetric } from '@/components/admin/RevenueChart';
import { queryAdminOrders } from '@/lib/admin-orders';
import { getNepalDateKey, getNepalTodayStart } from '@/lib/nepal-time';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

interface SqlDailyRow {
  day_key: string;
  order_count: bigint | number;
  revenue: string | number | null;
}

async function get30DaySalesSeries(sinceUtc: Date): Promise<DailyMetric[]> {
  const days = new Map<string, DailyMetric>();
  const now = new Date();

  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = getNepalDateKey(d);
    const label = new Date(`${key}T12:00:00+05:45`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    days.set(key, { date: key, label, revenue: 0, orders: 0 });
  }

  try {
    const rows = await prisma.$queryRaw<SqlDailyRow[]>`
      SELECT
        TO_CHAR("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD') AS day_key,
        COUNT(*)::bigint AS order_count,
        COALESCE(SUM(CASE WHEN status IN ('CONFIRMED', 'SHIPPED', 'DELIVERED') THEN total ELSE 0 END), 0) AS revenue
      FROM "Order"
      WHERE "createdAt" >= ${sinceUtc}
      GROUP BY day_key
      ORDER BY day_key ASC
    `;

    for (const row of rows) {
      const bucket = days.get(row.day_key);
      if (!bucket) continue;
      bucket.orders = Number(row.order_count || 0);
      bucket.revenue = decimalToNumber(row.revenue as any);
    }
  } catch {
    // Graceful empty series if raw SQL fails
  }

  return Array.from(days.values());
}

export default async function AdminDashboard() {
  await requireAdminPage();
  const todayStart = getNepalTodayStart();
  const thirtyDaysAgo = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);

  const [
    config,
    initialOrderPage,
    statusCountsRaw,
    revenueStats,
    todayStats,
    pendingPaymentStats,
    codPendingStats,
    sourceCounts,
    valleyCounts,
    lowStockProducts,
    outOfStockCount,
    bestSellingProducts,
    chartSeries,
  ] = await Promise.all([
    getSiteConfig(),
    queryAdminOrders({ page: 1, pageSize: 25, sort: 'newest' }),
    prisma.order.groupBy({
      by: ['status'],
      _count: { id: true },
    }),
    prisma.order.aggregate({
      where: { status: { in: ['CONFIRMED', 'SHIPPED', 'DELIVERED'] } },
      _sum: { total: true },
    }),
    prisma.order.aggregate({
      where: { createdAt: { gte: todayStart } },
      _count: { id: true },
      _sum: { total: true },
    }),
    prisma.order.aggregate({
      where: {
        paymentReceived: false,
        status: { notIn: ['CANCELLED', 'RETURNED', 'REFUNDED'] },
      },
      _count: { id: true },
      _sum: { total: true },
    }),
    prisma.order.aggregate({
      where: {
        paymentMethod: 'COD',
        paymentReceived: false,
        status: { notIn: ['CANCELLED', 'RETURNED', 'REFUNDED'] },
      },
      _count: { id: true },
      _sum: { total: true },
    }),
    prisma.order.groupBy({
      by: ['orderSource'],
      _count: { id: true },
    }),
    prisma.order.groupBy({
      by: ['isInsideValley'],
      _count: { id: true },
    }),
    prisma.product.findMany({
      where: { isActive: true, isArchived: false, isDraft: false, isDeleted: false, stock: { lte: 10 } },
      select: { id: true, name: true, stock: true, slug: true },
      orderBy: { stock: 'asc' },
      take: 5,
    }),
    prisma.product.count({
      where: { isActive: true, isArchived: false, isDraft: false, isDeleted: false, stock: { lte: 0 } },
    }),
    prisma.product.findMany({
      where: { isActive: true, isArchived: false, isDraft: false, isDeleted: false },
      select: { id: true, name: true, totalOrdersCount: true, stock: true, priceInside: true },
      orderBy: [{ totalOrdersCount: 'desc' }, { createdAt: 'desc' }],
      take: 4,
    }),
    get30DaySalesSeries(thirtyDaysAgo),
  ]);

  const currencyCode = normalizeCurrencyCode(config.currencyCode);
  const counts = { total: 0, pending: 0, active: 0, delivered: 0 };
  const statusMap: Record<string, number> = {};

  for (const group of statusCountsRaw) {
    statusMap[group.status] = group._count.id;
    counts.total += group._count.id;
    if (group.status === 'PENDING') counts.pending = group._count.id;
    if (group.status === 'CONFIRMED' || group.status === 'SHIPPED') counts.active += group._count.id;
    if (group.status === 'DELIVERED') counts.delivered = group._count.id;
  }

  let whatsappOrdersCount = 0;
  let webOrdersCount = 0;
  for (const g of sourceCounts) {
    if (g.orderSource === 'WHATSAPP') whatsappOrdersCount = g._count.id;
    if (g.orderSource === 'WEB') webOrdersCount = g._count.id;
  }

  let insideCount = 0;
  let outsideCount = 0;
  for (const g of valleyCounts) {
    if (g.isInsideValley) insideCount = g._count.id;
    else outsideCount = g._count.id;
  }

  const revenue = decimalToNumber(revenueStats._sum.total);
  const todayRevenue = decimalToNumber(todayStats._sum.total);
  const todayCount = todayStats._count.id;
  const pendingPaymentCount = pendingPaymentStats._count.id;
  const pendingPaymentAmount = decimalToNumber(pendingPaymentStats._sum.total);
  const codPendingCount = codPendingStats._count.id;
  const codPendingAmount = decimalToNumber(codPendingStats._sum.total);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
            Luxe Moon Nepal • Store Operations
          </span>
          <h1 className="text-3xl font-serif font-bold text-stone-900">Command Center</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="#orders-console"
            className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold rounded-xl flex items-center gap-1.5 hover:bg-amber-100 transition-colors"
          >
            <Clock3 className="w-3.5 h-3.5" /> Pending ({counts.pending})
          </a>
          <Link
            href="/admin/inventory"
            className="px-3.5 py-2.5 bg-white border border-stone-200 text-stone-800 text-xs font-bold rounded-xl flex items-center gap-1.5 hover:border-amber-400 transition-colors shadow-sm"
          >
            <Boxes className="w-3.5 h-3.5" /> Update Inventory
          </Link>
          <Link
            href="/admin/products/new"
            className="px-3.5 py-2.5 bg-white border border-stone-200 text-stone-800 text-xs font-bold rounded-xl flex items-center gap-1.5 hover:border-amber-400 transition-colors shadow-sm"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> Add Product
          </Link>
          <Link
            href="/admin/orders/new"
            className="px-4 py-2.5 bg-stone-900 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 hover:bg-stone-800 transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" /> Manual Order
          </Link>
        </div>
      </div>

      {/* Top KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Orders" value={counts.total.toLocaleString()} color="bg-white text-stone-900" />
        <StatCard label="Pending Orders" value={counts.pending.toLocaleString()} color="bg-amber-50 text-amber-900 border-amber-200" />
        <StatCard label="Active (Packed/Shipped)" value={counts.active.toLocaleString()} color="bg-blue-50 text-blue-900 border-blue-200" />
        <StatCard
          label="Delivered"
          value={counts.delivered.toLocaleString()}
          sublabel={`Cancelled: ${(statusMap.CANCELLED || 0).toLocaleString()} • Returned: ${(statusMap.RETURNED || 0).toLocaleString()}`}
          color="bg-emerald-50 text-emerald-900 border-emerald-200"
        />
      </div>

      {/* Revenue + Payment Receivables + Channel & Zone Split */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-stone-900 to-[#3D2616] text-white rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs uppercase tracking-widest text-amber-300 font-bold">
            <span>Confirmed Sales</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-3xl font-bold mt-2 tracking-tight tabular-nums">
            {formatCurrency(revenue, currencyCode)}
          </div>
          <p className="text-xs text-stone-300 mt-1.5">
            Today (NPT): <strong className="text-white">{formatCurrency(todayRevenue, currencyCode)}</strong> ({todayCount} orders)
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs uppercase tracking-widest text-stone-500 font-bold">
            <span>Payment Receivables</span>
            <Clock3 className="w-4 h-4 text-amber-600" />
          </div>
          <div className="grid grid-cols-2 gap-4 mt-2 tabular-nums">
            <div>
              <div className="text-xl font-bold text-amber-700">{pendingPaymentCount.toLocaleString()}</div>
              <div className="text-[11px] font-semibold text-stone-500">
                Pending ({formatCurrency(pendingPaymentAmount, currencyCode)})
              </div>
            </div>
            <div>
              <div className="text-xl font-bold text-stone-900">{codPendingCount.toLocaleString()}</div>
              <div className="text-[11px] font-semibold text-stone-500">
                COD Pending ({formatCurrency(codPendingAmount, currencyCode)})
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs uppercase tracking-widest text-stone-500 font-bold">
            <span>Channels &amp; Nepal Zones</span>
            <div className="flex items-center gap-1.5">
              <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
              <Truck className="w-3.5 h-3.5 text-amber-600" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 mt-2 tabular-nums">
            <div>
              <div className="text-xl font-bold text-[#128C7E]">{whatsappOrdersCount.toLocaleString()}</div>
              <div className="text-[11px] font-semibold text-stone-500">
                WhatsApp • Web {webOrdersCount.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-xl font-bold text-stone-900">{insideCount.toLocaleString()}</div>
              <div className="text-[11px] font-semibold text-stone-500">
                Valley • Out {outsideCount.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Analytics Chart + Best Sellers & Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <RevenueChart data={chartSeries} currencyCode={currencyCode} />
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-600" /> Best-Selling Products
              </h2>
              <Link href="/admin/products?sort=bestselling" className="text-[11px] font-bold text-amber-700 hover:underline">
                View All
              </Link>
            </div>
            <div className="space-y-1.5">
              {bestSellingProducts.map((p) => (
                <Link
                  key={p.id}
                  href={`/admin/products/${p.id}`}
                  className="flex items-center justify-between px-2.5 py-2 rounded-xl border border-stone-100 hover:border-amber-300 bg-stone-50/70 text-xs transition-colors"
                >
                  <span className="font-semibold text-stone-800 truncate pr-2">{p.name}</span>
                  <span className="text-[11px] font-bold text-stone-600 whitespace-nowrap tabular-nums">
                    {p.totalOrdersCount} sold
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="border-t border-stone-100 pt-3">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Low Stock Watch
              </h2>
              <div className="flex items-center gap-2">
                {outOfStockCount > 0 && (
                  <Link
                    href="/admin/inventory?stockFilter=OUT"
                    className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold hover:bg-red-200 transition-colors"
                  >
                    {outOfStockCount} out
                  </Link>
                )}
                <Link href="/admin/inventory" className="text-[11px] font-bold text-amber-700 hover:underline">
                  Inventory
                </Link>
              </div>
            </div>
            {lowStockProducts.length === 0 ? (
              <div className="text-xs text-emerald-700 bg-emerald-50/70 rounded-xl p-3 font-semibold text-center">
                All active products are well stocked (&gt; 10 units).
              </div>
            ) : (
              <div className="space-y-1.5">
                {lowStockProducts.map((p) => (
                  <Link
                    key={p.id}
                    href={`/admin/products/${p.id}`}
                    className="flex items-center justify-between px-2.5 py-2 rounded-xl border border-stone-100 hover:border-amber-300 bg-stone-50/70 text-xs transition-colors"
                  >
                    <span className="font-semibold text-stone-800 truncate pr-2">{p.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${
                        p.stock <= 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {p.stock} left
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* High-Scale Server-Paginated Order Management */}
      <div id="orders-console" className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
        <AdminOrderTable
          initialOrders={initialOrderPage.orders}
          initialTotalCount={initialOrderPage.totalCount}
          initialTotalPages={initialOrderPage.totalPages}
          statusCounts={statusMap}
          totalOrdersCount={counts.total}
        />
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sublabel,
  color,
}: {
  label: string;
  value: number | string;
  sublabel?: string;
  color: string;
}) {
  return (
    <div className={`${color} rounded-2xl p-4 border border-stone-200 shadow-sm`}>
      <div className="text-2xl md:text-3xl font-bold tracking-tight tabular-nums">{value}</div>
      <div className="text-[11px] font-bold mt-1 opacity-75 uppercase tracking-widest">{label}</div>
      {sublabel && <div className="text-[10px] font-semibold mt-1 opacity-70 tabular-nums">{sublabel}</div>}
    </div>
  );
}
