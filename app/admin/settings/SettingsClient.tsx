'use client';

import React, { useState, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { updateSiteConfig } from '../actions';
import { Loader2, Save, MessageCircle, RotateCcw, Sparkles } from 'lucide-react';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { toast } from 'sonner';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  WHATSAPP_TEMPLATE_META,
  renderWhatsAppTemplate,
  resolveWhatsAppTemplates,
  type WhatsAppTemplateKey,
  type WhatsAppTemplatesConfig,
} from '@/lib/whatsapp';

const RichTextEditor = dynamic(
  () => import('@/components/RichTextEditor').then((mod) => mod.RichTextEditor),
  {
    ssr: false,
    loading: () => <div className="h-40 rounded-lg border border-stone-200 bg-stone-50 animate-pulse" />,
  }
);

const TABS = [
  { id: 'brand', label: 'Brand' },
  { id: 'seo', label: 'SEO' },
  { id: 'contact', label: 'Contact & Social' },
  { id: 'whatsapp', label: 'WhatsApp Formats' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'content', label: 'Content Pages' },
  { id: 'notifications', label: 'Notifications' },
];

const toDateTimeLocal = (value: unknown): string => {
  if (!value) return '';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function SettingsClient({ initialData }: { initialData: Record<string, unknown> }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('brand');
  const [formData, setFormData] = useState<Record<string, unknown>>(() => ({
    ...initialData,
    whatsappTemplates: resolveWhatsAppTemplates(initialData.whatsappTemplates),
  }));
  const [waGroupFilter, setWaGroupFilter] = useState<'all' | 'storefront' | 'admin'>('all');
  // Track which tabs have been visited so their content stays mounted (avoids RichTextEditor re-init)
  const visitedTabs = useRef<Set<string>>(new Set(['brand']));

  useEffect(() => {
    setFormData({
      ...initialData,
      whatsappTemplates: resolveWhatsAppTemplates(initialData.whatsappTemplates),
    });
  }, [initialData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const result = await updateSiteConfig(formData);
      if (result.success) {
        toast.success('Settings saved successfully');
        router.refresh();
      } else {
        toast.error('error' in result && result.error ? String(result.error) : 'Failed to save settings');
      }
    } catch {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const set = (key: string, value: unknown) => setFormData(prev => ({ ...prev, [key]: value }));

  const whatsappTemplates = resolveWhatsAppTemplates(formData.whatsappTemplates);

  const setWaTemplate = (key: WhatsAppTemplateKey, value: string) => {
    setFormData(prev => ({
      ...prev,
      whatsappTemplates: {
        ...resolveWhatsAppTemplates(prev.whatsappTemplates),
        [key]: value,
      },
    }));
  };

  const resetWaTemplate = (key: WhatsAppTemplateKey) => {
    setFormData(prev => ({
      ...prev,
      whatsappTemplates: {
        ...resolveWhatsAppTemplates(prev.whatsappTemplates),
        [key]: DEFAULT_WHATSAPP_TEMPLATES[key],
      },
    }));
    toast.success('Template restored to default (remember to Save Changes)');
  };

  const resetAllWaTemplates = () => {
    set('whatsappTemplates', { ...DEFAULT_WHATSAPP_TEMPLATES });
    toast.success('All WhatsApp templates reset to defaults (click Save Changes to apply)');
  };

  const appendWaToken = (key: WhatsAppTemplateKey, token: string) => {
    const current = whatsappTemplates[key] || '';
    const separator = current.endsWith('\n') || current.endsWith(' ') || current.length === 0 ? '' : ' ';
    setWaTemplate(key, `${current}${separator}${token}`);
  };

  return (
    <div className="max-w-5xl">
      <h1 className="text-3xl font-serif font-bold text-stone-900 mb-8">Store Settings</h1>

      <div className="flex gap-1 bg-stone-100 p-1 rounded-xl mb-6 overflow-x-auto">
        {TABS.map(t => (
          <button key={t.id} onClick={() => { visitedTabs.current.add(t.id); setTab(t.id); }} className={`px-4 py-2 text-sm font-bold rounded-lg whitespace-nowrap transition-colors ${tab === t.id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="bg-white p-8 rounded-xl shadow-sm border border-stone-200 space-y-6">
        {visitedTabs.current.has('brand') && <div className={tab === 'brand' ? 'block' : 'hidden'}>
          <div className="space-y-6">
            <Field label="Store Name" value={String(formData.storeName || '')} onChange={v => set('storeName', v)} />
            <Field label="Banner Text" value={String(formData.bannerText || '')} onChange={v => set('bannerText', v)} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-bold text-stone-600 mb-2">Site Logo</label>
                <ImageUpload images={formData.logoUrl ? [String(formData.logoUrl)] : []} onChange={urls => set('logoUrl', urls[0] || null)} maxImages={1} folder="luxemoon/brand" />
              </div>
              <div>
                <label className="block text-sm font-bold text-stone-600 mb-2">Browser Tab Logo</label>
                <ImageUpload images={formData.faviconUrl ? [String(formData.faviconUrl)] : []} onChange={urls => set('faviconUrl', urls[0] || null)} maxImages={1} folder="luxemoon/brand" />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <ToggleField label="Show Language Toggle" checked={Boolean(formData.languageToggleEnabled)} onChange={v => set('languageToggleEnabled', v)} description="Only show the multi-language switcher on the storefront when enabled." />
              <ToggleField label="Show Stock On Product Page" checked={Boolean(formData.showStockOnProduct)} onChange={v => set('showStockOnProduct', v)} description="Display the stock badge on product detail pages only when enabled." />
            </div>
            <div className="border-t border-stone-200 pt-5 space-y-4">
              <h3 className="text-sm font-bold text-stone-700">Currency Settings</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SelectField
                  label="Store Currency"
                  value={String(formData.currencyCode || 'USD')}
                  onChange={v => set('currencyCode', v)}
                  options={[
                    { label: 'USD ($)', value: 'USD' },
                    { label: 'NPR', value: 'NPR' },
                  ]}
                />
                <DecimalField
                  label="NPR per 1 USD"
                  value={Number(formData.nprConversionRate ?? 133.5)}
                  onChange={v => set('nprConversionRate', v)}
                />
              </div>
              <p className="text-xs text-stone-500">
                Changing the store currency will convert existing product and delivery pricing automatically using this rate.
              </p>
            </div>
          </div>
        </div>}

        {visitedTabs.current.has('seo') && <div className={tab === 'seo' ? 'block' : 'hidden'}>
          <div className="space-y-4">
            <Field label="Meta Title" value={String(formData.metaTitle || '')} onChange={v => set('metaTitle', v)} placeholder="e.g. Luxe Moon | Premium Korean Cosmetics" />
            <div>
              <label className="block text-sm font-bold text-stone-600 mb-1">Meta Description</label>
              <textarea className="w-full p-2 border rounded-lg" rows={3} value={String(formData.metaDescription || '')} onChange={e => set('metaDescription', e.target.value)} placeholder="Brief description for search engines..." />
            </div>
          </div>
        </div>}

        {visitedTabs.current.has('contact') && <div className={tab === 'contact' ? 'block' : 'hidden'}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Phone" value={String(formData.contactPhone || '')} onChange={v => set('contactPhone', v)} />
              <Field label="Email" value={String(formData.contactEmail || '')} onChange={v => set('contactEmail', v)} />
              <Field label="WhatsApp Business Number" value={String(formData.whatsappNumber || '')} onChange={v => set('whatsappNumber', v)} placeholder="+977 98XXXXXXXX" />
              <Field label="Address" value={String(formData.contactAddress || '')} onChange={v => set('contactAddress', v)} />
              <Field label="Facebook URL" value={String(formData.facebookUrl || '')} onChange={v => set('facebookUrl', v)} placeholder="https://facebook.com/..." />
              <Field label="Instagram URL" value={String(formData.instagramUrl || '')} onChange={v => set('instagramUrl', v)} placeholder="https://instagram.com/..." />
              <Field label="TikTok URL" value={String(formData.tiktokUrl || '')} onChange={v => set('tiktokUrl', v)} placeholder="https://tiktok.com/@..." />
            </div>
            <div className="border-t border-stone-200 pt-5 space-y-4">
              <h3 className="text-sm font-bold text-stone-700">WhatsApp Orders &amp; Nepal QR Payments</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ToggleField
                  label="Enable Instant WhatsApp Ordering"
                  checked={formData.whatsappOrderEnabled !== false}
                  onChange={v => set('whatsappOrderEnabled', v)}
                  description="Shows 'Order Instantly on WhatsApp' on product pages and cart drawer."
                />
                <ToggleField
                  label="Enable Fonepay / eSewa QR at Checkout"
                  checked={formData.qrPaymentEnabled !== false}
                  onChange={v => set('qrPaymentEnabled', v)}
                  description="Lets customers pay via zero-fee Fonepay/eSewa/Khalti QR alongside Cash on Delivery."
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-2">Merchant Payment QR Image (Fonepay / eSewa)</label>
                  <ImageUpload
                    images={formData.qrPaymentImageUrl ? [String(formData.qrPaymentImageUrl)] : []}
                    onChange={urls => set('qrPaymentImageUrl', urls[0] || null)}
                    maxImages={1}
                    folder="luxemoon/brand"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">QR Payment Instructions</label>
                  <textarea
                    className="w-full p-2.5 border rounded-lg text-sm"
                    rows={4}
                    value={String(formData.qrPaymentInstructions || '')}
                    onChange={e => set('qrPaymentInstructions', e.target.value)}
                    placeholder="Scan with Fonepay, eSewa, or Khalti and enter your transaction reference..."
                  />
                </div>
              </div>
            </div>
          </div>
        </div>}

        {visitedTabs.current.has('whatsapp') && <div className={tab === 'whatsapp' ? 'block' : 'hidden'}>
          <div className="space-y-6">
            <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-[#ECFDF5] via-white to-[#FAF7F2] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#25D366] text-white shadow-sm">
                    <MessageCircle className="w-4 h-4" />
                  </span>
                  <h2 className="font-serif text-xl font-bold text-stone-900">
                    WhatsApp Order &amp; Outreach Message Formats
                  </h2>
                </div>
                <p className="text-xs text-stone-600 max-w-2xl leading-relaxed">
                  Customize every WhatsApp slip sent from Storefront Quick Order, Order Confirmation, Product Inquiries, Concierge Chat, and Admin 1-Click Customer Outreach. Click any <code className="px-1.5 py-0.5 rounded bg-white border border-stone-200 text-amber-800">{`{{token}}`}</code> badge to insert live order details, and preview updates in real time.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex rounded-xl bg-white border border-stone-200 p-1 text-xs font-bold">
                  {([
                    ['all', 'All (12)'],
                    ['storefront', 'Storefront (6)'],
                    ['admin', 'Admin Outreach (6)'],
                  ] as const).map(([grp, label]) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setWaGroupFilter(grp)}
                      className={`px-3 py-1.5 rounded-lg transition-colors ${
                        waGroupFilter === grp
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={resetAllWaTemplates}
                  className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:border-stone-900 text-xs font-bold text-stone-700 inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset All Defaults
                </button>
              </div>
            </div>

            <div className="space-y-5">
              {WHATSAPP_TEMPLATE_META.filter(
                (meta) => waGroupFilter === 'all' || meta.group === waGroupFilter
              ).map((meta) => {
                const rawTemplates = (formData.whatsappTemplates || {}) as Partial<WhatsAppTemplatesConfig>;
                const currentText = rawTemplates[meta.key] ?? DEFAULT_WHATSAPP_TEMPLATES[meta.key];
                const isCustomized = currentText.trim() !== DEFAULT_WHATSAPP_TEMPLATES[meta.key].trim();
                const previewText = renderWhatsAppTemplate(currentText, {
                  ...meta.sampleVars,
                  storeName: String(formData.storeName || meta.sampleVars.storeName || 'Luxe Moon Nepal'),
                });

                return (
                  <div
                    key={meta.key}
                    className="rounded-2xl border border-stone-200 bg-stone-50/50 p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-200/80">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              meta.group === 'storefront'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-stone-800 text-white'
                            }`}
                          >
                            {meta.group === 'storefront' ? 'Storefront' : 'Admin Console'}
                          </span>
                          <h3 className="font-serif text-lg font-bold text-stone-900">{meta.label}</h3>
                          {isCustomized && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              <Sparkles className="w-2.5 h-2.5" /> Customized
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-500 mt-1">{meta.description}</p>
                      </div>
                      {isCustomized && (
                        <button
                          type="button"
                          onClick={() => resetWaTemplate(meta.key)}
                          className="self-start sm:self-center px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:border-stone-900 text-xs font-semibold text-stone-700 inline-flex items-center gap-1 shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" /> Reset
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                      <div className="lg:col-span-7 space-y-2.5">
                        <textarea
                          rows={meta.rows}
                          value={currentText}
                          onChange={(e) => setWaTemplate(meta.key, e.target.value)}
                          aria-label={meta.label}
                          className="w-full p-3.5 bg-white border border-stone-200 rounded-xl text-xs font-mono leading-relaxed text-stone-800 focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold text-stone-500 mr-1">Insert variable:</span>
                          {meta.tokens.map((token) => (
                            <button
                              key={token}
                              type="button"
                              onClick={() => appendWaToken(meta.key, token)}
                              className="px-2 py-0.5 rounded-md bg-white border border-stone-200 hover:border-amber-500 hover:bg-amber-50 text-[11px] font-mono text-stone-700 transition-colors"
                            >
                              {token}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="lg:col-span-5">
                        <div className="rounded-xl border border-stone-200 overflow-hidden bg-[#EFEAE2] shadow-inner">
                          <div className="bg-[#075E54] text-white px-3.5 py-2 flex items-center justify-between text-[11px]">
                            <span className="font-semibold flex items-center gap-1.5">
                              <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
                              Live WhatsApp Preview
                            </span>
                            <span className="text-emerald-200/90 text-[10px]">
                              {String(formData.whatsappNumber || '+977 9800000000')}
                            </span>
                          </div>
                          <div className="p-3.5">
                            <div className="bg-[#D9FDD3] text-[#111B21] rounded-xl rounded-tr-none p-3 shadow-sm text-[12px] leading-relaxed whitespace-pre-wrap break-words">
                              <WhatsAppFormattedPreview text={previewText || '(Empty preview — falls back to default)'} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>}

        {visitedTabs.current.has('delivery') && <div className={tab === 'delivery' ? 'block' : 'hidden'}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <NumberField label="Charge (Inside Valley)" value={Number(formData.deliveryChargeInside ?? 0)} onChange={v => set('deliveryChargeInside', v)} />
              <NumberField label="Charge (Outside Valley)" value={Number(formData.deliveryChargeOutside ?? 0)} onChange={v => set('deliveryChargeOutside', v)} />
              <NumberField label="Free Delivery Threshold" value={Number(formData.freeDeliveryThreshold ?? 0)} onChange={v => set('freeDeliveryThreshold', v)} />
              <NumberField label="COD Fee" value={Number(formData.codFee ?? 0)} onChange={v => set('codFee', v)} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Est. Delivery (Inside Valley)" value={String(formData.estimatedDeliveryInside || '')} onChange={v => set('estimatedDeliveryInside', v)} />
              <Field label="Est. Delivery (Outside Valley)" value={String(formData.estimatedDeliveryOutside || '')} onChange={v => set('estimatedDeliveryOutside', v)} />
            </div>
            <ToggleField label="Express Delivery" checked={Boolean(formData.expressDeliveryEnabled)} onChange={v => set('expressDeliveryEnabled', v)} description="Allow customers to choose express delivery at checkout" />

            <div className="border-t border-stone-200 pt-4 mt-4">
              <h3 className="text-sm font-bold text-stone-700 mb-3">Global Discount</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <NumberField label="Discount (%)" value={Number(formData.globalDiscountPercent ?? 0)} onChange={v => set('globalDiscountPercent', v)} />
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">Start Date</label>
                  <input
                    type="datetime-local"
                    className="w-full p-2 border rounded-lg"
                    value={toDateTimeLocal(formData.globalDiscountStart)}
                    onChange={(e) =>
                      set('globalDiscountStart', e.target.value ? new Date(e.target.value).toISOString() : null)
                    }
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-stone-600 mb-1">End Date</label>
                  <input
                    type="datetime-local"
                    className="w-full p-2 border rounded-lg"
                    value={toDateTimeLocal(formData.globalDiscountEnd)}
                    onChange={(e) =>
                      set('globalDiscountEnd', e.target.value ? new Date(e.target.value).toISOString() : null)
                    }
                  />
                </div>
              </div>
              <p className="text-xs text-stone-400 mt-1">Applied on top of product-level discounts. Leave dates empty for always-active.</p>
            </div>

            <ToggleField label="Allow Discount Stacking" checked={Boolean(formData.allowStacking)} onChange={v => set('allowStacking', v)} description="If enabled, global discount can stack on product-level discount." />

            <div className="border-t border-stone-200 pt-4 mt-4 space-y-4">
              <h3 className="text-sm font-bold text-stone-700">Tax &amp; VAT Configuration</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <DecimalField
                  label="Tax / VAT Rate (%)"
                  value={Number(formData.taxRatePercent ?? 0)}
                  onChange={v => set('taxRatePercent', v)}
                />
                <ToggleField
                  label="Prices Already Include Tax"
                  checked={formData.taxIncludedInPrice !== false}
                  onChange={v => set('taxIncludedInPrice', v)}
                  description="When enabled, tax is extracted informatively; when disabled, tax is added at checkout."
                />
              </div>
            </div>
          </div>
        </div>}

        {visitedTabs.current.has('content') && <div className={tab === 'content' ? 'block' : 'hidden'}>
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-bold text-stone-600 mb-1">Footer Content</label>
              <RichTextEditor content={String(formData.footerContent || '')} onChange={v => set('footerContent', v)} placeholder="Short description shown in footer..." />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-600 mb-1">About Page Content</label>
              <RichTextEditor content={String(formData.aboutContent || '')} onChange={v => set('aboutContent', v)} placeholder="Your brand story..." />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-600 mb-1">Privacy Policy</label>
              <RichTextEditor content={String(formData.privacyPolicy || '')} onChange={v => set('privacyPolicy', v)} placeholder="Your privacy policy text..." />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-600 mb-1">Terms &amp; Conditions</label>
              <RichTextEditor content={String(formData.termsConditions || '')} onChange={v => set('termsConditions', v)} placeholder="Your terms and conditions..." />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-600 mb-1">Delivery Policy</label>
              <RichTextEditor content={String(formData.deliveryPolicy || '')} onChange={v => set('deliveryPolicy', v)} placeholder="Your delivery policy..." />
            </div>
            <div>
              <label className="block text-sm font-bold text-stone-600 mb-1">Refund Policy</label>
              <RichTextEditor content={String(formData.refundPolicy || '')} onChange={v => set('refundPolicy', v)} placeholder="Your refund policy..." />
            </div>
          </div>
        </div>}

        {visitedTabs.current.has('notifications') && <div className={tab === 'notifications' ? 'block' : 'hidden'}>
          <div className="space-y-4">
            <ToggleField label="Email Notifications" checked={Boolean(formData.emailNotificationsEnabled)} onChange={v => set('emailNotificationsEnabled', v)} description="Send email notifications for order status changes (requires RESEND_API_KEY)" />
            <ToggleField label="SMS Notifications" checked={Boolean(formData.smsNotificationsEnabled)} onChange={v => set('smsNotificationsEnabled', v)} description="Send SMS notifications via Sparrow SMS (requires SPARROW_SMS_TOKEN)" />
          </div>
        </div>}

        <button disabled={saving} className="px-6 py-3 bg-stone-900 text-white font-bold rounded-xl flex items-center gap-2 hover:bg-stone-800 disabled:opacity-50">
          {saving ? <Loader2 className="animate-spin w-4 h-4" /> : <Save className="w-4 h-4" />}
          Save Changes
        </button>
      </form>
    </div>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className="block text-sm font-bold text-stone-600 mb-1">{label}</label>
      <input className="w-full p-2 border rounded-lg" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label className="block text-sm font-bold text-stone-600 mb-1">{label}</label>
      <input type="number" className="w-full p-2 border rounded-lg" value={value} onChange={e => onChange(parseInt(e.target.value, 10) || 0)} />
    </div>
  );
}

function DecimalField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label className="block text-sm font-bold text-stone-600 mb-1">{label}</label>
      <input type="number" step="0.01" className="w-full p-2 border rounded-lg" value={value} onChange={e => onChange(parseFloat(e.target.value) || 0)} />
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { label: string; value: string }[];
}) {
  return (
    <div>
      <label className="block text-sm font-bold text-stone-600 mb-1">{label}</label>
      <select className="w-full p-2 border rounded-lg bg-white" value={value} onChange={e => onChange(e.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function WhatsAppFormattedPreview({ text }: { text: string }) {
  // Render WhatsApp *bold* markers cleanly without innerHTML
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, lineIdx) => {
        const parts = line.split(/(\*[^*]+\*)/g);
        return (
          <React.Fragment key={lineIdx}>
            {parts.map((part, idx) =>
              part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
                <strong key={idx} className="font-bold text-[#0b141a]">
                  {part.slice(1, -1)}
                </strong>
              ) : (
                <React.Fragment key={idx}>{part}</React.Fragment>
              )
            )}
            {lineIdx < lines.length - 1 ? '\n' : null}
          </React.Fragment>
        );
      })}
    </>
  );
}

function ToggleField({ label, checked, onChange, description }: { label: string; checked: boolean; onChange: (v: boolean) => void; description?: string }) {
  return (
    <div className="flex items-start gap-3 p-3 bg-stone-50 rounded-lg">
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`mt-0.5 w-10 h-5 rounded-full p-0.5 transition-colors flex-shrink-0 ${checked ? 'bg-amber-500' : 'bg-stone-300'}`}>
        <div className={`w-4 h-4 bg-white rounded-full shadow transform transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
      </button>
      <div>
        <div className="text-sm font-bold text-stone-700">{label}</div>
        {description && <div className="text-xs text-stone-500 mt-0.5">{description}</div>}
      </div>
    </div>
  );
}
