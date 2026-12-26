'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  Video,
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  Star,
  ArrowUp,
  ArrowDown,
  Save,
  Loader2,
  X,
  AlertTriangle,
  CheckCircle2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createShoppableVideo,
  updateShoppableVideo,
  toggleShoppableVideoStatus,
  reorderShoppableVideo,
  deleteShoppableVideo,
  updateCommunityShowcaseHeading,
} from '../actions';
import { VideoUpload, type UploadedVideoItem } from '@/components/admin/VideoUpload';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { ProductSearchPicker, type PickerProductOption } from '@/components/admin/ProductSearchPicker';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { CommunityShowcaseCard } from '@/components/CommunitySlider';
import { formatCurrency } from '@/lib/currency';
import { optimizeImage } from '@/lib/image';
import { deriveCloudinaryVideoPoster } from '@/lib/upload-config';
import { formatNepalDateTime } from '@/lib/nepal-time';

export interface AdminVideoRow {
  id: string;
  title: string;
  description: string | null;
  videoUrl: string;
  videoPublicId: string | null;
  posterUrl: string | null;
  posterPublicId: string | null;
  creatorName: string | null;
  caption: string | null;
  productId: string;
  sortOrder: number;
  isPublished: boolean;
  isFeatured: boolean;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  createdAt: string;
  updatedAt: string;
  product: {
    id: string;
    name: string;
    slug: string;
    images: string[];
    priceInside: number;
    priceOutside: number;
    stock: number;
    isActive: boolean;
    isArchived: boolean;
    isDraft: boolean;
    isDeleted: boolean;
    variants: unknown;
  };
}

interface EditorFormState {
  id?: string;
  title: string;
  description: string;
  videoUrl: string;
  posterUrl: string;
  creatorName: string;
  caption: string;
  productId: string;
  productOption: PickerProductOption | null;
  sortOrder: number;
  isPublished: boolean;
  isFeatured: boolean;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

const EMPTY_FORM: EditorFormState = {
  title: '',
  description: '',
  videoUrl: '',
  posterUrl: '',
  creatorName: '',
  caption: '',
  productId: '',
  productOption: null,
  sortOrder: 0,
  isPublished: false,
  isFeatured: false,
  durationSeconds: null,
  width: null,
  height: null,
};

export function AdminVideosClient({
  initialVideos,
  initialTotalCount,
  initialPage,
  initialTotalPages,
  initialStats,
  initialSearch,
  initialStatus,
  currencyCode,
  initialSectionTitle,
  initialSectionSubtitle,
}: {
  initialVideos: AdminVideoRow[];
  initialTotalCount: number;
  initialPage: number;
  initialTotalPages: number;
  initialStats: { total: number; published: number; drafts: number; featured: number };
  initialSearch: string;
  initialStatus: 'ALL' | 'PUBLISHED' | 'DRAFT' | 'FEATURED';
  currencyCode: 'USD' | 'NPR';
  initialSectionTitle: string;
  initialSectionSubtitle: string;
}) {
  const router = useRouter();

  const [videos, setVideos] = useState<AdminVideoRow[]>(initialVideos);
  const [stats, setStats] = useState(initialStats);
  const [searchInput, setSearchInput] = useState(initialSearch);

  useEffect(() => {
    setVideos(initialVideos);
    setStats(initialStats);
  }, [initialVideos, initialStats]);

  // Section heading editor
  const [sectionTitle, setSectionTitle] = useState(initialSectionTitle);
  const [sectionSubtitle, setSectionSubtitle] = useState(initialSectionSubtitle);
  const [savingHeading, setSavingHeading] = useState(false);

  // Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<EditorFormState>(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);

  // Quick bulk draft uploader
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkProduct, setBulkProduct] = useState<PickerProductOption | null>(null);
  const [savingBulk, setSavingBulk] = useState(false);

