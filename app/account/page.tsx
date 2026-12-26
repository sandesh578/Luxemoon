'use client';

import React, { Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  User,
  MapPin,
  Package,
  LogOut,
  Loader2,
  Plus,
  Pencil,
  Trash2,
  Star,
  ChevronRight,
  Phone,
  Mail,
  Lock,
  Printer,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useConfig, useCart } from '@/components/Providers';
import { formatCurrency } from '@/lib/currency';
import { getAreasForRegion, SHIPPING_REGIONS } from '@/lib/region-data';
import { clearCachedSession, emitSessionChanged } from '@/lib/session-client';
import { optimizeImage } from '@/lib/image';
import { toast } from 'sonner';

type Tab = 'profile' | 'addresses' | 'orders';

const isTab = (value: string | null): value is Tab =>
  value === 'profile' || value === 'addresses' || value === 'orders';

interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
}

interface Address {
  id: string;
  fullName: string;
  phone: string;
  province: string;
  district: string;
  city: string;
  address: string;
  landmark: string | null;
  isDefault: boolean;
}

interface OrderItem {
  id: string;
  quantity: number;
  price: number;
  variantLabel?: string | null;
  product: {
    id: string;
    name: string;
    images: string[];
    slug: string;
    stock: number;
    priceInside: number;
    priceOutside: number;
    discountPercent?: number;
    discountFixed?: number | null;
    discountStart?: string | null;
    discountEnd?: string | null;
    variants?: Array<{ name: string; stock?: number; priceInside?: number; priceOutside?: number }> | null;
    isActive: boolean;
    isArchived: boolean;
    isDeleted: boolean;
    isDraft: boolean;
  };
}

function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface Order {
  id: string;
  status: string;
  total: number;
  subtotal?: number;
  deliveryFee?: number;
  taxAmount?: number;
  couponDiscount?: number | null;
  paymentMethod?: string;
  createdAt: string;
  customerName: string;
  address?: string;
  district?: string;
  province?: string;
  phone?: string;
  trackingNumber: string | null;
  courierName: string | null;
  items: OrderItem[];
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  CONFIRMED: 'bg-blue-100 text-blue-800',
  SHIPPED: 'bg-indigo-100 text-indigo-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  RETURN_REQUESTED: 'bg-orange-100 text-orange-800',
  RETURNED: 'bg-stone-200 text-stone-700',
  CANCELLED: 'bg-red-100 text-red-800',
  REFUNDED: 'bg-teal-100 text-teal-800',
};

function AccountPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const config = useConfig();
  const { addToCart } = useCart();
  const formatPrice = (amount: number) => formatCurrency(amount, config.currencyCode);

  const [activeTab, setActiveTab] = useState<Tab>('profile');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersTotalPages, setOrdersTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Profile edit state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Address modal
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [addressForm, setAddressForm] = useState({
    fullName: '',
    phone: '',
    province: 'Bagmati',
    district: 'Kathmandu',
    city: '',
    address: '',
    landmark: '',
    isDefault: false,
  });
  const [addressSaving, setAddressSaving] = useState(false);

  const provinces = useMemo(() => Object.keys(SHIPPING_REGIONS), []);
  const districts = useMemo(
    () => getAreasForRegion(addressForm.province),
    [addressForm.province]
  );

  const fetchProfile = useCallback(async () => {
    const res = await fetch('/api/user/profile');
    if (res.status === 401) {
      clearCachedSession();
      emitSessionChanged({ authenticated: false });
      router.replace('/login?redirect=/account');
      return;
    }
    if (!res.ok) {
      throw new Error('Could not load account profile.');
    }
    const data = await res.json();
    setProfile(data);
    setEditName(data.name);
    setEditPhone(data.phone || '');
  }, [router]);

  const fetchAddresses = useCallback(async () => {
    const res = await fetch('/api/user/addresses');
    if (!res.ok) {
      throw new Error('Could not load saved addresses.');
    }
    setAddresses(await res.json());
  }, []);

  const fetchOrders = useCallback(async (page = 1) => {
    const res = await fetch(`/api/user/orders?page=${page}`);
    if (!res.ok) {
      throw new Error('Could not load orders.');
    }
    const data = await res.json();
    setOrders(data.orders);
    setOrdersTotalPages(data.totalPages);
    setOrdersPage(data.currentPage);
  }, []);

  const loadAccountData = useCallback(() => {
    setLoading(true);
    setLoadError('');
    Promise.all([fetchProfile(), fetchAddresses(), fetchOrders()])
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load account details.');
      })
      .finally(() => setLoading(false));
  }, [fetchProfile, fetchAddresses, fetchOrders]);

  useEffect(() => {
    loadAccountData();
  }, [loadAccountData]);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (isTab(tab)) {
      setActiveTab(tab);
      return;
    }
    setActiveTab('profile');
  }, [searchParams]);

  const handleTabChange = (tab: Tab) => {
    setActiveTab(tab);
    router.replace(tab === 'profile' ? '/account' : `/account?tab=${tab}`, { scroll: false });
  };

  const [profileErr, setProfileErr] = useState(false);

  const handleProfileSave = async () => {
    setProfileSaving(true);
    setProfileMsg('');
    setProfileErr(false);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editName, phone: editPhone || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setProfile((prev) => (prev ? { ...prev, ...data } : prev));
        setProfileMsg('Profile updated successfully');
        emitSessionChanged({
          authenticated: true,
          user: { userId: data.id, email: data.email, name: data.name },
        });
      } else {
        setProfileErr(true);
        setProfileMsg(data.error || 'Failed to update profile');
      }
    } catch {
      setProfileErr(true);
      setProfileMsg('Network error. Please try again.');
    } finally {
      setProfileSaving(false);
      setTimeout(() => setProfileMsg(''), 3500);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }
    setPasswordSaving(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Failed to update password');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      toast.success('Password updated cleanly');
    } catch {
      toast.error('Network error while updating password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!confirm('Are you sure you want to cancel this pending order?')) return;
    setCancellingId(orderId);
    try {
      const res = await fetch(`/api/user/orders/${orderId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancelled by customer from account dashboard' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Unable to cancel order');
        return;
      }
      toast.success('Order cancelled');
      await fetchOrders(ordersPage);
    } catch {
      toast.error('Network error while cancelling order.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleBuyAgain = (order: Order) => {
    let added = 0;
    let skippedInvalidVariant = 0;
    for (const item of order.items) {
      const p = item.product;
      if (!p || !p.isActive || p.isArchived || p.isDeleted || p.isDraft || p.stock <= 0) continue;
      const productVariants = Array.isArray(p.variants) ? p.variants.filter((v) => v?.name) : [];
      const matchedVariant =
        item.variantLabel && productVariants.length > 0
          ? productVariants.find((v) => v?.name === item.variantLabel)
          : null;
      if (item.variantLabel && productVariants.length > 0 && !matchedVariant) {
        skippedInvalidVariant++;
        continue;
      }
      const resolvedVariantLabel =
        productVariants.length > 0 ? matchedVariant?.name || productVariants[0].name : null;
      const effectiveStock =
        typeof matchedVariant?.stock === 'number'
          ? Math.min(p.stock, Math.max(0, matchedVariant.stock))
          : p.stock;
      if (effectiveStock <= 0) continue;
      const priceInside =
        typeof matchedVariant?.priceInside === 'number' && matchedVariant.priceInside > 0
          ? matchedVariant.priceInside
          : Number(p.priceInside) || item.price;
      const priceOutside =
        typeof matchedVariant?.priceOutside === 'number' && matchedVariant.priceOutside > 0
          ? matchedVariant.priceOutside
          : Number(p.priceOutside) || item.price;

      addToCart(
        {
          id: p.id,
          slug: p.slug,
          name: p.name,
          description: '',
          priceInside,
          priceOutside,
          originalPrice: null,
          discountPercent: p.discountPercent,
          discountFixed: p.discountFixed,
          discountStart: p.discountStart,
          discountEnd: p.discountEnd,
          stock: effectiveStock,
          images: p.images || [],
          features: [],
          category: 'Haircare',
          variantLabel: resolvedVariantLabel,
        },
        Math.min(item.quantity, effectiveStock)
      );
      added++;
    }
    if (added > 0) {
      toast.success(`Added ${added} item${added > 1 ? 's' : ''} back to your bag`);
    } else if (skippedInvalidVariant > 0) {
      toast.error('Option from this past order changed. Please select a new option on the product page.');
    } else {
      toast.error('Items from this order are currently out of stock');
    }
  };

  const printCustomerReceipt = (order: Order) => {
    const win = window.open('', '_blank', 'width=680,height=860');
    if (!win) {
      toast.error('Please allow popups to print receipt');
      return;
    }
    const itemsRows = order.items
      .map(
        (it) =>
          `<tr><td style="padding:8px 0;border-bottom:1px solid #eee;">${escapeHtml(it.product.name)}${it.variantLabel ? ` (${escapeHtml(it.variantLabel)})` : ''}</td><td style="text-align:center;border-bottom:1px solid #eee;">${it.quantity}</td><td style="text-align:right;border-bottom:1px solid #eee;">${escapeHtml(formatPrice(it.price * it.quantity))}</td></tr>`
      )
      .join('');
    const breakdownRows = [
      order.deliveryFee && order.deliveryFee > 0
        ? `<tr><td colspan="2" style="padding:6px 0;color:#57534e;">Delivery & COD Fee</td><td style="text-align:right;padding:6px 0;">${escapeHtml(formatPrice(order.deliveryFee))}</td></tr>`
        : '',
      order.couponDiscount && order.couponDiscount > 0
        ? `<tr><td colspan="2" style="padding:6px 0;color:#059669;">Coupon Discount</td><td style="text-align:right;padding:6px 0;color:#059669;">-${escapeHtml(formatPrice(order.couponDiscount))}</td></tr>`
        : '',
    ].join('');
    win.document.write(`
      <html><head><title>Receipt #${escapeHtml(order.id.slice(-8).toUpperCase())}</title></head>
      <body style="font-family:Arial,sans-serif;padding:28px;color:#1c1917;max-width:620px;margin:0 auto;">
        <h1 style="margin:0;">${escapeHtml(config.storeName)}</h1>
        <p style="color:#57534e;font-size:12px;">Order Receipt #${escapeHtml(order.id.slice(-8).toUpperCase())} • ${escapeHtml(new Date(order.createdAt).toLocaleDateString('en-US', { timeZone: 'Asia/Kathmandu' }))}</p>
        <hr/>
        <p style="font-size:13px;"><strong>Customer:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.phone || '')})<br/>
        <strong>Address:</strong> ${escapeHtml(order.address || '')}, ${escapeHtml(order.district || '')}, ${escapeHtml(order.province || '')}<br/>
        <strong>Status:</strong> ${escapeHtml(order.status)} | <strong>Payment:</strong> ${escapeHtml(order.paymentMethod || 'COD')}</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead><tr><th style="text-align:left;">Item</th><th>Qty</th><th style="text-align:right;">Total</th></tr></thead>
          <tbody>${itemsRows}${breakdownRows}</tbody>
        </table>
        <div style="text-align:right;margin-top:16px;font-size:16px;"><strong>Total Paid/Due: ${escapeHtml(formatPrice(order.total))}</strong></div>
        <script>window.print();</script>
      </body></html>
    `);
    win.document.close();
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      clearCachedSession();
      try {
        localStorage.removeItem('lm_wishlist');
      } catch {
        // Ignore storage errors
      }
      emitSessionChanged({ authenticated: false });
      window.location.href = '/';
    }
  };

  const openAddressModal = (addr?: Address) => {
    if (addr) {
      setEditingAddress(addr);
      setAddressForm({
        fullName: addr.fullName,
        phone: addr.phone,
        province: addr.province,
        district: addr.district,
        city: addr.city,
        address: addr.address,
        landmark: addr.landmark || '',
        isDefault: addr.isDefault,
      });
    } else {
      setEditingAddress(null);
      setAddressForm({
        fullName: profile?.name || '',
        phone: profile?.phone || '',
        province: 'Bagmati',
        district: 'Kathmandu',
        city: '',
        address: '',
        landmark: '',
        isDefault: false,
      });
    }
    setShowAddressModal(true);
  };

  const handleAddressSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setAddressSaving(true);
    const method = editingAddress ? 'PUT' : 'POST';
    const body = editingAddress ? { id: editingAddress.id, ...addressForm } : addressForm;
    try {
      const res = await fetch('/api/user/addresses', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        await fetchAddresses();
        setShowAddressModal(false);
        toast.success(editingAddress ? 'Address updated' : 'Address saved');
      } else {
        toast.error(data.error || 'Please fill all required address fields');
      }
    } catch {
      toast.error('Network error while saving address');
    } finally {
      setAddressSaving(false);
    }
  };

  const handleAddressDelete = async (id: string) => {
    if (!confirm('Delete this address?')) return;
    try {
      const res = await fetch(`/api/user/addresses?id=${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || 'Failed to delete address');
        return;
      }
      await fetchAddresses();
      toast.success('Address removed');
    } catch {
      toast.error('Network error while deleting address');
    }
  };

  const handleSetDefault = async (id: string) => {
    try {
      const res = await fetch('/api/user/addresses', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, isDefault: true }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || 'Failed to update default address');
        return;
      }
      await fetchAddresses();
    } catch {
      toast.error('Network error while updating default address');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6EFE7] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-stone-400" />
      </div>
    );
  }

  const tabs = [
    { key: 'profile' as Tab, label: 'Profile', icon: User },
    { key: 'addresses' as Tab, label: 'Addresses', icon: MapPin },
    { key: 'orders' as Tab, label: 'Orders', icon: Package },
  ];

  return (
    <div className="min-h-screen bg-[#FDFCFB]">
      <div className="max-w-5xl mx-auto px-4 py-10 md:py-16">
        <div className="mb-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1">
              <h1 className="text-3xl md:text-4xl font-serif font-bold text-stone-900 tracking-tight">
                My Account
              </h1>
              <div className="flex items-center gap-2 text-stone-500">
                <p className="text-sm font-medium">
                  Welcome back, <span className="text-amber-800">{profile?.name || 'Valued Customer'}</span>
                </p>
                {profile?.createdAt && (
                  <>
                    <span className="w-1 h-1 rounded-full bg-stone-300" />
                    <p className="text-[10px] uppercase tracking-widest font-bold">
                      Member since {new Date(profile.createdAt).getFullYear()}
                    </p>
                  </>
                )}
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center justify-center gap-2 px-6 py-2.5 rounded-full border border-stone-200 text-sm font-bold text-stone-600 hover:bg-red-50 hover:text-red-600 hover:border-red-100 transition-all w-fit"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
          {loadError && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={loadAccountData}
                className="px-3 py-1 rounded-full bg-white border border-rose-200 text-rose-800 hover:bg-rose-100"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        <div className="relative mb-12">
          <div className="bg-white rounded-[20px] p-1.5 shadow-sm border border-stone-100 flex items-center w-full">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => handleTabChange(tab.key)}
                className={`flex-1 flex items-center justify-center gap-2 px-3 py-3 rounded-[14px] text-xs md:text-sm font-bold transition-all whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'bg-stone-900 text-white shadow-lg shadow-stone-900/10'
                    : 'text-stone-400 hover:text-stone-600 hover:bg-stone-50/80'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-8">
          {activeTab === 'profile' && profile && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="bg-white rounded-[32px] shadow-sm border border-stone-100 p-8">
                <div className="flex items-center gap-4 mb-8">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 flex items-center justify-center border border-amber-100">
                    <User className="w-6 h-6 text-amber-700" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-stone-900">Personal Information</h2>
                    <p className="text-sm text-stone-500">Manage your profile details.</p>
                  </div>
                </div>

                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-stone-400 uppercase tracking-[0.2em] ml-1">
                      Full Name
                    </label>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-4 py-3.5 rounded-2xl border border-stone-200 bg-stone-50/50 text-sm font-medium text-stone-900 focus:outline-none focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-stone-400 uppercase tracking-[0.2em] ml-1">
                      Phone Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-stone-400 absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="+977 98XXXXXXXX"
                        className="w-full pl-11 pr-4 py-3.5 rounded-2xl border border-stone-200 bg-stone-50/50 text-sm font-medium text-stone-900 focus:outline-none focus:bg-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-stone-400 uppercase tracking-[0.2em] ml-1">
                      Email Address
                    </label>
                    <div className="flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-stone-50/80 border border-stone-100 text-sm text-stone-500">
                      <Mail className="w-4 h-4" />
                      <span className="font-medium truncate">{profile.email}</span>
                      <span className="ml-auto text-[9px] bg-stone-200 text-stone-500 px-2 py-0.5 rounded-full font-bold">
                        LOCKED
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-2">
                    <button
                      onClick={handleProfileSave}
                      disabled={profileSaving}
                      className="px-8 py-3.5 bg-stone-900 text-white text-sm font-bold rounded-full hover:bg-stone-800 disabled:opacity-60 flex items-center gap-2"
                    >
                      {profileSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                      Save Changes
                    </button>
                    {profileMsg && (
                      <span className={`text-xs font-bold ${profileErr ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {profileMsg}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <form
                onSubmit={handlePasswordChange}
                className="bg-white rounded-[32px] shadow-sm border border-stone-100 p-8 space-y-5 h-fit"
              >
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-14 h-14 rounded-2xl bg-stone-100 flex items-center justify-center">
                    <Lock className="w-6 h-6 text-stone-700" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-stone-900">Change Password</h2>
                    <p className="text-sm text-stone-500">Keep your account protected.</p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-stone-400 uppercase tracking-[0.2em]">
                    Current Password
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-4 py-3.5 rounded-2xl border border-stone-200 bg-stone-50/50 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-stone-400 uppercase tracking-[0.2em]">
                    New Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-4 py-3.5 rounded-2xl border border-stone-200 bg-stone-50/50 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="px-8 py-3.5 bg-amber-700 text-white text-sm font-bold rounded-full hover:bg-amber-800 disabled:opacity-60 flex items-center gap-2"
                >
                  {passwordSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Update Password
                </button>
              </form>
            </div>
          )}

          {activeTab === 'addresses' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-stone-900">Delivery Addresses</h2>
                  <p className="text-sm text-stone-500">Your saved locations for faster checkout.</p>
                </div>
                <button
                  onClick={() => openAddressModal()}
                  className="flex items-center justify-center gap-2 px-8 py-3.5 bg-stone-900 text-white text-sm font-bold rounded-full hover:bg-stone-800"
                >
                  <Plus className="w-4 h-4" /> Add New Address
                </button>
              </div>

              {addresses.length === 0 ? (
                <div className="bg-white rounded-[40px] shadow-sm border border-stone-100 p-16 text-center">
                  <MapPin className="w-10 h-10 text-stone-200 mx-auto mb-4" />
                  <h3 className="text-lg font-bold text-stone-900 mb-2">No addresses saved yet</h3>
                  <button
                    onClick={() => openAddressModal()}
                    className="px-8 py-3 bg-stone-100 text-stone-700 font-bold rounded-full hover:bg-stone-200"
                  >
                    Create First Address
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="group bg-white rounded-[32px] shadow-sm border border-stone-100 p-6 md:p-8 relative"
                    >
                      {addr.isDefault && (
                        <div className="absolute top-6 right-6 flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-700 text-[10px] font-bold rounded-full border border-amber-100">
                          <Star className="w-3 h-3 fill-amber-500" /> DEFAULT
                        </div>
                      )}
                      <h3 className="font-bold text-stone-900">{addr.fullName}</h3>
                      <p className="text-xs font-medium text-stone-500 mb-3">{addr.phone}</p>
                      <p className="text-sm text-stone-700">
                        {addr.address}, {addr.city}
                      </p>
                      <p className="text-sm text-stone-500 mb-6">
                        {addr.district}, {addr.province}
                      </p>

                      <div className="flex items-center gap-4 pt-4 border-t border-stone-100">
                        <button
                          onClick={() => openAddressModal(addr)}
                          className="flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          onClick={() => handleAddressDelete(addr.id)}
                          className="flex items-center gap-1.5 text-xs font-bold text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                        {!addr.isDefault && (
                          <button
                            onClick={() => handleSetDefault(addr.id)}
                            className="ml-auto text-xs font-bold text-amber-700 hover:underline"
                          >
                            Set as default
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {showAddressModal && (
                <div
                  className="fixed inset-0 z-[150] overflow-y-auto bg-black/40 backdrop-blur-[3px] px-4 py-10"
                  onClick={() => setShowAddressModal(false)}
                >
                  <div
                    className="relative mx-auto max-w-2xl rounded-[32px] border border-stone-100 bg-white p-8 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <h3 className="text-2xl font-serif font-bold text-stone-900 mb-6">
                      {editingAddress ? 'Update Address' : 'New Delivery Address'}
                    </h3>

                    <form onSubmit={handleAddressSave}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          Receiver Name *
                        </label>
                        <input
                          required
                          value={addressForm.fullName}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, fullName: e.target.value }))
                          }
                          className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          Phone *
                        </label>
                        <input
                          required
                          value={addressForm.phone}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, phone: e.target.value }))
                          }
                          placeholder="98XXXXXXXX"
                          className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          Province *
                        </label>
                        <select
                          value={addressForm.province}
                          onChange={(e) => {
                            const nextProv = e.target.value;
                            const nextDist = getAreasForRegion(nextProv)[0] || '';
                            setAddressForm((prev) => ({
                              ...prev,
                              province: nextProv,
                              district: nextDist,
                            }));
                          }}
                          className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm bg-white"
                        >
                          {provinces.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          District / City *
                        </label>
                        <select
                          value={addressForm.district}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, district: e.target.value }))
                          }
                          className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm bg-white"
                        >
                          {districts.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          City / Municipality *
                        </label>
                        <input
                          required
                          value={addressForm.city}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, city: e.target.value }))
                          }
                          placeholder="e.g. Lalitpur"
                          className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          Landmark
                        </label>
                        <input
                          value={addressForm.landmark}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, landmark: e.target.value }))
                          }
                          placeholder="Optional"
                          className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-stone-500 uppercase block mb-1">
                          Street Address *
                        </label>
                        <input
                          required
                          value={addressForm.address}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, address: e.target.value }))
                          }
                          className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-2 pt-2">
                        <input
                          type="checkbox"
                          id="isDefault"
                          checked={addressForm.isDefault}
                          onChange={(e) =>
                            setAddressForm((prev) => ({ ...prev, isDefault: e.target.checked }))
                          }
                          className="h-4 w-4 accent-stone-900"
                        />
                        <label htmlFor="isDefault" className="text-sm font-semibold text-stone-700">
                          Set as default delivery address
                        </label>
                      </div>
                    </div>

                    <div className="mt-8 flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setShowAddressModal(false)}
                        className="px-6 py-2.5 rounded-full border border-stone-200 text-sm font-bold text-stone-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={addressSaving}
                        className="px-6 py-2.5 rounded-full bg-stone-900 text-white text-sm font-bold flex items-center gap-2"
                      >
                        {addressSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                        {editingAddress ? 'Update Address' : 'Save Address'}
                      </button>
                    </div>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-8">
              <div className="mb-4">
                <h2 className="text-xl font-bold text-stone-900">Your Orders</h2>
                <p className="text-sm text-stone-500">Track, print receipts, and manage purchases.</p>
              </div>

              {orders.length === 0 ? (
                <div className="bg-white rounded-[40px] shadow-sm border border-stone-100 p-16 text-center">
                  <Package className="w-10 h-10 text-stone-200 mx-auto mb-4" />
                  <h3 className="text-lg font-bold text-stone-900 mb-2">No orders found</h3>
                  <Link
                    href="/shop"
                    className="px-8 py-3 bg-stone-900 text-white font-bold rounded-full inline-flex items-center gap-2 mt-4"
                  >
                    Start Shopping <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              ) : (
                <div className="space-y-6">
                  {orders.map((order) => (
                    <div
                      key={order.id}
                      className="bg-white rounded-[32px] shadow-sm border border-stone-100 overflow-hidden"
                    >
                      <div className="p-6 md:p-8 bg-stone-50/50 border-b border-stone-100">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-1">
                              Order Ref •{' '}
                              {new Date(order.createdAt).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                                timeZone: 'Asia/Kathmandu',
                              })}
                            </p>
                            <div className="flex items-center gap-3">
                              <p className="text-sm font-bold text-stone-900 font-mono">
                                #{order.id.slice(-8).toUpperCase()}
                              </p>
                              <Link
                                href={`/order-confirmation/${order.id}`}
                                className="text-xs font-semibold text-amber-800 hover:underline"
                              >
                                Details
                              </Link>
                            </div>
                          </div>

                          <div className="flex items-center gap-6">
                            <div className="text-right">
                              <span
                                className={`px-3 py-1 text-[10px] font-bold rounded-full border ${
                                  STATUS_COLORS[order.status] || 'bg-stone-100 text-stone-600'
                                }`}
                              >
                                {order.status}
                              </span>
                              <p className="font-bold text-stone-900 mt-1">
                                {formatPrice(order.total)}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="p-6 md:p-8 space-y-5">
                        {order.trackingNumber && (
                          <div className="flex flex-wrap items-center gap-3 p-4 bg-amber-50/40 rounded-2xl border border-amber-100/50 text-xs text-amber-800">
                            <span className="font-bold text-amber-900">TRACKING SHIPMENT:</span>
                            <span className="font-mono font-bold">{order.trackingNumber}</span>
                            {order.courierName && <span>• {order.courierName}</span>}
                          </div>
                        )}

                        <div className="divide-y divide-stone-50">
                          {order.items.map((item) => (
                            <div key={item.id} className="flex items-center gap-4 py-3">
                              <div className="w-14 h-14 rounded-xl bg-stone-50 overflow-hidden shrink-0 relative border border-stone-100">
                                {item.product.images?.[0] && (
                                  <Image
                                    src={optimizeImage(item.product.images[0])}
                                    alt={item.product.name}
                                    fill
                                    className="object-contain p-0.5"
                                    sizes="56px"
                                  />
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <Link
                                  href={`/products/${item.product.slug}`}
                                  className="text-sm font-bold text-stone-900 hover:text-amber-800 truncate block"
                                >
                                  {item.product.name}
                                  {item.variantLabel ? ` (${item.variantLabel})` : ''}
                                </Link>
                                <p className="text-xs text-stone-500">
                                  Qty: {item.quantity} • {formatPrice(item.price)} each
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap gap-3 pt-4 border-t border-stone-100">
                          <button
                            type="button"
                            onClick={() => handleBuyAgain(order)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 transition"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Buy Again
                          </button>
                          <button
                            type="button"
                            onClick={() => printCustomerReceipt(order)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50"
                          >
                            <Printer className="w-3.5 h-3.5" /> Print Receipt
                          </button>
                          {order.status === 'PENDING' && (
                            <button
                              type="button"
                              disabled={cancellingId === order.id}
                              onClick={() => handleCancelOrder(order.id)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-rose-200 bg-rose-50 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {cancellingId === order.id ? 'Cancelling...' : 'Cancel Order'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  {ordersTotalPages > 1 && (
                    <div className="flex items-center justify-center gap-3 pt-4">
                      {Array.from({ length: ordersTotalPages }, (_, i) => i + 1).map((p) => (
                        <button
                          key={p}
                          onClick={() => fetchOrders(p)}
                          className={`w-10 h-10 rounded-xl text-xs font-bold ${
                            p === ordersPage
                              ? 'bg-stone-900 text-white'
                              : 'bg-white border border-stone-200 text-stone-600'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#C68A3C]" />
        </div>
      }
    >
      <AccountPageContent />
    </Suspense>
  );
}
