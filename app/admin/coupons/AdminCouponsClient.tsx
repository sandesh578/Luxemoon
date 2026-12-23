'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  createCoupon,
  updateCoupon,
  toggleCouponActive,
  softDeleteCoupon,
  restoreCoupon,
  permanentDeleteCoupon,
  duplicateCoupon,
} from '@/app/admin/actions';
import {
  Trash,
  Edit,
  Plus,
  X,
  RotateCcw,
  Copy,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { ProductSearchPicker } from '@/components/admin/ProductSearchPicker';
import { useConfig } from '@/components/Providers';
import { formatCurrency } from '@/lib/currency';
import { toast } from 'sonner';

const toDateTimeLocal = (value?: string | Date | null) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
interface CouponRow {
  id: string;
  code: string;
  description: string | null;
  discountType: string;
  discountValue: number;
  appliesToAll: boolean;
  productIds: string[];
  categoryIds: string[];
  minOrderAmount: number | null;
  maxDiscountCap: number | null;
  usageLimit: number | null;
  usageCount: number;
  perUserLimit: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  deletedAt: string | null;
}

export default function AdminCouponsClient({
  coupons,
  categories,
  filter,
  q,
  page,
  totalPages,
  totalCount,
}: {
  coupons: CouponRow[];
  categories: Array<{ id: string; name: string }>;
  filter: 'ALL' | 'ACTIVE' | 'ARCHIVED' | 'EXPIRED';
  q: string;
  page: number;
  totalPages: number;
  totalCount: number;
}) {
  const router = useRouter();
  const config = useConfig();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteType, setDeleteType] = useState<'soft' | 'hard'>('soft');
  const [isLoading, setIsLoading] = useState(false);

  const [form, setForm] = useState<any>({
    code: '',
    description: '',
    discountType: 'PERCENTAGE',
    discountValue: 0,
    appliesToAll: true,
    productIds: [],
    categoryIds: [],
    minOrderAmount: '',
    maxDiscountCap: '',
    usageLimit: '',
    perUserLimit: 1,
    startsAt: '',
    expiresAt: '',
  });
  const [editingId, setEditingId] = useState<string | null>(null);

  const resetForm = () => {
    setForm({
      code: '',
      description: '',
      discountType: 'PERCENTAGE',
      discountValue: 0,
      appliesToAll: true,
      productIds: [],
      categoryIds: [],
      minOrderAmount: '',
      maxDiscountCap: '',
      usageLimit: '',
      perUserLimit: 1,
      startsAt: '',
      expiresAt: '',
    });
    setEditingId(null);
  };

  const openNew = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEdit = (c: CouponRow) => {
    setForm({
      code: c.code,
      description: c.description || '',
      discountType: c.discountType,
      discountValue: c.discountValue,
      appliesToAll: c.appliesToAll,
      productIds: c.productIds || [],
      categoryIds: c.categoryIds || [],
      minOrderAmount: c.minOrderAmount || '',
      maxDiscountCap: c.maxDiscountCap || '',
      usageLimit: c.usageLimit || '',
      perUserLimit: c.perUserLimit ?? 1,
      startsAt: toDateTimeLocal(c.startsAt),
      expiresAt: toDateTimeLocal(c.expiresAt),
    });
    setEditingId(c.id);
    setIsModalOpen(true);
  };

  const toggleCategory = (catId: string) => {
    setForm((prev: any) => {
      const current: string[] = prev.categoryIds || [];
      return {
        ...prev,
        categoryIds: current.includes(catId)
          ? current.filter((id) => id !== catId)
          : [...current, catId],
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const payload = {
        ...form,
        minOrderAmount: form.minOrderAmount ? Number(form.minOrderAmount) : null,
        maxDiscountCap: form.maxDiscountCap ? Number(form.maxDiscountCap) : null,
        usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
        perUserLimit: form.perUserLimit !== '' ? Number(form.perUserLimit) : 1,
        startsAt: form.startsAt ? new Date(form.startsAt) : null,
        expiresAt: form.expiresAt ? new Date(form.expiresAt) : null,
      };

      const result = editingId
        ? await updateCoupon(editingId, payload)
        : await createCoupon(payload);
      if (!result.success) {
        throw new Error(result.error || 'Failed to save coupon');
      }
      toast.success(editingId ? 'Coupon updated' : 'Coupon created');
      setIsModalOpen(false);
      router.refresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggle = async (id: string, current: boolean) => {
    const res = await toggleCouponActive(id, !current);
    if (res.success) {
      toast.success('Status updated');
      router.refresh();
    } else {
      toast.error(res.error || 'Update failed');
    }
  };

  const handleDuplicate = async (id: string) => {
    const res = await duplicateCoupon(id);
    if (res.success) {
      toast.success('Coupon duplicated');
      router.refresh();
    } else {
      toast.error(res.error || 'Failed to duplicate');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteId) return;
    setIsLoading(true);
    try {
      const res =
        deleteType === 'soft'
          ? await softDeleteCoupon(deleteId)
          : await permanentDeleteCoupon(deleteId);
      if (res.success) {
        toast.success('Coupon updated');
        router.refresh();
      } else {
        toast.error('Operation failed');
      }
    } finally {
      setDeleteId(null);
      setIsLoading(false);
    }
  };

  const handleRestore = async (id: string) => {
    const res = await restoreCoupon(id);
    if (res.success) {
      toast.success('Coupon restored');
      router.refresh();
    } else {
      toast.error('Restore failed');
    }
  };

  const buildUrl = (overrides: Record<string, string | number>) => {
    const params = new URLSearchParams();
    const nextFilter = String(overrides.filter ?? filter);
    const nextQ = String(overrides.q ?? q);
    const nextPage = String(overrides.page ?? page);
    if (nextFilter && nextFilter !== 'ALL') params.set('filter', nextFilter);
    if (nextQ) params.set('q', nextQ);
    if (nextPage !== '1') params.set('page', nextPage);
    const str = params.toString();
    return str ? `/admin/coupons?${str}` : '/admin/coupons';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 font-serif">Promo Codes</h1>
          <p className="text-sm text-stone-500">
            {totalCount.toLocaleString()} promo codes with server-side search, product/category scoping &amp; usage limits.
          </p>
        </div>
        <button
          onClick={openNew}
          className="bg-stone-900 text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-stone-800 transition-colors"
        >
          <Plus className="w-4 h-4" /> Create Coupon
        </button>
      </div>

      <div className="flex flex-col md:flex-row gap-3 justify-between">
        <div className="flex flex-wrap gap-2">
          {(['ALL', 'ACTIVE', 'ARCHIVED', 'EXPIRED'] as const).map((f) => (
            <Link
              key={f}
              href={buildUrl({ filter: f, page: 1 })}
              className={`px-4 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                filter === f
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
              }`}
            >
              {f}
            </Link>
          ))}
        </div>
        <form action="/admin/coupons" method="GET" className="flex gap-2">
          {filter !== 'ALL' && <input type="hidden" name="filter" value={filter} />}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              name="q"
              defaultValue={q}
              placeholder="Search coupon code..."
              className="pl-9 pr-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-1.5 bg-amber-700 text-white rounded-xl text-xs font-bold hover:bg-amber-800"
          >
            Search
          </button>
        </form>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[600px]">
            <thead className="bg-stone-50 text-stone-500 font-medium">
              <tr>
                <th className="px-6 py-4">Code</th>
                <th className="px-6 py-4">Discount</th>
                <th className="px-6 py-4">Scope</th>
                <th className="px-6 py-4">Usage</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {coupons.map((c) => (
                <tr key={c.id} className={`hover:bg-stone-50 transition-colors ${c.deletedAt ? 'opacity-50' : ''}`}>
                  <td className="px-6 py-4 font-bold text-stone-900 whitespace-nowrap">
                    {c.code}
                    {c.description && (
                      <div className="text-xs text-stone-400 font-normal">{c.description}</div>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {c.discountType === 'PERCENTAGE'
                      ? `${c.discountValue}% OFF`
                      : `${formatCurrency(c.discountValue, config.currencyCode)} OFF`}
                  </td>
                  <td className="px-6 py-4 text-xs text-stone-500">
                    {c.appliesToAll
                      ? 'Storewide'
                      : `${c.productIds.length} products, ${c.categoryIds.length} categories`}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-stone-500">
                    <span className="font-bold text-stone-700">{c.usageCount}</span>
                    {c.usageLimit ? ` / ${c.usageLimit}` : ' (unlimited)'}
                  </td>
                  <td className="px-6 py-4">
                    {c.deletedAt ? (
                      <span className="bg-red-100 text-red-600 text-xs font-bold px-2 py-0.5 rounded">
                        Archived
                      </span>
                    ) : (
                      <button
                        onClick={() => handleToggle(c.id, c.isActive)}
                        className={`text-xs font-bold px-2 py-0.5 rounded ${
                          c.isActive ? 'bg-green-100 text-green-700' : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {c.isActive ? 'Active' : 'Draft'}
                      </button>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right flex justify-end gap-2">
                    <button
                      onClick={() => handleDuplicate(c.id)}
                      title="Duplicate"
                      className="p-2 text-stone-400 hover:text-stone-900 transition-colors"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => openEdit(c)}
                      title="Edit"
                      className="p-2 text-stone-400 hover:text-amber-600 transition-colors"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    {c.deletedAt ? (
                      <>
                        <button
                          onClick={() => handleRestore(c.id)}
                          title="Restore"
                          className="p-2 text-stone-400 hover:text-green-600 transition-colors"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setDeleteId(c.id);
                            setDeleteType('hard');
                          }}
                          title="Permanent Delete"
                          className="p-2 text-stone-400 hover:text-red-600 transition-colors"
                        >
                          <Trash className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => {
                          setDeleteId(c.id);
                          setDeleteType('soft');
                        }}
                        title="Archive"
                        className="p-2 text-stone-400 hover:text-red-600 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-6 py-3 bg-stone-50 border-t border-stone-200 flex items-center justify-between text-xs text-stone-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalCount.toLocaleString()} total)
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={buildUrl({ page: page - 1 })}
                className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-stone-200 rounded-lg font-bold"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={buildUrl({ page: page + 1 })}
                className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-stone-200 rounded-lg font-bold"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl p-8">
            <h2 className="text-2xl font-bold font-serif mb-6">
              {editingId ? 'Edit Coupon' : 'Create Coupon'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-6 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Code * (e.g. SUMMER20)
                  </label>
                  <input
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    className="w-full p-2.5 border rounded-xl uppercase font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Internal Description
                  </label>
                  <input
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full p-2.5 border rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Discount Type *
                  </label>
                  <select
                    value={form.discountType}
                    onChange={(e) => setForm({ ...form, discountType: e.target.value })}
                    className="w-full p-2.5 border rounded-xl bg-white"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FIXED">Fixed Amount ({config.currencyCode})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">Value *</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={form.discountValue}
                    onChange={(e) => setForm({ ...form, discountValue: Number(e.target.value) })}
                    className="w-full p-2.5 border rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Starts At (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                    className="w-full p-2.5 border rounded-xl text-stone-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Expires At (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.expiresAt}
                    onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                    className="w-full p-2.5 border rounded-xl text-stone-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Min Order Amount ({config.currencyCode})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.minOrderAmount}
                    onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })}
                    className="w-full p-2.5 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Max Discount Cap ({config.currencyCode}) - Percentage Only
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.maxDiscountCap}
                    onChange={(e) => setForm({ ...form, maxDiscountCap: e.target.value })}
                    disabled={form.discountType === 'FIXED'}
                    className="w-full p-2.5 border rounded-xl disabled:bg-stone-100 disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Total Usage Limit
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.usageLimit}
                    onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
                    placeholder="Unlimited if empty"
                    className="w-full p-2.5 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Per Customer Limit
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.perUserLimit}
                    onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })}
                    className="w-full p-2.5 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-500 mb-1">
                    Applies to Entire Store?
                  </label>
                  <label className="flex items-center gap-2 p-2.5 border rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.appliesToAll}
                      onChange={(e) => setForm({ ...form, appliesToAll: e.target.checked })}
                    />
                    <span className="font-bold text-xs">Yes, all products</span>
                  </label>
                </div>
              </div>

              {!form.appliesToAll && (
                <div className="space-y-4 p-4 rounded-2xl bg-amber-50/50 border border-amber-200/70">
                  <div>
                    <label className="block text-xs font-bold text-stone-600 mb-2">
                      Eligible Categories
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {categories.map((cat) => {
                        const checked = (form.categoryIds || []).includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => toggleCategory(cat.id)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                              checked
                                ? 'bg-stone-900 text-white border-stone-900'
                                : 'bg-white text-stone-600 border-stone-200'
                            }`}
                          >
                            {cat.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-600 mb-2">
                      Eligible Products (Server Search)
                    </label>
                    <ProductSearchPicker
                      mode="multi"
                      values={form.productIds || []}
                      onChange={(ids) => setForm({ ...form, productIds: ids })}
                      placeholder="Search products to include..."
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 text-stone-500 font-bold hover:bg-stone-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-5 py-2.5 bg-stone-900 text-white font-bold rounded-xl hover:bg-stone-800 transition-colors disabled:opacity-50"
                >
                  {isLoading ? 'Saving...' : 'Save Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deleteId}
        onCancel={() => setDeleteId(null)}
        onConfirm={handleDeleteConfirm}
        title={deleteType === 'hard' ? 'Permanently Delete Coupon' : 'Archive Coupon'}
        message={
          deleteType === 'hard'
            ? 'Are you sure? This cannot be undone and will permanently remove this record from the database.'
            : 'Are you sure? Archiving prevents future use but keeps the record for accounting.'
        }
        isLoading={isLoading}
      />
    </div>
  );
}