  // Preview & Delete confirmation
  const [previewVideo, setPreviewVideo] = useState<AdminVideoRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminVideoRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!editorOpen && !previewVideo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditorOpen(false);
        setPreviewVideo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorOpen, previewVideo]);

  const navigateFilters = (overrides: { page?: number; q?: string; status?: string }) => {
    const params = new URLSearchParams();
    const nextPage = overrides.page ?? 1;
    const nextQ = overrides.q !== undefined ? overrides.q : searchInput.trim();
    const nextStatus = overrides.status !== undefined ? overrides.status : initialStatus;
    if (nextPage > 1) params.set('page', String(nextPage));
    if (nextQ) params.set('q', nextQ);
    if (nextStatus && nextStatus !== 'ALL') params.set('status', nextStatus);
    const qs = params.toString();
    router.push(qs ? `/admin/videos?${qs}` : '/admin/videos');
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() !== initialSearch) {
        navigateFilters({ q: searchInput.trim(), page: 1 });
      }
    }, 320);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const openCreateModal = () => {
    setForm({
      ...EMPTY_FORM,
      sortOrder: stats.total,
    });
    setEditorOpen(true);
  };

  const openEditModal = (row: AdminVideoRow) => {
    setForm({
      id: row.id,
      title: row.title,
      description: row.description || '',
      videoUrl: row.videoUrl,
      posterUrl: row.posterUrl || '',
      creatorName: row.creatorName || '',
      caption: row.caption || '',
      productId: row.productId,
      productOption: {
        id: row.product.id,
        name: row.product.name,
        slug: row.product.slug,
        priceInside: row.product.priceInside,
        priceOutside: row.product.priceOutside,
        stock: row.product.stock,
        images: row.product.images,
      },
      sortOrder: row.sortOrder,
      isPublished: row.isPublished,
      isFeatured: row.isFeatured,
      durationSeconds: row.durationSeconds,
      width: row.width,
      height: row.height,
    });
    setEditorOpen(true);
  };

  const handleSaveHeading = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHeading(true);
    const res = await updateCommunityShowcaseHeading({
      communityTitle: sectionTitle,
      communitySubtitle: sectionSubtitle,
    });
    setSavingHeading(false);
    if (res.success) {
      toast.success('Homepage video section heading updated!');
    } else {
      toast.error(res.error || 'Failed to update heading');
    }
  };

  const handleSaveForm = async (publishOverride?: boolean) => {
    if (!form.title.trim()) {
      toast.error('Please enter a video title.');
      return;
    }
    if (!form.videoUrl.trim()) {
      toast.error('Please upload a video or provide a valid video URL.');
      return;
    }
    if (!form.productId) {
      toast.error('Please select the Luxe Moon product featured in this video.');
      return;
    }

    setSavingForm(true);
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      videoUrl: form.videoUrl.trim(),
      posterUrl: form.posterUrl.trim() || null,
      creatorName: form.creatorName.trim() || null,
      caption: form.caption.trim() || null,
      productId: form.productId,
      sortOrder: Number(form.sortOrder) || 0,
      isPublished: publishOverride !== undefined ? publishOverride : form.isPublished,
      isFeatured: form.isFeatured,
      durationSeconds: form.durationSeconds,
      width: form.width,
      height: form.height,
    };

    const res = form.id
      ? await updateShoppableVideo(form.id, payload)
      : await createShoppableVideo(payload);

    setSavingForm(false);
    if (res.success) {
      toast.success(
        form.id
          ? 'Shoppable video updated!'
          : payload.isPublished
            ? 'Shoppable video published to homepage!'
            : 'Saved as draft!'
      );
      setEditorOpen(false);
      router.refresh();
    } else {
      toast.error(res.error || 'Failed to save video');
    }
  };

  const handleBulkUploads = async (items: UploadedVideoItem[]) => {
    if (!bulkProduct) {
      toast.error('Please select a Luxe Moon product before bulk uploading.');
      return;
    }
    setSavingBulk(true);
    let created = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const res = await createShoppableVideo({
        title: item.titleSuggested || `Routine Video ${stats.total + i + 1}`,
        videoUrl: item.url,
        posterUrl: deriveCloudinaryVideoPoster(item.url),
        productId: bulkProduct.id,
        sortOrder: stats.total + i,
        isPublished: false,
        isFeatured: false,
        durationSeconds: item.metadata?.durationSeconds ?? null,
        width: item.metadata?.width ?? null,
        height: item.metadata?.height ?? null,
      });
      if (res.success) created++;
    }
    setSavingBulk(false);
    if (created > 0) {
      toast.success(`${created} video draft${created > 1 ? 's' : ''} added. Review & publish when ready.`);
      setBulkOpen(false);
      router.refresh();
    } else {
      toast.error('Could not save uploaded videos.');
    }
  };

  const handleToggle = async (row: AdminVideoRow, field: 'isPublished' | 'isFeatured') => {
    const nextVal = !row[field];
    setBusyId(row.id);
    setVideos((prev) => prev.map((v) => (v.id === row.id ? { ...v, [field]: nextVal } : v)));
    const res = await toggleShoppableVideoStatus(row.id, field, nextVal);
    setBusyId(null);
    if (!res.success) {
      setVideos((prev) => prev.map((v) => (v.id === row.id ? { ...v, [field]: !nextVal } : v)));
      toast.error(res.error || 'Failed to update status');
    } else {
      toast.success(
        field === 'isPublished'
          ? nextVal
            ? 'Video published to storefront'
            : 'Video moved to draft'
          : nextVal
            ? 'Marked as featured video'
            : 'Removed featured badge'
      );
      router.refresh();
    }
  };

  const handleReorder = async (row: AdminVideoRow, nextOrder: number) => {
    const clamped = Math.max(0, nextOrder);
    setBusyId(row.id);
    const res = await reorderShoppableVideo(row.id, clamped);
    setBusyId(null);
    if (res.success) {
      toast.success(`Display order set to #${clamped}`);
      router.refresh();
    } else {
      toast.error(res.error || 'Failed to reorder');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusyId(target.id);
    const res = await deleteShoppableVideo(target.id);
    setBusyId(null);
    if (res.success) {
      setVideos((prev) => prev.filter((v) => v.id !== target.id));
      toast.success('Video removed and unused storage cleaned up.');
      router.refresh();
    } else {
      toast.error(res.error || 'Delete failed');
    }
  };

  const previewCardPayload = {
    id: form.id || 'preview',
    title: form.title || 'Luxe Moon Routine Clip',
    description: form.description || null,
    mediaUrl: form.videoUrl || '/products/combo.png',
    mediaType: (form.videoUrl ? 'video' : 'image') as 'video' | 'image',
    posterUrl: form.posterUrl || deriveCloudinaryVideoPoster(form.videoUrl) || form.productOption?.images?.[0] || null,
    creatorName: form.creatorName || null,
    caption: form.caption || form.title || null,
    productId: form.productId,
    product: form.productOption
      ? {
          id: form.productOption.id,
          slug: form.productOption.slug,
          name: form.productOption.name,
          priceInside: form.productOption.priceInside,
          priceOutside: form.productOption.priceOutside,
          stock: form.productOption.stock,
          image: form.productOption.images?.[0] || '/products/combo.png',
          isAvailable: form.productOption.stock > 0,
        }
      : undefined,
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
        <div>
          <h1 className="text-3xl font-serif font-bold text-stone-900 flex items-center gap-2.5">
            <Video className="w-7 h-7 text-amber-700" />
            Video Showcase
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            Upload vertical 9:16 Luxe Moon videos, manage poster thumbnails, link real products, and control storefront publication.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setBulkOpen((v) => !v)}
            className="px-4 py-2.5 rounded-xl border border-stone-300 bg-white text-stone-800 text-xs font-bold hover:border-amber-600 transition-colors inline-flex items-center gap-2"
          >
            <Upload className="w-4 h-4 text-amber-700" />
            {bulkOpen ? 'Hide Bulk Upload' : 'Bulk Upload Drafts'}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 transition-colors inline-flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Upload New Video
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-widest text-stone-400">Total Videos</div>
          <div className="text-2xl font-bold text-stone-900 mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">Published Live</div>
          <div className="text-2xl font-bold text-emerald-800 mt-1 tabular-nums">{stats.published}</div>
        </div>
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-widest text-stone-500">Drafts (Private)</div>
          <div className="text-2xl font-bold text-stone-700 mt-1 tabular-nums">{stats.drafts}</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-widest text-amber-700">Featured</div>
          <div className="text-2xl font-bold text-amber-800 mt-1 tabular-nums">{stats.featured}</div>
        </div>
      </div>

      {/* Bulk Upload Drawer */}
      {bulkOpen && (
        <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-lg font-bold text-stone-900">Quick Bulk Video Draft Upload</h2>
              <p className="text-xs text-stone-600 mt-0.5">
                Pick the default Luxe Moon product, then drop up to 10 vertical videos. They will save as private Drafts until you publish them.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close bulk upload panel"
              onClick={() => setBulkOpen(false)}
              className="text-stone-400 hover:text-stone-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                1. Default Linked Product *
              </label>
              <ProductSearchPicker
                mode="single"
                value={bulkProduct?.id || ''}
                initialLabel={bulkProduct?.name}
                onSelect={(p) => setBulkProduct(p)}
                placeholder="Search product for uploaded reels..."
              />
            </div>
            <div className={savingBulk ? 'opacity-60 pointer-events-none' : ''}>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                2. Drop MP4 / MOV / WebM Files
              </label>
              <VideoUpload
                videoUrl=""
                multiple
                context="videos"
                onChange={() => {}}
                onBulkUploads={handleBulkUploads}
              />
            </div>
          </div>
        </div>
      )}

      {/* Storefront Section Heading Config */}
      <form
        onSubmit={handleSaveHeading}
        className="bg-white rounded-2xl border border-stone-200 p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold text-stone-900">Storefront Section Heading</h2>
            <p className="text-xs text-stone-500">
              Controls the heading & supporting text rendered above the showcase on the homepage.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingHeading}
            className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {savingHeading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Heading
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-stone-400 mb-1">
              Section Title
            </label>
            <input
              type="text"
              maxLength={120}
              value={sectionTitle}
              onChange={(e) => setSectionTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
              placeholder="Real People. Real Routines. Real Results."
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-stone-400 mb-1">
              Supporting Subtitle
            </label>
            <input
              type="text"
              maxLength={240}
              value={sectionSubtitle}
              onChange={(e) => setSectionSubtitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
              placeholder="Discover how our community enjoys their favourite Luxe Moon products."
            />
          </div>
        </div>
      </form>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by video title, creator, caption, or product..."
            className="w-full pl-9 pr-3 h-10 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {(['ALL', 'PUBLISHED', 'DRAFT', 'FEATURED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => navigateFilters({ status: tab, page: 1 })}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors border ${
                initialStatus === tab
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-amber-500'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab === 'PUBLISHED' ? 'Published' : tab === 'DRAFT' ? 'Drafts' : 'Featured'}
            </button>
          ))}
        </div>
      </div>

      {/* Paginated Video Table */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
        {videos.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <Video className="w-10 h-10 text-stone-300 mx-auto" />
            <h3 className="font-serif text-xl font-bold text-stone-800">No shoppable videos found</h3>
            <p className="text-sm text-stone-500 max-w-md mx-auto">
              Upload your first vertical 9:16 video reel, attach a Luxe Moon product, preview the card, and publish it directly to your homepage.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-2 px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Upload New Video
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left border-collapse">
              <thead>
                <tr className="bg-stone-50/90 border-b border-stone-200 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  <th className="py-3.5 px-3">Preview &amp; Title</th>
                  <th className="py-3.5 px-3">Linked Product</th>
                  <th className="py-3.5 px-3">Visibility</th>
                  <th className="py-3.5 px-3">Order</th>
                  <th className="py-3.5 px-3 hidden xl:table-cell">Created</th>
                  <th className="py-3.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-sm">
                {videos.map((row) => {
                  const thumbUrl =
                    row.posterUrl ||
                    deriveCloudinaryVideoPoster(row.videoUrl) ||
                    row.product.images[0] ||
                    '/products/combo.png';
                  const productUnpublished =
                    !row.product.isActive ||
                    row.product.isArchived ||
                    row.product.isDraft ||
                    row.product.isDeleted;

                  return (
                    <tr key={row.id} className="hover:bg-stone-50/60 transition-colors">
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-3">
                          <div className="relative w-11 aspect-[9/16] rounded-lg overflow-hidden bg-stone-900 border border-stone-200 shrink-0">
                            <Image
                              src={optimizeImage(thumbUrl)}
                              alt={row.title}
                              fill
                              sizes="44px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0 max-w-[180px]">
                            <div className="font-bold text-stone-900 truncate">{row.title}</div>
                            {(row.creatorName || row.caption) && (
                              <div className="text-xs text-stone-500 truncate mt-0.5">
                                {row.creatorName || row.caption}
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1.5 mt-1 text-[10px] font-medium text-stone-400">
                              {row.durationSeconds ? <span>{row.durationSeconds}s</span> : null}
                              {row.width && row.height ? (
                                <span>
                                  • {row.width}×{row.height}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5 max-w-[185px]">
                          <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-stone-200 bg-white shrink-0">
                            <Image
                              src={optimizeImage(row.product.images[0] || '/products/combo.png')}
                              alt={row.product.name}
                              fill
                              sizes="36px"
                              className="object-contain"
                            />
                          </div>
                          <div className="min-w-0">
                            <Link
                              href={`/admin/products/${row.product.id}`}
                              className="font-semibold text-stone-800 hover:text-amber-700 truncate block text-xs"
                            >
                              {row.product.name}
                            </Link>
                            <div className="text-[11px] text-stone-500">
                              {formatCurrency(row.product.priceInside, currencyCode)} • Stock {row.product.stock}
                            </div>
                            {productUnpublished && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded mt-0.5">
                                <AlertTriangle className="w-3 h-3" /> Product Hidden
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="flex flex-col items-start gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => handleToggle(row, 'isPublished')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                              row.isPublished
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {row.isPublished ? 'Published' : 'Draft'}
                          </button>

                          <button
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => handleToggle(row, 'isFeatured')}
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                              row.isFeatured
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : 'bg-white text-stone-400 border-stone-200 hover:text-amber-700'
                            }`}
                          >
                            <Star className={`w-2.5 h-2.5 ${row.isFeatured ? 'fill-current' : ''}`} />
                            {row.isFeatured ? 'Featured' : 'Set Featured'}
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="inline-flex items-center gap-1 bg-stone-50 border border-stone-200 rounded-lg px-2 py-1">
                          <span className="text-xs font-bold tabular-nums w-6 text-center">{row.sortOrder}</span>
                          <button
                            type="button"
                            disabled={busyId === row.id || row.sortOrder <= 0}
                            aria-label={`Move ${row.title} up`}
                            onClick={() => handleReorder(row, row.sortOrder - 1)}
                            className="p-0.5 text-stone-500 hover:text-stone-900 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === row.id}
                            aria-label={`Move ${row.title} down`}
                            onClick={() => handleReorder(row, row.sortOrder + 1)}
                            className="p-0.5 text-stone-500 hover:text-stone-900 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-xs text-stone-500 whitespace-nowrap hidden xl:table-cell">
                        {formatNepalDateTime(row.createdAt)}
                      </td>

                      <td className="py-3.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Preview storefront card for ${row.title}`}
                            onClick={() => setPreviewVideo(row)}
                            className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:text-stone-900 hover:border-stone-400 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit ${row.title}`}
                            onClick={() => openEditModal(row)}
                            className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:text-amber-700 hover:border-amber-400 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${row.title}`}
                            onClick={() => setDeleteTarget(row)}
                            className="p-1.5 rounded-lg border border-stone-200 text-stone-500 hover:text-rose-700 hover:border-rose-300 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {initialTotalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-stone-200 bg-stone-50/70 text-xs">
            <span className="text-stone-500">
              Showing page <strong>{initialPage}</strong> of <strong>{initialTotalPages}</strong> ({initialTotalCount} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={initialPage <= 1}
                onClick={() => navigateFilters({ page: initialPage - 1 })}
                className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white font-bold disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={initialPage >= initialTotalPages}
                onClick={() => navigateFilters({ page: initialPage + 1 })}
                className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white font-bold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal with Live Storefront Card Preview */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-[110] bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setEditorOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="video-editor-dialog-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-stone-200 bg-stone-50/80">
              <div>
                <h2 id="video-editor-dialog-title" className="font-serif text-xl font-bold text-stone-900">
                  {form.id ? 'Edit Shoppable Video' : 'Add Shoppable Video'}
                </h2>
                <p className="text-xs text-stone-500">
                  Upload 9:16 portrait video + poster thumbnail, link a Luxe Moon product, and preview the storefront card live.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close video editor"
                onClick={() => setEditorOpen(false)}
                className="p-2 rounded-full text-stone-400 hover:text-stone-900 hover:bg-stone-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Form Fields */}
              <div className="lg:col-span-7 space-y-5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                    1. Video File (9:16 Portrait MP4 / MOV / WebM) *
                  </label>
                  <VideoUpload
                    videoUrl={form.videoUrl}
                    context="videos"
                    excludeShoppableVideoId={form.id}
                    onChange={(url, meta) =>
                      setForm((prev) => ({
                        ...prev,
                        videoUrl: url,
                        posterUrl: prev.posterUrl || deriveCloudinaryVideoPoster(url) || '',
                        durationSeconds: meta?.durationSeconds ?? prev.durationSeconds,
                        width: meta?.width ?? prev.width,
                        height: meta?.height ?? prev.height,
                      }))
                    }
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                    2. Video Poster Thumbnail (Shown before playback)
                  </label>
                  <ImageUpload
                    images={form.posterUrl ? [form.posterUrl] : []}
                    onChange={(urls) => setForm((prev) => ({ ...prev, posterUrl: urls[0] || '' }))}
                    maxImages={1}
                    folder="luxemoon/posters"
                    excludeShoppableVideoId={form.id}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">
                      Video Title *
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.title}
                      onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                      placeholder="e.g. 3-Step Nano Botox Shine Routine"
                      className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">
                      Creator Name / Handle (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={form.creatorName}
                      onChange={(e) => setForm((prev) => ({ ...prev, creatorName: e.target.value }))}
                      placeholder="e.g. @aavya.ktm"
                      className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">
                      Short Overlay Caption (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={form.caption}
                      onChange={(e) => setForm((prev) => ({ ...prev, caption: e.target.value }))}
                      placeholder="e.g. Step 2 • 10-Min Hair Mask"
                      className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">
                      Display Order
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={form.sortOrder}
                      onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: Number(e.target.value) || 0 }))}
                      className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1">
                    Short Description / Notes (optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={form.description}
                    onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="Notes about this routine video..."
                    className="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-1.5">
                    3. Linked Luxe Moon Product *
                  </label>
                  <ProductSearchPicker
                    mode="single"
                    value={form.productId}
                    initialLabel={form.productOption?.name}
                    onSelect={(p) =>
                      setForm((prev) => ({
                        ...prev,
                        productId: p.id,
                        productOption: p,
                      }))
                    }
                    placeholder="Search Luxe Moon product by name or SKU..."
                  />
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold text-stone-800">
                    <input
                      type="checkbox"
                      checked={form.isPublished}
                      onChange={(e) => setForm((prev) => ({ ...prev, isPublished: e.target.checked }))}
                      className="rounded border-stone-300 text-stone-900 focus:ring-amber-500"
                    />
                    Publish on Storefront
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold text-stone-800">
                    <input
                      type="checkbox"
                      checked={form.isFeatured}
                      onChange={(e) => setForm((prev) => ({ ...prev, isFeatured: e.target.checked }))}
                      className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                    />
                    Feature Video Spotlight
                  </label>
                </div>
              </div>

              {/* Live Storefront Card Preview */}
              <div className="lg:col-span-5 flex flex-col items-center justify-start bg-[#FDFCFB] border border-stone-200 rounded-2xl p-6 space-y-4">
                <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
                  Live Storefront Card Preview
                </span>
                <div className="pointer-events-auto">
                  <CommunityShowcaseCard
                    review={previewCardPayload}
                    isActive
                    sectionInView
                    prefersReducedMotion={false}
                    onActivate={() => {}}
                    currencyCode={currencyCode}
                    previewOnly
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 px-6 py-4 border-t border-stone-200 bg-stone-50/80">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold text-stone-600 hover:bg-stone-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void handleSaveForm(false)}
                className="px-4 py-2 rounded-xl border border-stone-300 bg-white text-xs font-bold text-stone-900 hover:border-stone-900 disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void handleSaveForm(form.id ? form.isPublished : true)}
                className="px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 disabled:opacity-50 inline-flex items-center gap-2"
              >
                {savingForm && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {form.id ? (form.isPublished ? 'Save & Publish' : 'Save Changes') : 'Publish Video'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Storefront Preview Modal from Table */}
      {previewVideo && (
        <div
          className="fixed inset-0 z-[110] bg-stone-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewVideo(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="video-preview-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FDFCFB] rounded-3xl border border-stone-200 p-6 shadow-2xl space-y-4 max-w-sm w-full flex flex-col items-center relative"
          >
            <button
              type="button"
              aria-label="Close card preview"
              onClick={() => setPreviewVideo(null)}
              className="absolute top-4 right-4 p-1.5 rounded-full text-stone-400 hover:text-stone-900 hover:bg-stone-100"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 id="video-preview-title" className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">
              Storefront Card Preview
            </h3>
            <CommunityShowcaseCard
              review={{
                id: previewVideo.id,
                title: previewVideo.title,
                mediaUrl: previewVideo.videoUrl,
                mediaType: 'video',
                posterUrl: previewVideo.posterUrl,
                creatorName: previewVideo.creatorName,
                caption: previewVideo.caption || previewVideo.title,
                productId: previewVideo.productId,
                product: {
                  id: previewVideo.product.id,
                  slug: previewVideo.product.slug,
                  name: previewVideo.product.name,
                  priceInside: previewVideo.product.priceInside,
                  priceOutside: previewVideo.product.priceOutside,
                  stock: previewVideo.product.stock,
                  image: previewVideo.product.images[0] || '/products/combo.png',
                  isAvailable:
                    previewVideo.product.stock > 0 &&
                    previewVideo.product.isActive &&
                    !previewVideo.product.isArchived &&
                    !previewVideo.product.isDraft &&
                    !previewVideo.product.isDeleted,
                },
              }}
              isActive
              sectionInView
              prefersReducedMotion={false}
              onActivate={() => {}}
              currencyCode={currencyCode}
              previewOnly
            />
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Shoppable Video?"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.title}" permanently? Unused Cloudinary video and poster assets will be cleaned up automatically while shared assets stay protected.`
            : ''
        }
        variant="danger"
        confirmLabel="Delete Video"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirm()}
      />
    </div>
  );
}
