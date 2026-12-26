'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { adjustProductStock, markStockAlertNotified } from '@/app/admin/actions';
import { formatNepalDate, formatNepalDateTime } from '@/lib/nepal-time';
import { Boxes, AlertTriangle, Download, Search, Plus, Minus, ChevronLeft, ChevronRight, History, Bell, CalendarClock, CheckCircle2 } from 'lucide-react';

interface StockProduct {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  stock: number;
  expiryDate: string | null;
  totalOrdersCount: number;
  isActive: boolean;
  isArchived: boolean;
  categoryName: string | null;
}

interface StockAlertRow {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  productStock: number;
  email: string | null;
  phone: string | null;
  notifiedAt: string | null;
  createdAt: string;
}

interface LedgerRow {
  id: string;
  productId: string;
  productName: string;
  sku: string | null;
  orderId: string | null;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  note: string | null;
  actorEmail: string | null;
  createdAt: string;
}

interface Props {
  tab: 'levels' | 'ledger' | 'alerts';
  q: string;
  stockFilter: string;
  reasonFilter: string;
  page: number;
  totalPages: number;
  totalCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  expiringSoonCount: number;
  pendingAlertCount: number;
  products: StockProduct[];
  ledgerRows: LedgerRow[];
  alertRows: StockAlertRow[];
}

