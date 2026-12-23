'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { createProduct } from '../../actions';
import { useRouter } from 'next/navigation';
import { Loader2, X, ListPlus, HelpCircle, Image as ImageIcon, Layers } from 'lucide-react';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { VideoUpload } from '@/components/admin/VideoUpload';
import { ProductSearchPicker } from '@/components/admin/ProductSearchPicker';
import { toast } from 'sonner';
import { useConfig } from '@/components/Providers';

const RichTextEditor = dynamic(
  () => import('@/components/RichTextEditor').then((mod) => mod.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="h-40 rounded-lg border border-stone-200 bg-stone-50 animate-pulse" />
    ),
  }
);

interface Category {
  id: string;
  name: string;
}

interface VariantInput {
  name: string;
  priceInside: string;
  priceOutside: string;
}

export default function NewProduct() {
  const router = useRouter();
  const config = useConfig();
  const currencyLabel = config.currencyCode === 'USD' ? 'USD' : 'NPR';
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);

  // Media State
  const [images, setImages] = useState<string[]>([]);
  const [comparisonImages, setComparisonImages] = useState<string[]>([]);
  const [videoUrl, setVideoUrl] = useState('');
  const [bundleItemIds, setBundleItemIds] = useState<string[]>([]);

  // Dynamic Lists State
  const [features, setFeatures] = useState<string[]>(['']);
  const [benefits, setBenefits] = useState<string[]>(['']);
  const [faqs, setFaqs] = useState<{ q: string; a: string }[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [variants, setVariants] = useState<VariantInput[]>([]);

  const [form, setForm] = useState({
    name: '',
    description: '',
    priceInside: '',
    priceOutside: '',
    originalPrice: '',
    categoryId: '',
    stock: '0',
    sku: '',
    expiryDate: '',
    weight: '',
    dimensions: '',
    discountPercent: '0',
    discountFixed: '',
    discountStart: '',
    discountEnd: '',
    isFeatured: false,
    isNew: false,
    isBestSeller: false,
    isBundle: false,
    seoTitle: '',
    seoDescription: '',
    marketingDescription: '',
    ingredients: '',
    howToUse: '',
  });

  useEffect(() => {
    fetch('/api/categories')
      .then((res) => res.json())
      .then((catData) => {
        if (Array.isArray(catData)) {
          setCategories(catData);
          if (catData.length > 0) {
            setForm((current) =>
              current.categoryId ? current : { ...current, categoryId: catData[0].id }
            );
          }
        }
      })
      .catch(() => {});
  }, []);

  const set = (key: string, value: unknown) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (images.length === 0) {
      toast.error('At least one image is required');
      return;
    }
    setLoading(true);
    const cleanedVariants = variants
      .filter((v) => v.name.trim().length > 0)
      .map((v) => ({
        name: v.name.trim(),
        ...(v.priceInside ? { priceInside: Number.parseFloat(v.priceInside) } : {}),
        ...(v.priceOutside ? { priceOutside: Number.parseFloat(v.priceOutside) } : {}),
      }));

    const result = await createProduct({
      ...form,
      priceInside: Number.parseFloat(form.priceInside) || 0,
      priceOutside: Number.parseFloat(form.priceOutside) || 0,
      originalPrice: form.originalPrice ? Number.parseFloat(form.originalPrice) : null,
      stock: Number.parseInt(form.stock, 10) || 0,
      discountPercent: Number.parseInt(form.discountPercent, 10) || 0,
      discountFixed: form.discountFixed ? Number.parseInt(form.discountFixed, 10) : null,
      discountStart: form.discountStart || null,
      discountEnd: form.discountEnd || null,
      images,
      comparisonImages,
      videoUrl: videoUrl || null,
      features: features.filter(Boolean),
      benefits: benefits.filter(Boolean),
      faqs,
      tags,
      variants: cleanedVariants,
      bundleItemIds,
    });
    if (result.success) {
      toast.success('Product created!');
      router.push('/admin/products');
    } else {
      toast.error(result.error || 'Failed to create product');
      setLoading(false);
    }
  };

  const addItem = (setter: React.Dispatch<React.SetStateAction<string[]>>) =>
    setter((prev) => [...prev, '']);
  const updateItem = (
    i: number,
    val: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => setter((prev) => prev.map((item, idx) => (idx === i ? val : item)));
  const removeItem = (i: number, setter: React.Dispatch<React.SetStateAction<string[]>>) =>
    setter((prev) => prev.filter((_, idx) => idx !== i));

  const addFaq = () => setFaqs((prev) => [...prev, { q: '', a: '' }]);
  const updateFaq = (i: number, key: 'q' | 'a', val: string) =>
    setFaqs((prev) => prev.map((f, idx) => (idx === i ? { ...f, [key]: val } : f)));
  const removeFaq = (i: number) => setFaqs((prev) => prev.filter((_, idx) => idx !== i));

  const addTag = () => {
    const clean = tagInput.trim().toLowerCase();
    if (clean && !tags.includes(clean)) {
      setTags((prev) => [...prev, clean]);
      setTagInput('');
    }
  };

  return (
    <div className="max-w-5xl pb-20">
      <div className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-3xl font-serif font-bold text-stone-900">New Product</h1>
          <p className="text-stone-500">Create a premium product listing</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <Section title="Basic Information">
            <div className="space-y-4">
              <div>
                <Label>Product Name *</Label>
                <input
                  required
                  className="w-full p-2 border rounded-lg"
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label>Category *</Label>
                  <select
                    className="w-full p-2 border rounded-lg"
                    value={form.categoryId}
                    onChange={(e) => set('categoryId', e.target.value)}
                  >
                    <option value="">Select Category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>SKU</Label>
                  <input
                    className="w-full p-2 border rounded-lg"
                    value={form.sku}
                    onChange={(e) => set('sku', e.target.value)}
                    placeholder="e.g. LM-SH-001"
                  />
                </div>
                <div>
                  <Label>Batch Expiry Date (Optional)</Label>
                  <input
                    type="date"
                    className="w-full p-2 border rounded-lg"
                    value={form.expiryDate}
                    onChange={(e) => set('expiryDate', e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label>Short Description *</Label>
                <textarea
                  required
                  className="w-full p-2 border rounded-lg"
                  rows={3}
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
                />
              </div>
            </div>
          </Section>

          <Section title="Variants (Sizes / Packs)">
            <div className="space-y-3">
              {variants.map((v, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    className="col-span-5 p-2 border rounded-lg text-sm"
                    placeholder="Label (e.g. 250ml, Travel Pack)"
                    value={v.name}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                      )
                    }
                  />
                  <input
                    type="number"
                    step="0.01"
                    className="col-span-3 p-2 border rounded-lg text-sm"
                    placeholder={`Inside (${currencyLabel})`}
                    value={v.priceInside}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, priceInside: e.target.value } : item
                        )
                      )
                    }
                  />
                  <input
                    type="number"
                    step="0.01"
                    className="col-span-3 p-2 border rounded-lg text-sm"
                    placeholder={`Outside (${currencyLabel})`}
                    value={v.priceOutside}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, priceOutside: e.target.value } : item
                        )
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 p-2 text-stone-400 hover:text-red-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setVariants((prev) => [...prev, { name: '', priceInside: '', priceOutside: '' }])
                }
                className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900"
              >
                <Layers className="w-3.5 h-3.5" /> + Add Variant Option
              </button>
            </div>
          </Section>

          <Section title="Premium Marketing Content">
            <div className="space-y-4">
              <div>
                <Label>Long Marketing Description</Label>
                <RichTextEditor
                  content={form.marketingDescription}
                  onChange={(v) => set('marketingDescription', v)}
                  placeholder="Elaborate on the product's story, feel, and results."
                />
              </div>
              <div>
                <Label>Ingredients List</Label>
                <textarea
                  className="w-full p-2 border rounded-lg text-sm"
                  rows={3}
                  value={form.ingredients}
                  onChange={(e) => set('ingredients', e.target.value)}
                  placeholder="Full list of ingredients."
                />
              </div>
              <div>
                <Label>How to Use</Label>
                <textarea
                  className="w-full p-2 border rounded-lg"
                  rows={3}
                  value={form.howToUse}
                  onChange={(e) => set('howToUse', e.target.value)}
                  placeholder="Step by step application instructions."
                />
              </div>
            </div>
          </Section>

          <Section title="Marketing Assets & Highlights">
            <div className="space-y-6">
              <div>
                <Label icon={<ListPlus />}>Key Features</Label>
                <div className="space-y-2">
                  {features.map((f, i) => (
                    <div key={i} className="flex gap-2">
                      <input
                        className="flex-1 p-2 border rounded-lg text-sm"
                        placeholder={`Feature ${i + 1}`}
                        value={f}
                        onChange={(e) => updateItem(i, e.target.value, setFeatures)}
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(i, setFeatures)}
                        className="p-2 text-stone-400 hover:text-red-500"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => addItem(setFeatures)}
                    className="text-xs font-bold text-stone-500 hover:text-stone-900"
                  >
                    + Add Feature
                  </button>
                </div>
              </div>

              <div>
                <Label icon={<ListPlus />}>Brand Benefits</Label>
                <div className="space-y-2">
                  {benefits.map((b, i) => (
                    <div key={i} className="flex gap-2">
                      <input
                        className="flex-1 p-2 border rounded-lg text-sm"
                        placeholder="e.g. Intensive Repair"
                        value={b}
                        onChange={(e) => updateItem(i, e.target.value, setBenefits)}
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(i, setBenefits)}
                        className="p-2 text-stone-400 hover:text-red-500"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => addItem(setBenefits)}
                    className="text-xs font-bold text-stone-500 hover:text-stone-900"
                  >
                    + Add Benefit
                  </button>
                </div>
              </div>

              <div>
                <Label>Search Tags</Label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-stone-100 text-stone-700"
                    >
                      {t}
                      <button
                        type="button"
                        onClick={() => setTags((prev) => prev.filter((item) => item !== t))}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    className="flex-1 p-2 border rounded-lg text-sm"
                    placeholder="Add tag (e.g. keratin, sulfate-free)"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={addTag}
                    className="px-3 py-2 bg-stone-900 text-white text-xs font-bold rounded-lg"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div>
                <Label icon={<ImageIcon />}>Before/After Comparison Images</Label>
                <ImageUpload
                  images={comparisonImages}
                  onChange={setComparisonImages}
                  maxImages={4}
                />
              </div>

              <div>
                <Label icon={<HelpCircle />}>FAQs</Label>
                <div className="space-y-4">
                  {faqs.map((f, i) => (
                    <div key={i} className="p-4 bg-stone-50 rounded-lg space-y-2 relative">
                      <button
                        type="button"
                        onClick={() => removeFaq(i)}
                        className="absolute top-2 right-2 p-1 text-stone-400 hover:text-red-500"
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <input
                        className="w-full p-2 border rounded bg-white text-sm"
                        placeholder="Question"
                        value={f.q}
                        onChange={(e) => updateFaq(i, 'q', e.target.value)}
                      />
                      <textarea
                        className="w-full p-2 border rounded bg-white text-sm"
                        placeholder="Answer"
                        rows={2}
                        value={f.a}
                        onChange={(e) => updateFaq(i, 'a', e.target.value)}
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={addFaq}
                    className="text-xs font-bold text-stone-500 hover:text-stone-900"
                  >
                    + Add FAQ
                  </button>
                </div>
              </div>
            </div>
          </Section>

          <Section title="Media">
            <div className="space-y-6">
              <div>
                <Label>Primary Images *</Label>
                <ImageUpload images={images} onChange={setImages} maxImages={8} />
              </div>
              <div>
                <Label>Video URL</Label>
                <VideoUpload videoUrl={videoUrl} onChange={setVideoUrl} />
              </div>
            </div>
          </Section>
        </div>

        <div className="space-y-8">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-stone-200 sticky top-8">
            <button
              disabled={loading}
              className="w-full py-4 bg-stone-900 text-white rounded-xl font-bold flex justify-center items-center gap-2 hover:bg-stone-800 disabled:opacity-50 mb-4 transition-all active:scale-[0.98]"
            >
              {loading ? <Loader2 className="animate-spin w-5 h-5" /> : 'Publish Product'}
            </button>
            <div className="space-y-4 pt-4 border-t border-stone-100">
              <Toggle
                label="Featured Product"
                checked={form.isFeatured}
                onChange={(v) => set('isFeatured', v)}
              />
              <Toggle
                label="Best Seller"
                checked={form.isBestSeller}
                onChange={(v) => set('isBestSeller', v)}
              />
              <Toggle label="Mark as New" checked={form.isNew} onChange={(v) => set('isNew', v)} />
              <Toggle
                label="Is Product Bundle"
                checked={form.isBundle}
                onChange={(v) => set('isBundle', v)}
              />
            </div>
          </div>

          <Section title="Pricing & Stock">
            <div className="space-y-4">
              <div>
                <Label>{`Price (Inside) - ${currencyLabel}`}</Label>
                <input
                  type="number"
                  step="0.01"
                  required
                  className="w-full p-2 border rounded-lg text-lg font-bold"
                  value={form.priceInside}
                  onChange={(e) => set('priceInside', e.target.value)}
                />
              </div>
              <div>
                <Label>{`Price (Outside) - ${currencyLabel}`}</Label>
                <input
                  type="number"
                  step="0.01"
                  required
                  className="w-full p-2 border rounded-lg"
                  value={form.priceOutside}
                  onChange={(e) => set('priceOutside', e.target.value)}
                />
              </div>
              <div>
                <Label>{`Original Price (MSRP) - ${currencyLabel}`}</Label>
                <input
                  type="number"
                  step="0.01"
                  className="w-full p-2 border rounded-lg text-stone-500"
                  value={form.originalPrice}
                  onChange={(e) => set('originalPrice', e.target.value)}
                />
              </div>
              <div>
                <Label>Discount Percentage (%)</Label>
                <input
                  type="number"
                  className="w-full p-2 border rounded-lg text-amber-700 font-bold"
                  value={form.discountPercent}
                  onChange={(e) => set('discountPercent', e.target.value)}
                />
              </div>
              <div>
                <Label>Current Stock</Label>
                <input
                  type="number"
                  required
                  className="w-full p-2 border rounded-lg"
                  value={form.stock}
                  onChange={(e) => set('stock', e.target.value)}
                />
              </div>
            </div>
          </Section>

          <Section title="Logistics & Configurations">
            <div className="space-y-4">
              <div>
                <Label>Weight</Label>
                <input
                  className="w-full p-2 border rounded-lg"
                  value={form.weight}
                  onChange={(e) => set('weight', e.target.value)}
                  placeholder="e.g. 500ml / 250g"
                />
              </div>
              <div>
                <Label>Dimensions</Label>
                <input
                  className="w-full p-2 border rounded-lg"
                  value={form.dimensions}
                  onChange={(e) => set('dimensions', e.target.value)}
                  placeholder="L x W x H"
                />
              </div>
              {form.isBundle && (
                <div className="pt-4 border-t border-stone-100">
                  <Label>Products Included in Bundle</Label>
                  <p className="text-xs text-stone-500 mb-2">
                    When this bundle is sold, stock is deducted from these items.
                  </p>
                  <ProductSearchPicker
                    mode="multi"
                    values={bundleItemIds}
                    onChange={setBundleItemIds}
                  />
                </div>
              )}
            </div>
          </Section>

          <Section title="Search Appearance">
            <div className="space-y-4">
              <div>
                <Label>Meta Title</Label>
                <input
                  className="w-full p-2 border rounded-lg text-sm"
                  value={form.seoTitle}
                  onChange={(e) => set('seoTitle', e.target.value)}
                />
              </div>
              <div>
                <Label>Meta Description</Label>
                <textarea
                  className="w-full p-2 border rounded-lg text-sm"
                  rows={2}
                  value={form.seoDescription}
                  onChange={(e) => set('seoDescription', e.target.value)}
                />
              </div>
            </div>
          </Section>
        </div>
      </form>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-stone-200 overflow-hidden">
      <h2 className="text-sm font-bold text-stone-400 uppercase tracking-widest mb-6 pb-2 border-b border-stone-50">
        {title}
      </h2>
      {children}
    </div>
  );
}

function Label({ children, icon }: { children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm font-bold text-stone-600 mb-1.5">
      {icon && <span className="text-stone-400 w-4 h-4">{icon}</span>}
      {children}
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between cursor-pointer group">
      <span className="text-sm font-bold text-stone-600 group-hover:text-stone-900 transition-colors">
        {label}
      </span>
      <div
        className={`w-10 h-5 rounded-full relative transition-colors ${checked ? 'bg-amber-600' : 'bg-stone-200'}`}
      >
        <input
          type="checkbox"
          className="sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <div
          className={`absolute top-1 left-1 w-3 h-3 bg-white rounded-full transition-transform ${checked ? 'translate-x-5' : ''}`}
        />
      </div>
    </label>
  );
}
