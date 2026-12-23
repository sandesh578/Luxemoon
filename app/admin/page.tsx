import { prisma } from '@/lib/prisma';
import { unstable_cache } from 'next/cache';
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

interface SqlOrderAggregateRow {
  total_orders: number;
  pending_orders: number;
  confirmed_orders: number;
  shipped_orders: number;
  delivered_orders: number;
  cancelled_orders: number;
  returned_orders: number;
  refunded_orders: number;
  return_requested_orders: number;
  confirmed_revenue: string | number | null;
  today_orders: number;
  today_revenue: string | number | null;
  pending_payment_count: number;
  pending_payment_amount: string | number | null;
  cod_pending_count: number;
  cod_pending_amount: string | number | null;
  whatsapp_orders: number;
  web_orders: number;
  inside_orders: number;
  outside_orders: number;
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
      WHERE "createdAt" >= (${sinceUtc} AT TIME ZONE 'UTC')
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

const getCachedDashboardMetrics = (todayStartIso: string, thirtyDaysAgoIso: string) =>
  unstable_cache(
    async () => {
      const todayStart = new Date(todayStartIso);
      const thirtyDaysAgo = new Date(thirtyDaysAgoIso);

      const [orderSummaryRows, lowStockProducts, outOfStockCount, bestSellingRaw, chartSeries] =
        await Promise.all([
          prisma.$queryRaw<SqlOrderAggregateRow[]>`
            SELECT
              COUNT(*)::int AS total_orders,
              COUNT(*) FILTER (WHERE "status" = 'PENDING')::int AS pending_orders,
              COUNT(*) FILTER (WHERE "status" = 'CONFIRMED')::int AS confirmed_orders,
              COUNT(*) FILTER (WHERE "status" = 'SHIPPED')::int AS shipped_orders,
              COUNT(*) FILTER (WHERE "status" = 'DELIVERED')::int AS delivered_orders,
              COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS cancelled_orders,
              COUNT(*) FILTER (WHERE "status" = 'RETURNED')::int AS returned_orders,
              COUNT(*) FILTER (WHERE "status" = 'REFUNDED')::int AS refunded_orders,
              COUNT(*) FILTER (WHERE "status" = 'RETURN_REQUESTED')::int AS return_requested_orders,
              COALESCE(SUM("total") FILTER (WHERE "status" IN ('CONFIRMED', 'SHIPPED', 'DELIVERED')), 0) AS confirmed_revenue,
              COUNT(*) FILTER (WHERE "createdAt" >= (${todayStart} AT TIME ZONE 'UTC'))::int AS today_orders,
              COALESCE(SUM("total") FILTER (WHERE "createdAt" >= (${todayStart} AT TIME ZONE 'UTC')), 0) AS today_revenue,
              COUNT(*) FILTER (WHERE "paymentReceived" = false AND "status" NOT IN ('CANCELLED', 'RETURNED', 'REFUNDED'))::int AS pending_payment_count,
              COALESCE(SUM("total") FILTER (WHERE "paymentReceived" = false AND "status" NOT IN ('CANCELLED', 'RETURNED', 'REFUNDED')), 0) AS pending_payment_amount,
              COUNT(*) FILTER (WHERE "paymentMethod" = 'COD' AND "paymentReceived" = false AND "status" NOT IN ('CANCELLED', 'RETURNED', 'REFUNDED'))::int AS cod_pending_count,
              COALESCE(SUM("total") FILTER (WHERE "paymentMethod" = 'COD' AND "paymentReceived" = false AND "status" NOT IN ('CANCELLED', 'RETURNED', 'REFUNDED')), 0) AS cod_pending_amount,
              COUNT(*) FILTER (WHERE "orderSource" = 'WHATSAPP')::int AS whatsapp_orders,
              COUNT(*) FILTER (WHERE "orderSource" = 'WEB')::int AS web_orders,
              COUNT(*) FILTER (WHERE "isInsideValley" = true)::int AS inside_orders,
              COUNT(*) FILTER (WHERE "isInsideValley" = false)::int AS outside_orders
            FROM "Order"
          `,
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

      return {
        summary: orderSummaryRows[0] ?? {
          total_orders: 0,
          pending_orders: 0,
          confirmed_orders: 0,
          shipped_orders: 0,
          delivered_orders: 0,
          cancelled_orders: 0,
          returned_orders: 0,
          refunded_orders: 0,
          return_requested_orders: 0,
          confirmed_revenue: 0,
          today_orders: 0,
          today_revenue: 0,
          pending_payment_count: 0,
          pending_payment_amount: 0,
          cod_pending_count: 0,
          cod_pending_amount: 0,
          whatsapp_orders: 0,
          web_orders: 0,
          inside_orders: 0,
          outside_orders: 0,
        },
        lowStockProducts,
        outOfStockCount,
        bestSellingProducts: bestSellingRaw.map((p) => ({
          ...p,
          priceInside: decimalToNumber(p.priceInside),
        })),
        chartSeries,
      };
    },
    ['admin-dashboard-metrics-v1', todayStartIso],
    { tags: ['admin-dashboard', 'orders', 'products'], revalidate: 30 }
  )();

export default async function AdminDashboard() {
  await requireAdminPage();
  const todayStart = getNepalTodayStart();
  const thirtyDaysAgo = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);

  const [config, initialOrderPage, dashboardMetrics] = await Promise.all([
    getSiteConfig(),
    queryAdminOrders({ page: 1, pageSize: 25, sort: 'newest' }),
    getCachedDashboardMetrics(todayStart.toISOString(), thirtyDaysAgo.toISOString()),
  ]);

  const { summary, lowStockProducts, outOfStockCount, bestSellingProducts, chartSeries } =
    dashboardMetrics;

  const currencyCode = normalizeCurrencyCode(config.currencyCode);
  const counts = {
    total: Number(summary.total_orders || 0),
    pending: Number(summary.pending_orders || 0),
    active: Number(summary.confirmed_orders || 0) + Number(summary.shipped_orders || 0),
    delivered: Number(summary.delivered_orders || 0),
  };
  const statusMap: Record<string, number> = {
    PENDING: Number(summary.pending_orders || 0),
    CONFIRMED: Number(summary.confirmed_orders || 0),
    SHIPPED: Number(summary.shipped_orders || 0),
    DELIVERED: Number(summary.delivered_orders || 0),
    CANCELLED: Number(summary.cancelled_orders || 0),
    RETURNED: Number(summary.returned_orders || 0),
    REFUNDED: Number(summary.refunded_orders || 0),
    RETURN_REQUESTED: Number(summary.return_requested_orders || 0),
  };

  const whatsappOrdersCount = Number(summary.whatsapp_orders || 0);
  const webOrdersCount = Number(summary.web_orders || 0);
  const insideCount = Number(summary.inside_orders || 0);
  const outsideCount = Number(summary.outside_orders || 0);

  const revenue = decimalToNumber(summary.confirmed_revenue as any);
  const todayRevenue = decimalToNumber(summary.today_revenue as any);
  const todayCount = Number(summary.today_orders || 0);
  const pendingPaymentCount = Number(summary.pending_payment_count || 0);
  const pendingPaymentAmount = decimalToNumber(summary.pending_payment_amount as any);
  const codPendingCount = Number(summary.cod_pending_count || 0);
  const codPendingAmount = decimalToNumber(summary.cod_pending_amount as any);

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