export function InventoryClient(props: Props) {
  const router = useRouter();
  const [adjustingProduct, setAdjustingProduct] = useState<StockProduct | null>(null);
  const [mode, setMode] = useState<'DELTA' | 'SET'>('DELTA');
  const [value, setValue] = useState('10');
  const [reason, setReason] = useState('RESTOCK');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const buildUrl = (overrides: Record<string, string | number>) => {
    const params = new URLSearchParams();
    const tab = String(overrides.tab ?? props.tab);
    const q = String(overrides.q ?? props.q);
    const stockFilter = String(overrides.stockFilter ?? props.stockFilter);
    const reasonFilter = String(overrides.reasonFilter ?? props.reasonFilter);
    const page = String(overrides.page ?? props.page);

    if (tab !== 'levels') params.set('tab', tab);
    if (q) params.set('q', q);
    if (stockFilter && stockFilter !== 'ALL') params.set('stockFilter', stockFilter);
    if (reasonFilter && reasonFilter !== 'ALL') params.set('reason', reasonFilter);
    if (page !== '1') params.set('page', page);
    const s = params.toString();
    return s ? `/admin/inventory?${s}` : '/admin/inventory';
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingProduct) return;
    setSubmitting(true);
    try {
      const res = await adjustProductStock(
        adjustingProduct.id,
        Number(value),
        mode,
        reason,
        note
      );
      if (res.success) {
        toast.success(`Stock updated to ${res.newStock} units`);
        setAdjustingProduct(null);
        setNote('');
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to adjust stock');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
            Warehouse &amp; Stock Control
          </span>
          <h1 className="text-3xl font-serif font-bold text-stone-900 flex items-center gap-2">
            <Boxes className="w-7 h-7 text-amber-700" /> Inventory Command Center
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            Atomic stock levels, low-stock alerts, and full 10,000+ movement ledger.
          </p>
        </div>

        <a
          href={(() => {
            const qs = new URLSearchParams();
            if (props.reasonFilter !== 'ALL') qs.set('reason', props.reasonFilter);
            if (props.q.trim()) qs.set('q', props.q.trim());
            const qStr = qs.toString();
            return qStr ? `/api/admin/inventory/export?${qStr}` : '/api/admin/inventory/export';
          })()}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-stone-900 text-white rounded-xl text-xs font-bold hover:bg-stone-800 transition shrink-0"
        >
          <Download className="w-4 h-4" /> Export Movement Ledger CSV
        </a>
      </div>

      {/* Alert KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
            Matching Records
          </div>
          <div className="text-2xl font-bold text-stone-900 mt-1 tabular-nums">
            {props.totalCount.toLocaleString()}
          </div>
        </div>
        <Link
          href={buildUrl({ tab: 'levels', stockFilter: 'LOW', page: 1 })}
          className="bg-amber-50 p-4 rounded-2xl border border-amber-200 shadow-sm hover:border-amber-400 transition"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> Low Stock (&le; 10)
          </div>
          <div className="text-2xl font-bold text-amber-900 mt-1 tabular-nums">
            {props.lowStockCount.toLocaleString()}
          </div>
        </Link>
        <Link
          href={buildUrl({ tab: 'levels', stockFilter: 'OUT', page: 1 })}
          className="bg-rose-50 p-4 rounded-2xl border border-rose-200 shadow-sm hover:border-rose-400 transition"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-800">
            Out of Stock
          </div>
          <div className="text-2xl font-bold text-rose-900 mt-1 tabular-nums">
            {props.outOfStockCount.toLocaleString()}
          </div>
        </Link>
        <Link
          href={buildUrl({ tab: 'levels', stockFilter: 'EXPIRING', page: 1 })}
          className="bg-orange-50 p-4 rounded-2xl border border-orange-200 shadow-sm hover:border-orange-400 transition"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-orange-800 flex items-center gap-1">
            <CalendarClock className="w-3.5 h-3.5" /> Expiring (&le; 60d)
          </div>
          <div className="text-2xl font-bold text-orange-900 mt-1 tabular-nums">
            {props.expiringSoonCount.toLocaleString()}
          </div>
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        <Link
          href={buildUrl({ tab: 'levels', page: 1 })}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            props.tab === 'levels'
              ? 'bg-stone-900 text-white'
              : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
          }`}
        >
          Product Stock Levels
        </Link>
        <Link
          href={buildUrl({ tab: 'ledger', page: 1 })}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
            props.tab === 'ledger'
              ? 'bg-stone-900 text-white'
              : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
          }`}
        >
          <History className="w-3.5 h-3.5" /> Inventory Movement History
        </Link>
        <Link
          href={buildUrl({ tab: 'alerts', page: 1 })}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
            props.tab === 'alerts'
              ? 'bg-stone-900 text-white'
              : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
          }`}
        >
          <Bell className="w-3.5 h-3.5" /> Back-in-Stock Requests ({props.pendingAlertCount})
        </Link>
      </div>

      {/* Filters */}
      <form
        action="/admin/inventory"
        method="GET"
        className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm flex flex-col md:flex-row gap-3"
      >
        <input type="hidden" name="tab" value={props.tab} />
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            name="q"
            defaultValue={props.q}
            placeholder={
              props.tab === 'levels'
                ? 'Search products by name or SKU...'
                : 'Search movements by product name, order ID, or actor...'
            }
            className="w-full pl-9 pr-3 py-2 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30"
          />
        </div>
        {props.tab === 'levels' ? (
          <select
            name="stockFilter"
            defaultValue={props.stockFilter}
            className="px-3 py-2 border border-stone-200 rounded-xl text-sm bg-white"
          >
            <option value="ALL">All Stock Statuses</option>
            <option value="LOW">Low Stock (&le; 10)</option>
            <option value="OUT">Out of Stock (0)</option>
            <option value="HEALTHY">Healthy (&gt; 10)</option>
            <option value="EXPIRING">Expiring Soon (&le; 60d)</option>
          </select>
        ) : props.tab === 'ledger' ? (
          <select
            name="reason"
            defaultValue={props.reasonFilter}
            className="px-3 py-2 border border-stone-200 rounded-xl text-sm bg-white"
          >
            <option value="ALL">All Reasons</option>
            <option value="ORDER_PLACED">Order Placed</option>
            <option value="ORDER_CANCELLED">Order Cancelled</option>
            <option value="ORDER_RETURNED">Order Returned</option>
            <option value="RESTOCK">Restock</option>
            <option value="ADMIN_ADJUSTMENT">Admin Adjustment</option>
          </select>
        ) : null}
        <button
          type="submit"
          className="px-5 py-2 bg-amber-700 text-white font-bold text-sm rounded-xl hover:bg-amber-800 transition"
        >
          Filter
        </button>
      </form>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
        {props.tab === 'levels' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-bold">Product</th>
                  <th className="px-4 py-3 font-bold">SKU</th>
                  <th className="px-4 py-3 font-bold">Category</th>
                  <th className="px-4 py-3 font-bold">Batch Expiry</th>
                  <th className="px-4 py-3 font-bold">Units Sold</th>
                  <th className="px-4 py-3 font-bold">Stock On Hand</th>
                  <th className="px-4 py-3 font-bold text-right">Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {props.products.map((p) => {
                  const daysLeft = p.expiryDate
                    ? Math.ceil((new Date(p.expiryDate).getTime() - Date.now()) / 86400_000)
                    : null;
                  return (
                  <tr key={p.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <Link href={`/admin/products/${p.id}`} className="font-bold text-stone-900 hover:underline">
                        {p.name}
                      </Link>
                      {!p.isActive && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 text-[10px]">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-stone-500">{p.sku || '—'}</td>
                    <td className="px-4 py-3 text-stone-600">{p.categoryName || 'Uncategorized'}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {!p.expiryDate ? (
                        <span className="text-stone-400">—</span>
                      ) : daysLeft !== null && daysLeft <= 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">
                          Expired ({formatNepalDate(p.expiryDate)})
                        </span>
                      ) : daysLeft !== null && daysLeft <= 60 ? (
                        <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 font-bold text-[10px]">
                          {daysLeft}d ({formatNepalDate(p.expiryDate)})
                        </span>
                      ) : (
                        <span className="text-stone-600">{formatNepalDate(p.expiryDate)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-stone-700">{p.totalOrdersCount}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                          p.stock === 0
                            ? 'bg-rose-100 text-rose-800'
                            : p.stock <= 10
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {p.stock} units
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustingProduct(p);
                          setMode('DELTA');
                          setValue('10');
                          setReason('RESTOCK');
                          setNote('');
                        }}
                        className="px-3 py-1.5 bg-stone-900 text-white rounded-lg font-bold hover:bg-stone-800 transition"
                      >
                        Adjust Stock
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : props.tab === 'ledger' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-bold">Date</th>
                  <th className="px-4 py-3 font-bold">Product</th>
                  <th className="px-4 py-3 font-bold">Reason</th>
                  <th className="px-4 py-3 font-bold">Change</th>
                  <th className="px-4 py-3 font-bold">Before → After</th>
                  <th className="px-4 py-3 font-bold">Reference / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {props.ledgerRows.map((row) => (
                  <tr key={row.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                      {formatNepalDateTime(new Date(row.createdAt))}
                    </td>
                    <td className="px-4 py-3 font-semibold text-stone-900">
                      {row.productName}
                      {row.sku ? <span className="text-stone-400 font-mono ml-1.5">[{row.sku}]</span> : null}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 font-bold text-[10px]">
                        {row.reason}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold">
                      <span className={row.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        {row.delta >= 0 ? `+${row.delta}` : row.delta}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-stone-600 font-mono">
                      {row.previousStock} → <strong>{row.newStock}</strong>
                    </td>
                    <td className="px-4 py-3 text-stone-500 max-w-xs truncate">
                      {row.orderId ? `#${row.orderId.slice(-8).toUpperCase()} ` : ''}
                      {row.note || row.actorEmail || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-bold">Requested</th>
                  <th className="px-4 py-3 font-bold">Product</th>
                  <th className="px-4 py-3 font-bold">Customer Contact</th>
                  <th className="px-4 py-3 font-bold">Current Stock</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {props.alertRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-stone-400">
                      No back-in-stock requests yet.
                    </td>
                  </tr>
                ) : (
                  props.alertRows.map((a) => (
                    <tr key={a.id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                        {formatNepalDateTime(new Date(a.createdAt))}
                      </td>
                      <td className="px-4 py-3 font-bold text-stone-900">
                        <Link href={`/admin/products/${a.productId}`} className="hover:underline">
                          {a.productName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-stone-700 font-mono">
                        {[a.email, a.phone].filter(Boolean).join(' • ') || '—'}
                      </td>
                      <td className="px-4 py-3 font-bold text-stone-800">{a.productStock} units</td>
                      <td className="px-4 py-3">
                        {a.notifiedAt ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                            <CheckCircle2 className="w-3 h-3" /> Notified
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                            Waiting
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!a.notifiedAt && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await markStockAlertNotified(a.id);
                                if (res.success) {
                                  toast.success('Marked as notified');
                                  router.refresh();
                                } else {
                                  toast.error('Failed to mark alert notified');
                                }
                              } catch {
                                toast.error('Failed to mark alert notified');
                              }
                            }}
                            className="px-3 py-1 bg-stone-900 text-white rounded-lg text-[11px] font-bold hover:bg-stone-800"
                          >
                            Mark Notified
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 bg-stone-50 border-t border-stone-200 flex items-center justify-between text-xs text-stone-600">
          <span>
            Page <strong>{props.page}</strong> of <strong>{props.totalPages}</strong> (
            {props.totalCount.toLocaleString()} records)
          </span>
          <div className="flex items-center gap-2">
            {props.page > 1 && (
              <Link
                href={buildUrl({ page: props.page - 1 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-bold hover:bg-stone-100"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </Link>
            )}
            {props.page < props.totalPages && (
              <Link
                href={buildUrl({ page: props.page + 1 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-bold hover:bg-stone-100"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      {adjustingProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAdjustingProduct(null)}
        >
          <form
            onSubmit={handleAdjustSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-200"
          >
            <div>
              <h2 className="text-lg font-serif font-bold text-stone-900">Adjust Inventory Stock</h2>
              <p className="text-xs text-stone-500 mt-0.5">
                {adjustingProduct.name} (Current: <strong>{adjustingProduct.stock}</strong> units)
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('DELTA')}
                className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                  mode === 'DELTA' ? 'bg-stone-900 text-white border-stone-900' : 'border-stone-200 text-stone-600'
                }`}
              >
                <Plus className="w-3 h-3 inline mr-1" /> / <Minus className="w-3 h-3 inline mr-1" /> Add / Deduct
              </button>
              <button
                type="button"
                onClick={() => setMode('SET')}
                className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                  mode === 'SET' ? 'bg-stone-900 text-white border-stone-900' : 'border-stone-200 text-stone-600'
                }`}
              >
                Set Exact Stock
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-stone-500 mb-1">
                {mode === 'DELTA' ? 'Quantity Change (e.g. +20 or -5)' : 'New Exact Stock Quantity'}
              </label>
              <input
                type="number"
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-stone-500 mb-1">Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-xl text-sm bg-white"
              >
                <option value="RESTOCK">Supplier Restock</option>
                <option value="ADMIN_ADJUSTMENT">Cycle Count / Audit Adjustment</option>
                <option value="ORDER_RETURNED">Customer Return Restock</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-stone-500 mb-1">Note</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional batch / invoice ref..."
                className="w-full px-3 py-2 border border-stone-200 rounded-xl text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustingProduct(null)}
                className="px-4 py-2 text-xs font-bold text-stone-600 hover:bg-stone-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-xs font-bold bg-amber-700 text-white rounded-xl hover:bg-amber-800 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
