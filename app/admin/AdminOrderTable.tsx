'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  updateOrderStatus,
  bulkUpdateOrderStatus,
  togglePaymentReceived,
  updateAdminNotes,
  saveOrderTracking,
  resendNotification,
} from './actions';
import {
  Loader2,
  AlertCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  Truck,
  Package,
  MessageSquare,
  Mail,
  RefreshCcw,
  ChevronDown,
  ChevronUp,
  CalendarDays,
  CheckCircle2,
  Wallet,
  Clock3,
  Download,
  Printer,
  MessageCircle,
  ArrowUpDown,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { sanitizeExternalHref } from '@/lib/security';
import { toast } from 'sonner';
import { STATUS_COLORS, STATUS_LABELS, ORDER_STATUSES } from '@/lib/constants';
import { useConfig } from '@/components/Providers';
import { formatCurrency } from '@/lib/currency';
import {
  buildAdminCustomerWhatsAppMessage,
  buildWhatsAppUrl,
  type AdminWhatsAppTemplateKey,
} from '@/lib/whatsapp';
import type { AdminOrderRow } from '@/lib/admin-orders';
import { formatNepalDate, formatNepalDateTime, formatNepalDayHeading, getNepalDateKey } from '@/lib/nepal-time';

interface OrderDetails {
  id: string;
  address: string;
  landmark?: string | null;
  notes?: string | null;
  orderSource?: string;
  paymentMethod?: string;
  paymentReference?: string | null;
  paymentProofUrl?: string | null;
  subtotal?: number;
  deliveryFee?: number;
  taxAmount?: number;
  couponCode?: string | null;
  couponDiscount?: number | null;
  returnReason?: string | null;
  refundAmount?: number | null;
  paymentReceived?: boolean;
  paymentVerificationStatus?: string;
  paymentVerifiedAt?: string | null;
  paymentVerifiedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
  trackingNumber?: string | null;
  courierName?: string | null;
  adminNotes: string | null;
  items: AdminOrderRow['items'];
  notifications: Array<{
    id: string;
    type: string;
    status: string;
    errorMessage: string | null;
    sentAt: Date | string;
  }>;
  inventoryLogs?: Array<{
    id: string;
    reason: string;
    delta: number;
    createdAt: Date | string;
    actorEmail: string | null;
    product: { name: string };
  }>;
}

function escapeHtmlSafe(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const NEPAL_COURIERS = [
  'Pathao Parcel',
  'Nepal Can Move (NCM)',
  'Upaya',
  'Dash Logistics',
  'Aramex Nepal',
  'Self Delivery',
] as const;

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

const getDayKey = (value: Date | string) => getNepalDateKey(new Date(value));

const getDayLabel = (value: Date | string) => formatNepalDayHeading(value);

export const AdminOrderTable = ({
  initialOrders,
  initialTotalCount,
  initialTotalPages,
  statusCounts,
  totalOrdersCount,
}: {
  initialOrders: AdminOrderRow[];
  initialTotalCount: number;
  initialTotalPages: number;
  statusCounts: Record<string, number>;
  totalOrdersCount: number;
}) => {
  const config = useConfig();
  const formatPrice = (amount: number) => formatCurrency(amount, config.currencyCode);
  const router = useRouter();

  const [orders, setOrders] = useState<AdminOrderRow[]>(initialOrders);
  const [totalCount, setTotalCount] = useState(initialTotalCount);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [fetching, setFetching] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [sort, setSort] = useState<string>('newest');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZE_OPTIONS)[number]>(25);

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [paymentLoadingId, setPaymentLoadingId] = useState<string | null>(null);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());
  const [expandedDayKeys, setExpandedDayKeys] = useState<Set<string>>(
    () => new Set(initialOrders.map((o) => getDayKey(o.createdAt)))
  );
  const [detailsByOrderId, setDetailsByOrderId] = useState<Record<string, OrderDetails>>({});
  const [detailsLoadingId, setDetailsLoadingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    orderId: string;
    status: string;
    phone: string;
    updatedAt: Date;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [trackingInput, setTrackingInput] = useState<Record<string, { tracking: string; courier: string }>>({});
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);

  const isFirstMount = useRef(true);

  const hasActiveQuery =
    page !== 1 ||
    pageSize !== 25 ||
    debouncedSearch !== '' ||
    statusFilter !== 'ALL' ||
    sourceFilter !== 'ALL' ||
    paymentFilter !== 'ALL' ||
    zoneFilter !== 'ALL' ||
    sort !== 'newest' ||
    startDate !== '' ||
    endDate !== '';

  useEffect(() => {
    if (hasActiveQuery) return;
    setOrders(initialOrders);
    setTotalCount(initialTotalCount);
    setTotalPages(initialTotalPages);
  }, [initialOrders, initialTotalCount, initialTotalPages, hasActiveQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchOrders = useCallback(async () => {
    setFetching(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        status: statusFilter,
        source: sourceFilter,
        payment: paymentFilter,
        zone: zoneFilter,
        sort,
      });
      if (debouncedSearch) qs.set('search', debouncedSearch);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);

      const res = await fetch(`/api/admin/orders?${qs.toString()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load orders');
      const data = await res.json();
      setOrders(data.orders || []);
      setTotalCount(data.totalCount || 0);
      setTotalPages(data.totalPages || 1);
      setExpandedDayKeys(new Set((data.orders || []).map((o: AdminOrderRow) => getDayKey(o.createdAt))));
      setExpandedOrderIds(new Set());
    } catch {
      toast.error('Could not refresh orders list');
    } finally {
      setFetching(false);
    }
  }, [page, pageSize, statusFilter, sourceFilter, paymentFilter, zoneFilter, sort, debouncedSearch, startDate, endDate]);

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    void fetchOrders();
  }, [fetchOrders]);

  const groupedOrders = useMemo(() => {
    const grouped = new Map<string, { label: string; orders: AdminOrderRow[] }>();
    for (const order of orders) {
      const key = getDayKey(order.createdAt);
      if (!grouped.has(key)) {
        grouped.set(key, { label: getDayLabel(order.createdAt), orders: [] });
      }
      grouped.get(key)!.orders.push(order);
    }
    return Array.from(grouped.entries()).map(([key, value]) => ({ key, ...value }));
  }, [orders]);

  const handleStatusChange = async (orderId: string, newStatus: string, phone: string, updatedAt: Date) => {
    if (newStatus === 'CANCELLED' || newStatus === 'RETURN_REQUESTED' || newStatus === 'RETURNED' || newStatus === 'REFUNDED') {
      setConfirmAction({ orderId, status: newStatus, phone, updatedAt });
      return;
    }
    await executeStatusChange(orderId, newStatus, phone, updatedAt);
  };

  const executeStatusChange = async (
    orderId: string,
    newStatus: string,
    phone: string,
    updatedAt: Date,
    reason?: string,
    refundAmount?: number
  ): Promise<boolean> => {
    setLoadingId(orderId);
    const tracking = trackingInput[orderId];
    const result = await updateOrderStatus(
      orderId,
      newStatus,
      phone,
      updatedAt,
      reason,
      tracking?.tracking,
      tracking?.courier,
      refundAmount
    );
    setLoadingId(null);
    if (result.success) {
      toast.success(`Order ${STATUS_LABELS[newStatus] || newStatus}`);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, status: newStatus, updatedAt: result.updatedAt || o.updatedAt }
            : o
        )
      );
      router.refresh();
      return true;
    } else {
      toast.error(result.error || 'Failed to update');
      return false;
    }
  };

  const handleSaveTrackingOnly = async (orderId: string, detail: OrderDetails) => {
    const tracking = trackingInput[orderId];
    const courierName = tracking?.courier ?? detail.courierName ?? '';
    const trackingNumber = tracking?.tracking ?? detail.trackingNumber ?? '';
    setLoadingId(orderId);
    const res = await saveOrderTracking(orderId, courierName, trackingNumber);
    setLoadingId(null);
    if (res.success) {
      toast.success('Courier & tracking saved');
      setDetailsByOrderId((prev) => ({
        ...prev,
        [orderId]: { ...detail, courierName, trackingNumber },
      }));
      if (res.updatedAt) {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, updatedAt: res.updatedAt! } : o))
        );
      }
    } else {
      toast.error(res.error || 'Failed to save tracking');
    }
  };

  const toggleDay = (dayKey: string) => {
    setExpandedDayKeys((prev) => {
      const next = new Set(prev);
      if (next.has(dayKey)) next.delete(dayKey);
      else next.add(dayKey);
      return next;
    });
  };

  const refreshOrderDetail = async (orderId: string) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setDetailsByOrderId((prev) => ({ ...prev, [orderId]: data }));
      }
    } catch {
      // Non-fatal refresh
    }
  };

  const toggleOrderDetails = async (orderId: string) => {
    const isCurrentlyExpanded = expandedOrderIds.has(orderId);
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });

    if (isCurrentlyExpanded || detailsByOrderId[orderId] || detailsLoadingId === orderId) return;

    setDetailsLoadingId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load order details');
      const data = await res.json();
      setDetailsByOrderId((prev) => ({ ...prev, [orderId]: data }));
    } catch {
      toast.error('Failed to load order details');
      setExpandedOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    } finally {
      setDetailsLoadingId(null);
    }
  };

  const handlePaymentToggle = async (orderId: string, received: boolean) => {
    setPaymentLoadingId(orderId);
    const res = await togglePaymentReceived(orderId, received);
    setPaymentLoadingId(null);
    if (res.success) {
      toast.success(received ? 'Payment marked as received' : 'Payment marked as pending');
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                paymentReceived: received,
                paymentVerificationStatus: res.paymentVerificationStatus || (received ? 'MANUAL_VERIFIED' : 'UNPAID'),
                updatedAt: res.updatedAt || o.updatedAt,
              }
            : o
        )
      );
    } else {
      toast.error('Failed to update payment status');
    }
  };

  const toggleSelectOrder = (orderId: string) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const handleBulkStatus = async (status: string) => {
    const ids = Array.from(selectedOrderIds);
    if (ids.length === 0) return;
    setBulkLoading(true);
    const res = await bulkUpdateOrderStatus(ids, status);
    setBulkLoading(false);
    if (res.success) {
      toast.success(`Updated ${res.updatedCount ?? ids.length} orders to ${STATUS_LABELS[status] || status}`);
      setSelectedOrderIds(new Set());
      await fetchOrders();
      router.refresh();
    } else {
      toast.error(res.error || 'Bulk update failed');
    }
  };

  const handleExportCsv = () => {
    const qs = new URLSearchParams({
      status: statusFilter,
      source: sourceFilter,
      payment: paymentFilter,
      zone: zoneFilter,
      sort,
    });
    if (debouncedSearch) qs.set('search', debouncedSearch);
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);
    window.location.href = `/api/admin/orders/export?${qs.toString()}`;
  };

  const openCustomerWhatsApp = (
    order: AdminOrderRow,
    template: AdminWhatsAppTemplateKey,
    detail?: OrderDetails
  ) => {
    const tracking = trackingInput[order.id];
    const message = buildAdminCustomerWhatsAppMessage(
      template,
      {
        id: order.id,
        customerName: order.customerName,
        total: order.total,
        trackingNumber: tracking?.tracking ?? detail?.trackingNumber,
        courierName: tracking?.courier ?? detail?.courierName,
        isInsideValley: order.isInsideValley,
      },
      config.currencyCode,
      {
        storeName: config.storeName,
        templates: config.whatsappTemplates,
      }
    );
    window.open(buildWhatsAppUrl(order.phone, message), '_blank', 'noopener,noreferrer');
  };

  const printDocument = (order: AdminOrderRow, detail: OrderDetails, mode: 'slip' | 'invoice') => {
    const win = window.open('', '_blank', 'width=760,height=920');
    if (!win) {
      toast.error('Please allow popups to print document');
      return;
    }
    const itemsHtml = detail.items
      .map(
        (it) =>
          `<tr><td style="padding:8px 0;border-bottom:1px solid #eee;">${escapeHtmlSafe(it.product.name)}${it.variantLabel ? ` <span style="color:#666;font-size:11px;">(${escapeHtmlSafe(it.variantLabel)})</span>` : ''}</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:center;">${it.quantity}</td>${mode === 'invoice' ? `<td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">${escapeHtmlSafe(formatPrice(it.price))}</td>` : ''}<td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">${escapeHtmlSafe(formatPrice(it.price * it.quantity))}</td></tr>`
      )
      .join('');
    const shortId = escapeHtmlSafe(order.id.slice(-8).toUpperCase());
    const subtotalVal = detail.subtotal && detail.subtotal > 0 ? detail.subtotal : detail.items.reduce((s, it) => s + it.price * it.quantity, 0);
    const discountVal = detail.couponDiscount || 0;
    const deliveryVal = detail.deliveryFee || 0;
    const taxVal = detail.taxAmount || 0;

    win.document.write(`
      <html><head><title>${mode === 'invoice' ? 'Invoice' : 'Packing Slip'} #${shortId}</title></head>
      <body style="font-family:Arial,sans-serif;padding:32px;color:#1c1917;max-width:680px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1c1917;padding-bottom:14px;margin-bottom:18px;">
          <div>
            <h1 style="margin:0;font-size:22px;letter-spacing:0.04em;">${escapeHtmlSafe(config.storeName)}</h1>
            <p style="margin:4px 0 0;font-size:12px;color:#57534e;">${escapeHtmlSafe(config.contactAddress)} • ${escapeHtmlSafe(config.contactPhone)}</p>
            <p style="margin:2px 0 0;font-size:12px;color:#57534e;">${escapeHtmlSafe(config.contactEmail)}</p>
          </div>
          <div style="text-align:right;">
            <div style="font-size:11px;font-weight:bold;text-transform:uppercase;color:#b45309;">${mode === 'invoice' ? 'Tax / Sales Invoice' : 'Packing Slip'}</div>
            <strong style="font-size:16px;">#${shortId}</strong><br/>
            <span style="font-size:12px;color:#666;">${escapeHtmlSafe(formatNepalDate(order.createdAt))}</span>
          </div>
        </div>
        <div style="background:#faf8f5;padding:14px;border-radius:8px;margin-bottom:18px;font-size:13px;line-height:1.55;">
          <strong>Customer / Ship To:</strong> ${escapeHtmlSafe(order.customerName)} (${escapeHtmlSafe(order.phone)})<br/>
          ${escapeHtmlSafe(detail.address)}, ${escapeHtmlSafe(order.district)}, ${escapeHtmlSafe(order.province)}<br/>
          ${detail.landmark ? `Landmark: ${escapeHtmlSafe(detail.landmark)}<br/>` : ''}
          <strong>Zone:</strong> ${order.isInsideValley ? 'Inside Kathmandu Valley' : 'Outside Valley'} | <strong>Payment:</strong> ${escapeHtmlSafe(order.paymentMethod || 'COD')} (${order.paymentReceived ? 'PAID' : 'DUE / COLLECT'})
          ${detail.paymentReference ? `<br/><strong>Payment Ref:</strong> ${escapeHtmlSafe(detail.paymentReference)}` : ''}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead><tr style="border-bottom:1px solid #333;"><th style="text-align:left;padding-bottom:6px;">Item</th><th style="text-align:center;padding-bottom:6px;">Qty</th>${mode === 'invoice' ? '<th style="text-align:right;padding-bottom:6px;">Unit Price</th>' : ''}<th style="text-align:right;padding-bottom:6px;">Amount</th></tr></thead>
          <tbody>${itemsHtml}</tbody>
        </table>
        <div style="margin-top:16px;margin-left:auto;max-width:260px;font-size:13px;line-height:1.8;">
          ${mode === 'invoice' ? `
            <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>${escapeHtmlSafe(formatPrice(subtotalVal))}</span></div>
            ${discountVal > 0 ? `<div style="display:flex;justify-content:space-between;color:#15803d;"><span>Coupon (${escapeHtmlSafe(detail.couponCode || '')})</span><span>-${escapeHtmlSafe(formatPrice(discountVal))}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;"><span>Delivery &amp; Handling</span><span>${escapeHtmlSafe(formatPrice(deliveryVal))}</span></div>
            ${taxVal > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Tax / VAT</span><span>${escapeHtmlSafe(formatPrice(taxVal))}</span></div>` : ''}
            <div style="border-top:2px solid #1c1917;margin-top:6px;padding-top:6px;display:flex;justify-content:space-between;font-size:16px;font-weight:bold;"><span>Grand Total</span><span>${escapeHtmlSafe(formatPrice(order.total))}</span></div>
          ` : `<div style="text-align:right;font-size:16px;"><strong>Total: ${escapeHtmlSafe(formatPrice(order.total))}</strong></div>`}
        </div>
        <script>window.print();</script>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <div>
      {/* Filter Toolbar */}
      <div className="p-4 md:p-5 border-b border-stone-200 space-y-3 bg-gradient-to-r from-[#FBF8F4] to-amber-50/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-bold rounded-full transition-colors ${
                statusFilter === 'ALL' ? 'bg-stone-900 text-white' : 'bg-white border border-stone-200 text-stone-700 hover:border-amber-400'
              }`}
            >
              All ({totalOrdersCount})
            </button>
            {ORDER_STATUSES.map((s) => {
              const count = statusCounts[s] || 0;
              return (
                <button
                  type="button"
                  key={s}
                  onClick={() => {
                    setStatusFilter(s);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-bold rounded-full transition-colors ${
                    statusFilter === s ? 'bg-stone-900 text-white' : STATUS_COLORS[s]
                  }`}
                >
                  {STATUS_LABELS[s]} ({count})
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl bg-stone-900 text-white hover:bg-stone-800 transition-colors shadow-sm"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV ({totalCount})
          </button>
        </div>

        {/* Search + Multi-Faceted Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div className="relative lg:col-span-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <input
              placeholder="Search by name, phone, district, or order ID..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs border border-stone-200 rounded-xl focus:border-amber-500 outline-none bg-white"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            className="lg:col-span-2 p-2 text-xs border border-stone-200 rounded-xl bg-white font-semibold text-stone-700"
            aria-label="Filter by channel"
          >
            <option value="ALL">All Channels</option>
            <option value="WHATSAPP">WhatsApp Orders</option>
            <option value="WEB">Web Checkout</option>
            <option value="ADMIN_MANUAL">Manual Orders</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
              setPage(1);
            }}
            className="lg:col-span-2 p-2 text-xs border border-stone-200 rounded-xl bg-white font-semibold text-stone-700"
            aria-label="Filter by payment"
          >
            <option value="ALL">All Payments</option>
            <option value="PAID">Verified / Paid</option>
            <option value="PROOF_SUBMITTED">Proof Submitted (Verify)</option>
            <option value="UNPAID">Unpaid / Pending</option>
            <option value="QR">Fonepay / eSewa QR</option>
            <option value="COD">Cash on Delivery</option>
          </select>

          <select
            value={zoneFilter}
            onChange={(e) => {
              setZoneFilter(e.target.value);
              setPage(1);
            }}
            className="lg:col-span-2 p-2 text-xs border border-stone-200 rounded-xl bg-white font-semibold text-stone-700"
            aria-label="Filter by zone"
          >
            <option value="ALL">All Zones</option>
            <option value="INSIDE">Inside Valley</option>
            <option value="OUTSIDE">Outside Valley</option>
          </select>

          <div className="lg:col-span-2 relative">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="w-full pl-8 pr-2 py-2 text-xs border border-stone-200 rounded-xl bg-white font-semibold text-stone-700"
              aria-label="Sort orders"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="total_desc">Highest Amount</option>
              <option value="total_asc">Lowest Amount</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white"
            title="Start Date"
          />
          <span className="text-xs text-stone-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white"
            title="End Date"
          />
          <select
            value={String(pageSize)}
            onChange={(e) => {
              setPageSize(Number(e.target.value) as (typeof PAGE_SIZE_OPTIONS)[number]);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs border border-stone-200 rounded-lg bg-white font-semibold"
            aria-label="Orders per page"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setExpandedDayKeys(new Set(groupedOrders.map((g) => g.key)))}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white border border-stone-200 hover:border-amber-400"
          >
            Expand Days
          </button>
          <button
            type="button"
            onClick={() => setExpandedDayKeys(new Set())}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white border border-stone-200 hover:border-amber-400"
          >
            Collapse Days
          </button>

          {fetching && (
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
            </span>
          )}
        </div>

        {selectedOrderIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200">
            <span className="text-xs font-bold text-amber-900">
              {selectedOrderIds.size} order(s) selected
            </span>
            <div className="flex flex-wrap gap-2">
              {(['CONFIRMED', 'SHIPPED', 'DELIVERED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => void handleBulkStatus(st)}
                  className="px-3 py-1 rounded-lg bg-white border border-amber-300 text-xs font-bold text-stone-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  Mark {STATUS_LABELS[st] || st}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedOrderIds(new Set())}
                className="px-2.5 py-1 text-xs font-semibold text-stone-500 hover:text-stone-800"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Orders List */}
      <div className={`p-4 space-y-4 transition-opacity ${fetching ? 'opacity-65' : 'opacity-100'}`}>
        {orders.length === 0 && (
          <div className="border border-stone-200 rounded-2xl p-10 text-center bg-stone-50">
            <p className="text-sm font-semibold text-stone-600">No orders match the current filters.</p>
          </div>
        )}

        {groupedOrders.map((group) => {
          const isDayExpanded = expandedDayKeys.has(group.key);
          return (
            <section key={group.key} className="border border-stone-200 rounded-2xl overflow-hidden bg-white shadow-sm">
              <button
                type="button"
                onClick={() => toggleDay(group.key)}
                className="w-full px-4 py-3 bg-[#FBF8F4] border-b border-stone-200 flex items-center justify-between hover:bg-stone-100 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-amber-700" />
                  <span className="font-bold text-stone-900 text-sm">{group.label}</span>
                  <span className="text-xs text-stone-500">({group.orders.length} shown)</span>
                </div>
                {isDayExpanded ? (
                  <ChevronUp className="w-4 h-4 text-stone-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-stone-500" />
                )}
              </button>

              {isDayExpanded && (
                <div className="divide-y divide-stone-100">
                  {group.orders.map((order) => {
                    const isExpanded = expandedOrderIds.has(order.id);
                    const detail = detailsByOrderId[order.id];
                    const createdAt = new Date(order.createdAt);
                    const updatedAt = new Date(order.updatedAt);

                    return (
                      <article key={order.id} className="p-4 md:p-5 hover:bg-stone-50/50 transition-colors">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-start">
                          <div className="md:col-span-3">
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedOrderIds.has(order.id)}
                                onChange={() => toggleSelectOrder(order.id)}
                                aria-label={`Select order ${order.id}`}
                                className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                              />
                              <span className="font-mono text-xs font-bold text-stone-800">
                                #{order.id.slice(-8).toUpperCase()}
                              </span>
                              {order.orderSource === 'WHATSAPP' ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  WHATSAPP
                                </span>
                              ) : order.orderSource === 'ADMIN_MANUAL' ? (
                                <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold">
                                  MANUAL
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[10px] font-bold">
                                  WEB
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 mt-1 text-[11px] text-stone-500">
                              <Clock3 className="w-3 h-3" />
                              {formatNepalDateTime(createdAt)}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-amber-700">
                              <span className="inline-flex items-center gap-1">
                                <Truck className="w-3 h-3" />
                                {order.isInsideValley ? 'Inside Valley' : 'Outside Valley'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                                {order.paymentMethod?.replace('QR_', '') || 'COD'}
                              </span>
                            </div>
                          </div>

                          <div className="md:col-span-2">
                            <div className="font-bold text-stone-900 text-sm">{order.customerName}</div>
                            <div className="text-xs text-stone-600 font-mono">{order.phone}</div>
                            <div className="text-xs text-stone-500 truncate mt-1">
                              {order.district}, {order.province}
                            </div>
                          </div>

                          <div className="md:col-span-3 space-y-1">
                            {order.items.map((item) => (
                              <div key={item.id} className="text-xs text-stone-600">
                                <span className="font-bold">{item.quantity}x</span> {item.product.name}
                                {item.variantLabel ? (
                                  <span className="text-stone-400"> ({item.variantLabel})</span>
                                ) : null}
                              </div>
                            ))}
                            {order._count.items > order.items.length && (
                              <div className="text-xs text-stone-400">
                                +{order._count.items - order.items.length} more items
                              </div>
                            )}
                          </div>

                          <div className="md:col-span-2">
                            <div className="text-sm font-bold text-stone-900 tabular-nums">
                              {formatPrice(order.total)}
                            </div>
                            <div className="mt-2">
                              <select
                                className={`w-full text-xs font-bold rounded-full px-3 py-1.5 border-none focus:ring-2 focus:ring-amber-500 cursor-pointer ${
                                  STATUS_COLORS[order.status] || 'bg-gray-100'
                                }`}
                                value={order.status}
                                disabled={loadingId === order.id}
                                onChange={(e) => handleStatusChange(order.id, e.target.value, order.phone, updatedAt)}
                              >
                                {ORDER_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {STATUS_LABELS[s]}
                                  </option>
                                ))}
                              </select>
                              {loadingId === order.id && (
                                <Loader2 className="w-4 h-4 animate-spin text-stone-400 mt-1" />
                              )}
                            </div>
                          </div>

                          <div className="md:col-span-2 space-y-2">
                            <button
                              type="button"
                              onClick={() => void toggleOrderDetails(order.id)}
                              className="w-full text-xs font-semibold rounded-xl px-3 py-2 border border-stone-200 bg-white hover:border-amber-400 transition-colors"
                            >
                              {detailsLoadingId === order.id
                                ? 'Loading...'
                                : isExpanded
                                ? 'Hide Details'
                                : 'View Details'}
                            </button>

                            <button
                              type="button"
                              disabled={paymentLoadingId === order.id}
                              onClick={() => handlePaymentToggle(order.id, !order.paymentReceived)}
                              className={`w-full flex items-center justify-between rounded-xl px-2.5 py-2 border transition-colors ${
                                order.paymentReceived
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-stone-50 border-stone-200 text-stone-700'
                              } ${paymentLoadingId === order.id ? 'opacity-60 cursor-not-allowed' : ''}`}
                            >
                              <span className="text-[11px] font-bold">Payment</span>
                              <span className="inline-flex items-center gap-1">
                                {paymentLoadingId === order.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : order.paymentReceived ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Wallet className="w-3.5 h-3.5" />
                                )}
                                <span className="text-[11px] font-semibold">
                                  {order.paymentReceived
                                    ? order.paymentVerificationStatus === 'PROVIDER_CONFIRMED'
                                      ? 'Gateway Paid'
                                      : 'Verified'
                                    : order.paymentVerificationStatus === 'PROOF_SUBMITTED'
                                      ? 'Proof Sent'
                                      : 'Pending'}
                                </span>
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openCustomerWhatsApp(order, order.status === 'SHIPPED' ? 'SHIPPED' : 'CONFIRM', detail)
                              }
                              className="w-full text-xs font-bold rounded-xl px-3 py-2 border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors flex items-center justify-center gap-1.5"
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" /> WhatsApp Customer
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-4 bg-[#FBF8F4] border border-stone-200 rounded-2xl p-4 md:p-5 space-y-5 animate-in fade-in duration-200">
                            {!detail ? (
                              <div className="flex items-center gap-2 text-sm text-stone-500">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Loading order details...
                              </div>
                            ) : (
                              <>
                                {/* Order Detail Timeline */}
                                <div className="bg-white border border-stone-200 rounded-xl p-3.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                                      Order Journey Timeline
                                    </span>
                                    <span className="text-[11px] text-stone-500">
                                      Payment State:{' '}
                                      <strong
                                        className={
                                          order.paymentReceived
                                            ? 'text-emerald-700'
                                            : order.paymentVerificationStatus === 'PROOF_SUBMITTED'
                                              ? 'text-amber-700'
                                              : 'text-stone-700'
                                        }
                                      >
                                        {order.paymentVerificationStatus || (order.paymentReceived ? 'MANUAL_VERIFIED' : 'UNPAID')}
                                      </strong>
                                      {order.paymentVerifiedBy ? ` (${order.paymentVerifiedBy})` : ''}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                                    <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-900">
                                      <div className="font-bold">1. Placed</div>
                                      <div className="text-[10px] opacity-80">{formatNepalDateTime(createdAt)}</div>
                                    </div>
                                    <div
                                      className={`p-2 rounded-lg border ${
                                        order.paymentReceived
                                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                          : order.paymentVerificationStatus === 'PROOF_SUBMITTED'
                                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                                            : 'bg-stone-50 border-stone-200 text-stone-600'
                                      }`}
                                    >
                                      <div className="font-bold">
                                        2.{' '}
                                        {order.paymentReceived
                                          ? 'Payment Verified'
                                          : order.paymentVerificationStatus === 'PROOF_SUBMITTED'
                                            ? 'Proof Submitted'
                                            : 'Awaiting Payment'}
                                      </div>
                                      <div className="text-[10px] opacity-80">
                                        {order.paymentVerifiedAt
                                          ? formatNepalDateTime(order.paymentVerifiedAt)
                                          : detail.paymentReference
                                            ? `Ref: ${detail.paymentReference}`
                                            : order.paymentMethod}
                                      </div>
                                    </div>
                                    <div
                                      className={`p-2 rounded-lg border ${
                                        ['CONFIRMED', 'SHIPPED', 'DELIVERED'].includes(order.status)
                                          ? 'bg-blue-50/70 border-blue-200 text-blue-900'
                                          : 'bg-stone-50 border-stone-200 text-stone-500'
                                      }`}
                                    >
                                      <div className="font-bold">3. Confirmed / Packed</div>
                                      <div className="text-[10px] opacity-80">
                                        {detail.courierName ? `Courier: ${detail.courierName}` : 'Kathmandu Hub'}
                                      </div>
                                    </div>
                                    <div
                                      className={`p-2 rounded-lg border ${
                                        order.status === 'DELIVERED'
                                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                          : ['CANCELLED', 'RETURNED', 'REFUNDED'].includes(order.status)
                                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                                            : order.status === 'SHIPPED'
                                              ? 'bg-purple-50 border-purple-200 text-purple-900'
                                              : 'bg-stone-50 border-stone-200 text-stone-500'
                                      }`}
                                    >
                                      <div className="font-bold">4. {STATUS_LABELS[order.status] || order.status}</div>
                                      <div className="text-[10px] opacity-80">
                                        {detail.trackingNumber
                                          ? `Track: ${detail.trackingNumber}`
                                          : `Updated ${formatNepalDateTime(updatedAt)}`}
                                      </div>
                                    </div>
                                  </div>
                                  {detail.inventoryLogs && detail.inventoryLogs.length > 0 && (
                                    <div className="mt-2 pt-2 border-t border-stone-100 flex flex-wrap gap-2 text-[10px] text-stone-500">
                                      <span className="font-bold text-stone-600">Stock Movements:</span>
                                      {detail.inventoryLogs.map((log) => (
                                        <span key={log.id} className="px-2 py-0.5 rounded bg-stone-100 text-stone-700">
                                          {log.product.name} ({log.delta > 0 ? `+${log.delta}` : log.delta} • {log.reason})
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                  <div className="space-y-2">
                                    <h4 className="text-xs font-bold text-stone-700 uppercase flex items-center gap-1">
                                      <Package className="w-3 h-3" /> Shipping
                                    </h4>
                                    <p className="text-xs text-stone-700 leading-relaxed">{detail.address}</p>
                                    <p className="text-xs text-stone-500">
                                      {order.district}, {order.province}
                                    </p>
                                    {detail.landmark && (
                                      <p className="text-xs text-stone-500">Landmark: {detail.landmark}</p>
                                    )}
                                    {detail.notes && (
                                      <p className="text-xs text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-100">
                                        Customer note: {detail.notes}
                                      </p>
                                    )}
                                    {order.rejectionReason && (
                                      <div className="flex items-start gap-1 text-xs text-red-700 bg-red-50 p-2 rounded-lg border border-red-100">
                                        <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                        <span>{order.rejectionReason}</span>
                                      </div>
                                    )}
                                  </div>

                                  <div className="space-y-2">
                                    <h4 className="text-xs font-bold text-stone-700 uppercase flex items-center gap-1">
                                      <Truck className="w-3 h-3" /> Tracking &amp; Courier
                                    </h4>
                                    <select
                                      value={trackingInput[order.id]?.courier ?? detail.courierName ?? ''}
                                      onChange={(e) =>
                                        setTrackingInput((prev) => ({
                                          ...prev,
                                          [order.id]: {
                                            courier: e.target.value,
                                            tracking: prev[order.id]?.tracking ?? detail.trackingNumber ?? '',
                                          },
                                        }))
                                      }
                                      className="w-full p-2 text-xs border border-stone-200 rounded-lg outline-none focus:ring-2 focus:ring-amber-200 bg-white"
                                    >
                                      <option value="">Select Nepal Courier</option>
                                      {NEPAL_COURIERS.map((c) => (
                                        <option key={c} value={c}>
                                          {c}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      placeholder="Tracking Number"
                                      value={trackingInput[order.id]?.tracking ?? detail.trackingNumber ?? ''}
                                      onChange={(e) =>
                                        setTrackingInput((prev) => ({
                                          ...prev,
                                          [order.id]: {
                                            tracking: e.target.value,
                                            courier: prev[order.id]?.courier ?? detail.courierName ?? '',
                                          },
                                        }))
                                      }
                                      className="w-full p-2 text-xs border border-stone-200 rounded-lg outline-none focus:ring-2 focus:ring-amber-200 bg-white"
                                    />
                                    <div className="flex gap-2 items-center">
                                      <button
                                        type="button"
                                        onClick={() => handleSaveTrackingOnly(order.id, detail)}
                                        className="px-3 py-1.5 bg-stone-900 text-white rounded-lg text-[11px] font-bold hover:bg-stone-800 transition"
                                      >
                                        Save Tracking
                                      </button>
                                      {detail.paymentReference && (
                                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
                                          QR Ref: {detail.paymentReference}
                                        </span>
                                      )}
                                    </div>
                                    {(() => {
                                      const safeProofUrl = sanitizeExternalHref(detail.paymentProofUrl);
                                      if (!safeProofUrl) return null;
                                      return (
                                        <a
                                          href={safeProofUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-block text-[11px] font-bold text-amber-800 underline"
                                        >
                                          View Payment Proof Screenshot
                                        </a>
                                      );
                                    })()}
                                  </div>

                                  <div className="space-y-2">
                                    <h4 className="text-xs font-bold text-stone-700 uppercase">Internal Notes</h4>
                                    <textarea
                                      placeholder="Admin notes (Internal only)"
                                      defaultValue={detail.adminNotes || ''}
                                      onBlur={async (e) => {
                                        if (e.target.value !== (detail.adminNotes || '')) {
                                          const res = await updateAdminNotes(order.id, e.target.value);
                                          if (res.success) {
                                            toast.success('Admin notes updated');
                                            const nextNotes = e.target.value;
                                            setDetailsByOrderId((prev) => ({
                                              ...prev,
                                              [order.id]: { ...detail, adminNotes: nextNotes || null },
                                            }));
                                            if (res.updatedAt) {
                                              setOrders((prev) =>
                                                prev.map((o) =>
                                                  o.id === order.id ? { ...o, updatedAt: res.updatedAt! } : o
                                                )
                                              );
                                            }
                                          } else {
                                            toast.error('Failed to update notes');
                                          }
                                        }
                                      }}
                                      className="w-full text-xs p-3 border border-stone-200 rounded-lg resize-y min-h-[90px] focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none bg-white"
                                    />
                                  </div>
                                </div>

                                <div className="pt-1">
                                  <h4 className="text-xs font-bold text-stone-700 uppercase mb-2">All Items</h4>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {detail.items.map((item) => (
                                      <div
                                        key={item.id}
                                        className="text-xs bg-white border border-stone-200 rounded-lg p-2 flex items-center justify-between gap-2"
                                      >
                                        <span className="text-stone-700 truncate">
                                          {item.product.name}
                                          {item.variantLabel ? ` (${item.variantLabel})` : ''}
                                        </span>
                                        <span className="font-semibold text-stone-900 whitespace-nowrap">
                                          {item.quantity}x {formatPrice(item.price)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                <div className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200">
                                  <div className="flex flex-wrap gap-1.5">
                                    {(
                                      [
                                        ['CONFIRM', 'WA: Confirm'],
                                        ['SHIPPED', 'WA: Dispatched'],
                                        ['DELIVERED', 'WA: Delivered'],
                                        ['PAYMENT_REMINDER', 'WA: QR Reminder'],
                                        ['REVIEW_REQUEST', 'WA: Ask Review'],
                                      ] as const
                                    ).map(([tpl, label]) => (
                                      <button
                                        key={tpl}
                                        type="button"
                                        onClick={() => openCustomerWhatsApp(order, tpl, detail)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1"
                                      >
                                        <MessageCircle className="w-3 h-3 text-[#25D366]" /> {label}
                                      </button>
                                    ))}
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => printDocument(order, detail, 'slip')}
                                      className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 hover:border-stone-900 text-xs font-bold text-stone-800 inline-flex items-center gap-1.5"
                                    >
                                      <Printer className="w-3.5 h-3.5" /> Packing Slip
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => printDocument(order, detail, 'invoice')}
                                      className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-xs font-bold text-white inline-flex items-center gap-1.5"
                                    >
                                      <Printer className="w-3.5 h-3.5" /> Print Invoice
                                    </button>
                                  </div>
                                </div>

                                <div className="pt-4 border-t border-stone-200">
                                  <div className="flex flex-wrap justify-between items-center mb-3 gap-2">
                                    <h4 className="text-xs font-bold text-stone-700 uppercase flex items-center gap-1">
                                      <MessageSquare className="w-3 h-3" /> Notification Logs
                                    </h4>
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          setResendingId(order.id + '-SMS');
                                          const res = await resendNotification(order.id, 'SMS');
                                          if (res.success) {
                                            toast.success('SMS notification sent');
                                            await refreshOrderDetail(order.id);
                                          } else {
                                            toast.error(res.error || 'SMS notification failed');
                                          }
                                          setResendingId(null);
                                        }}
                                        disabled={!!resendingId}
                                        className="flex items-center gap-1 text-[10px] font-bold bg-amber-50 text-amber-700 px-2 py-1 rounded hover:bg-amber-100 disabled:opacity-50"
                                      >
                                        {resendingId === order.id + '-SMS' ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <RefreshCcw className="w-3 h-3" />
                                        )}
                                        Resend SMS
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          setResendingId(order.id + '-EMAIL');
                                          const res = await resendNotification(order.id, 'EMAIL');
                                          if (res.success) {
                                            toast.success('Email notification sent');
                                            await refreshOrderDetail(order.id);
                                          } else {
                                            toast.error(res.error || 'Email notification failed');
                                          }
                                          setResendingId(null);
                                        }}
                                        disabled={!!resendingId}
                                        className="flex items-center gap-1 text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-1 rounded hover:bg-blue-100 disabled:opacity-50"
                                      >
                                        {resendingId === order.id + '-EMAIL' ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <RefreshCcw className="w-3 h-3" />
                                        )}
                                        Resend Email
                                      </button>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    {!detail.notifications || detail.notifications.length === 0 ? (
                                      <p className="text-[10px] text-stone-400 italic">No notifications sent yet.</p>
                                    ) : (
                                      detail.notifications.map((notif) => (
                                        <div
                                          key={notif.id}
                                          className="flex flex-wrap items-center justify-between gap-2 text-[10px] bg-white p-2 rounded border border-stone-200"
                                        >
                                          <div className="flex items-center gap-2">
                                            {notif.type === 'SMS' ? (
                                              <MessageSquare className="w-3 h-3 text-amber-500" />
                                            ) : (
                                              <Mail className="w-3 h-3 text-blue-500" />
                                            )}
                                            <span className="font-bold">{notif.type}</span>
                                            <span className="text-stone-400">
                                              {formatNepalDateTime(notif.sentAt)}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            {notif.status === 'SUCCESS' ? (
                                              <span className="text-green-600 font-bold">SENT</span>
                                            ) : (
                                              <div className="flex items-center gap-1 text-red-600 font-bold">
                                                <span>FAILED</span>
                                                {notif.errorMessage && (
                                                  <span className="text-stone-400 font-normal">
                                                    ({notif.errorMessage})
                                                  </span>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Server-Backed Pagination */}
      {totalCount > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between p-4 border-t border-stone-200 gap-2 bg-[#FBF8F4]">
          <span className="text-xs text-stone-600 font-medium">
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of{' '}
            <strong>{totalCount.toLocaleString()}</strong> orders
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || fetching}
              className="p-2 rounded-lg bg-white border border-stone-200 disabled:opacity-30 hover:border-amber-400 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs px-3 py-1.5 text-stone-700 font-bold">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || fetching}
              className="p-2 rounded-lg bg-white border border-stone-200 disabled:opacity-30 hover:border-amber-400 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Cancel / Return / Refund Confirmation Modal */}
      <ConfirmModal
        open={!!confirmAction}
        title={confirmAction ? `Update Order to ${STATUS_LABELS[confirmAction.status] || confirmAction.status}` : 'Update Order'}
        message="Please provide a reason or note for this status change (stock will be restored automatically for cancellations/returns)."
        variant="danger"
        confirmLabel={confirmAction ? `Confirm ${STATUS_LABELS[confirmAction.status] || confirmAction.status}` : 'Confirm'}
        onCancel={() => {
          setConfirmAction(null);
          setCancelReason('');
          setRefundAmountInput('');
        }}
        onConfirm={async () => {
          if (confirmAction) {
            const parsedRefund =
              confirmAction.status === 'REFUNDED' && refundAmountInput.trim()
                ? Number(refundAmountInput)
                : undefined;
            const ok = await executeStatusChange(
              confirmAction.orderId,
              confirmAction.status,
              confirmAction.phone,
              confirmAction.updatedAt,
              cancelReason || 'No reason provided',
              parsedRefund !== undefined && Number.isFinite(parsedRefund) && parsedRefund >= 0
                ? parsedRefund
                : undefined
            );
            if (!ok) return;
          }
          setConfirmAction(null);
          setCancelReason('');
          setRefundAmountInput('');
        }}
      >
        <div className="space-y-3">
          {confirmAction?.status === 'REFUNDED' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">
                Refund Amount (optional, defaults to full order total)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Leave blank for full refund"
                value={refundAmountInput}
                onChange={(e) => setRefundAmountInput(e.target.value)}
                className="w-full p-3 border border-stone-200 rounded-xl text-sm focus:ring-2 focus:ring-red-200 focus:border-red-500 outline-none transition-all"
              />
            </div>
          )}
          <input
            autoFocus
            placeholder="Reason or refund note"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            className="w-full p-3 border border-stone-200 rounded-xl text-sm focus:ring-2 focus:ring-red-200 focus:border-red-500 outline-none transition-all"
          />
        </div>
      </ConfirmModal>
    </div>
  );
};
