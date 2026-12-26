'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import NextImage from 'next/image';
import { Loader2, Plus, X, MoveUp, MoveDown, Save, Megaphone, Monitor, Image as ImageIcon, Video, ArrowRight, Layers, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { getHomepageContent, updateHomepageContent } from '../actions';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { VideoUpload } from '@/components/admin/VideoUpload';
import { ProductSearchPicker } from '@/components/admin/ProductSearchPicker';
import {
    DEFAULT_HOMEPAGE_SECTIONS,
    normalizeHomepageSections,
    type HeroSlideConfig,
    type HomepageSectionConfig,
} from '@/lib/homepage-sections';

const RichTextEditor = dynamic(
    () => import('@/components/RichTextEditor').then((mod) => mod.RichTextEditor),
    {
        ssr: false,
        loading: () => <div className="h-40 rounded-lg border border-stone-200 bg-stone-50 animate-pulse" />,
    }
);

type HeroSlide = HeroSlideConfig;

interface Banner {
    image: string;
    link: string;
    title?: string;
}

interface CommunityReview {
    mediaUrl: string;
    mediaType: 'video' | 'image';
    productId: string;
    caption?: string;
}

export default function HomepageManager() {
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);
    const [heroAutoplayMs, setHeroAutoplayMs] = useState<number>(6500);
    const [sectionsConfig, setSectionsConfig] = useState<HomepageSectionConfig[]>(DEFAULT_HOMEPAGE_SECTIONS);
    const [banners, setBanners] = useState<Banner[]>([]);
    const [promotionalImages, setPromotionalImages] = useState<string[]>([]);
    const [communityReviews, setCommunityReviews] = useState<CommunityReview[]>([]);
    const [noticeBar, setNoticeBar] = useState({ text: '', enabled: false, still: false });
    const [heritage, setHeritage] = useState({ subtitle: '', title: '', body: '' });
    const [communityHeading, setCommunityHeading] = useState({
        title: 'Real People. Real Routines. Real Results.',
        subtitle: 'Discover how our community enjoys their favourite Luxe Moon products.',
    });

    const fetchContent = useCallback(async () => {
        try {
            const data = await getHomepageContent();
            if (data) {
                setHeroSlides((data.heroSlides as unknown as HeroSlide[]) || []);
                setHeroAutoplayMs(typeof (data as any).heroAutoplayMs === 'number' ? (data as any).heroAutoplayMs : 6500);
                setSectionsConfig(normalizeHomepageSections((data as any).sectionsConfig));
                setBanners((data.banners as unknown as Banner[]) || []);
                setPromotionalImages((data.promotionalImages as string[]) || []);
                setCommunityReviews((data as any).communityReviews || []);
                setHeritage({
                    subtitle: (data as any).heritageSubtitle || '',
                    title: (data as any).heritageTitle || '',
                    body: (data as any).heritageBody || '',
                });
                setNoticeBar({
                    text: data.noticeBarText || '',
                    enabled: data.noticeBarEnabled || false,
                    still: (data as any).noticeBarStill || false,
                });
                setCommunityHeading({
                    title: (data as any).communityTitle || 'Real People. Real Routines. Real Results.',
                    subtitle:
                        (data as any).communitySubtitle ||
                        'Discover how our community enjoys their favourite Luxe Moon products.',
                });
            }
        } catch (e) {
            toast.error('Failed to load homepage content');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchContent();
    }, [fetchContent]);

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await updateHomepageContent({
                heroSlides,
                heroAutoplayMs,
                sectionsConfig: sectionsConfig.map((s, idx) => ({ ...s, sortOrder: idx })),
                banners,
                promotionalImages,
                noticeBarText: noticeBar.text,
                noticeBarEnabled: noticeBar.enabled,
                noticeBarStill: noticeBar.still,
                heritageSubtitle: heritage.subtitle,
                heritageTitle: heritage.title,
                heritageBody: heritage.body,
                communityTitle: communityHeading.title,
                communitySubtitle: communityHeading.subtitle,
                communityReviews,
            });
            if (res.success) {
                await fetchContent();
                router.refresh();
                fetch('/', { cache: 'reload' }).catch(() => {});
                toast.success('Homepage updated! Storefront changes propagate within ~10–15 seconds.');
            } else {
                toast.error(res.error || 'Failed to update');
            }
        } finally {
            setSaving(false);
        }
    };

    // Hero Slide Helpers (functional updates avoid stale closures across concurrent uploads)
    const addHero = () =>
        setHeroSlides((prev) => [
            ...prev,
            {
                image: '',
                mobileImage: '',
                mediaType: 'image',
                videoUrl: '',
                posterUrl: '',
                eyebrow: '',
                title: '',
                subtitle: '',
                link: '/products/nano-botox-3-step-combo',
                buttonText: 'BUY NOW',
                secondaryLabel: '',
                secondaryHref: '',
                theme: 'dark',
                mediaPosition: 'right',
                focalPoint: 'center',
                textBackdrop: 'none',
                layout: 'banner',
                isActive: true,
                startsAt: null,
                endsAt: null,
            },
        ]);
    const removeHero = (i: number) =>
        setHeroSlides((prev) => prev.filter((_, idx) => idx !== i));
    const updateHero = (i: number, fields: Partial<HeroSlide>) =>
        setHeroSlides((prev) => prev.map((slide, idx) => (idx === i ? { ...slide, ...fields } : slide)));
    const moveHero = (i: number, dir: 'up' | 'down') =>
        setHeroSlides((prev) => {
            const target = dir === 'up' ? i - 1 : i + 1;
            if (target < 0 || target >= prev.length) return prev;
            const next = [...prev];
            [next[i], next[target]] = [next[target], next[i]];
            return next;
        });

    const moveSection = (i: number, dir: 'up' | 'down') =>
        setSectionsConfig((prev) => {
            const target = dir === 'up' ? i - 1 : i + 1;
            if (target < 0 || target >= prev.length) return prev;
            const next = [...prev];
            [next[i], next[target]] = [next[target], next[i]];
            return next.map((s, idx) => ({ ...s, sortOrder: idx }));
        });
    const updateSection = (i: number, fields: Partial<HomepageSectionConfig>) =>
        setSectionsConfig((prev) => prev.map((sec, idx) => (idx === i ? { ...sec, ...fields } : sec)));

    // Banner Helpers
    const addBanner = () =>
        setBanners((prev) => [...prev, { image: '', link: '', title: '' }]);
    const removeBanner = (i: number) =>
        setBanners((prev) => prev.filter((_, idx) => idx !== i));
    const updateBanner = (i: number, fields: Partial<Banner>) =>
        setBanners((prev) => prev.map((banner, idx) => (idx === i ? { ...banner, ...fields } : banner)));

    if (loading) return <div className="p-10 text-center"><Loader2 className="animate-spin inline-block mr-2" /> Loading...</div>;

    return (
        <div className="max-w-5xl space-y-8 pb-20">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6 sm:gap-4">
                <div>
                    <h1 className="text-3xl font-serif font-bold text-stone-900">Homepage Content</h1>
                    <p className="text-stone-500">Manage hero slides, banners, and promotional notice bar.</p>
                </div>
                <div className="flex items-center gap-3 sticky top-8 z-10">
                    <Link
                        href="/"
                        target="_blank"
                        className="bg-white text-stone-700 border border-stone-200 px-4 py-2.5 rounded-xl text-sm font-bold hover:border-stone-400 transition-colors"
                    >
                        View Storefront
                    </Link>
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="bg-stone-900 text-white px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-stone-800 disabled:opacity-50 transition-all shadow-lg"
                    >
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        Save All Changes
                    </button>
                </div>
            </div>

            {/* Notice Bar */}
            <Card title="Notice Bar" icon={<Megaphone className="text-amber-600" />}>
                <div className="flex flex-wrap items-center gap-6 mb-6">
                    <label className="flex items-center gap-3 cursor-pointer group">
                        <div className={`w-10 h-5 rounded-full p-0.5 transition-colors ${noticeBar.enabled ? 'bg-amber-500' : 'bg-stone-300'}`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-sm transform transition-transform ${noticeBar.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                        </div>
                        <input
                            type="checkbox"
                            className="sr-only"
                            checked={noticeBar.enabled}
                            onChange={e => setNoticeBar({ ...noticeBar, enabled: e.target.checked })}
                        />
                        <span className="font-bold text-stone-700">Enable Notice Bar</span>
                    </label>

                    <label className="flex items-center gap-3 cursor-pointer group">
                        <div className={`w-10 h-5 rounded-full p-0.5 transition-colors ${noticeBar.still ? 'bg-amber-500' : 'bg-stone-300'}`}>
                            <div className={`w-4 h-4 bg-white rounded-full shadow-sm transform transition-transform ${noticeBar.still ? 'translate-x-5' : 'translate-x-0'}`} />
                        </div>
                        <input
                            type="checkbox"
                            className="sr-only"
                            checked={noticeBar.still}
                            onChange={e => setNoticeBar({ ...noticeBar, still: e.target.checked })}
                        />
                        <span className="font-bold text-stone-700">Stationary (No Animation)</span>
                    </label>
                </div>
                
                <div className="space-y-2">
                    <label className="block text-xs font-bold text-stone-400 uppercase tracking-widest ml-1">Notice Content</label>
                    <input
                        placeholder="e.g. Free Delivery across Nepal on orders above NPR 5,000!"
                        className="w-full p-3.5 border border-stone-100 rounded-2xl bg-stone-50/50 focus:bg-white focus:ring-2 focus:ring-amber-200/50 transition-all font-medium text-stone-900"
                        value={noticeBar.text}
                        onChange={e => setNoticeBar({ ...noticeBar, text: e.target.value })}
                    />
                </div>
            </Card>

            {/* Hero Slides */}
            <section className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-4">
                    <h2 className="text-xl font-serif font-bold text-stone-900 flex items-center gap-2">
                        <Monitor className="text-stone-400 w-5 h-5" />
                        Hero Carousel
                    </h2>
                    <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2 text-xs font-bold text-stone-600 bg-white border border-stone-200 rounded-xl px-3 py-1.5">
                            <span>Autoplay (ms):</span>
                            <input
                                type="number"
                                min={0}
                                max={20000}
                                step={500}
                                value={heroAutoplayMs}
                                onChange={(e) => setHeroAutoplayMs(Number(e.target.value) || 0)}
                                className="w-20 px-2 py-0.5 border border-stone-200 rounded text-xs font-mono"
                            />
                        </label>
                        <button
                            type="button"
                            onClick={addHero}
                            className="text-amber-700 font-bold text-sm bg-amber-50 px-3 py-1.5 rounded-lg hover:bg-amber-100 transition-colors"
                        >
                            + Add Slide
                        </button>
                    </div>
                </div>

                <div className="bg-amber-50/50 border-2 border-amber-200/50 border-dashed rounded-2xl p-6 relative">
                    <h3 className="text-sm font-bold text-amber-900 mb-1">Quick Bulk Upload (Create Multiple Slides)</h3>
                    <p className="text-xs text-amber-700/80 mb-4">Drop multiple images/SVGs here to instantly auto-generate new slides.</p>
                    <ImageUpload 
                        images={[]}
                        onChange={(urls) => {
                            const newSlides: HeroSlide[] = urls.map(url => ({
                                image: url,
                                mobileImage: '',
                                mediaType: 'image',
                                theme: 'dark',
                                mediaPosition: 'right',
                                focalPoint: 'center',
                                textBackdrop: 'none',
                                layout: 'banner',
                                isActive: true,
                                title: '',
                                subtitle: '',
                                link: '/shop',
                                buttonText: 'BUY NOW'
                            }));
                            setHeroSlides((prev) => [...prev, ...newSlides]);
                        }}
                        maxImages={10}
                    />
                </div>

                <div className="grid grid-cols-1 gap-6">
                    {heroSlides.map((slide, i) => (
                        <div key={i} className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative group">
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-3 border-b border-stone-100">
                                <div className="flex items-center gap-3">
                                    <span className="text-xs font-bold uppercase tracking-widest text-stone-400">
                                        Slide #{i + 1}
                                    </span>
                                    <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={slide.isActive !== false}
                                            onChange={(e) => updateHero(i, { isActive: e.target.checked })}
                                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                                        />
                                        Active on Homepage
                                    </label>
                                </div>
                                <div className="flex gap-2">
                                    <button type="button" aria-label="Move slide up" onClick={() => moveHero(i, 'up')} className="p-1.5 text-stone-400 hover:text-stone-900"><MoveUp className="w-4 h-4" /></button>
                                    <button type="button" aria-label="Move slide down" onClick={() => moveHero(i, 'down')} className="p-1.5 text-stone-400 hover:text-stone-900"><MoveDown className="w-4 h-4" /></button>
                                    <button type="button" aria-label="Remove slide" onClick={() => removeHero(i)} className="p-1.5 text-stone-400 hover:text-red-500"><X className="w-4 h-4" /></button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-4">
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Media Type</label>
                                            <select
                                                className="w-full p-2 border rounded-lg text-sm bg-white"
                                                value={slide.mediaType || 'image'}
                                                onChange={(e) => updateHero(i, { mediaType: e.target.value as 'image' | 'video' })}
                                            >
                                                <option value="image">Image</option>
                                                <option value="video">Video (Desktop Loop + Mobile Poster)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Slide Theme</label>
                                            <select
                                                className="w-full p-2 border rounded-lg text-sm bg-white"
                                                value={slide.theme || 'dark'}
                                                onChange={(e) => updateHero(i, { theme: e.target.value as 'dark' | 'light' })}
                                            >
                                                <option value="dark">Espresso Dark (#2E1F15)</option>
                                                <option value="light">Warm Cream (#FBF7F1)</option>
                                            </select>
                                        </div>
                                    </div>

                                    {slide.mediaType === 'video' && (
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-2">Hero Video (MP4 / WebM)</label>
                                            <VideoUpload
                                                videoUrl={slide.videoUrl || ''}
                                                context="videos"
                                                onChange={(url) => updateHero(i, { videoUrl: url })}
                                            />
                                        </div>
                                    )}

                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-2">
                                            {slide.mediaType === 'video' ? 'Poster / Desktop Fallback Image' : 'Desktop Image'}
                                        </label>
                                        <ImageUpload images={slide.image ? [slide.image] : []} onChange={urls => updateHero(i, { image: urls[0] || '' })} maxImages={1} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-2">Mobile Image (optional)</label>
                                        <ImageUpload images={slide.mobileImage ? [slide.mobileImage] : []} onChange={urls => updateHero(i, { mobileImage: urls[0] || '' })} maxImages={1} />
                                    </div>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Eyebrow Pill (optional)</label>
                                        <input
                                            className="w-full p-2 border rounded-lg text-xs"
                                            placeholder="Korean Nano Botox • Official Nepal Store"
                                            value={slide.eyebrow || ''}
                                            onChange={e => updateHero(i, { eyebrow: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Title</label>
                                        <input className="w-full p-2 border rounded-lg text-lg font-serif" value={slide.title} onChange={e => updateHero(i, { title: e.target.value })} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Subtitle</label>
                                        <textarea className="w-full p-2 border rounded-lg text-sm" rows={2} value={slide.subtitle} onChange={e => updateHero(i, { subtitle: e.target.value })} />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Text Alignment</label>
                                            <select
                                                className="w-full p-2 border rounded-lg text-sm bg-white"
                                                value={slide.mediaPosition || 'right'}
                                                onChange={e => updateHero(i, { mediaPosition: e.target.value as 'left' | 'right' })}
                                            >
                                                <option value="right">Text Left (Default Editorial)</option>
                                                <option value="left">Text Right</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Image Focal Point</label>
                                            <select
                                                className="w-full p-2 border rounded-lg text-sm bg-white"
                                                value={slide.focalPoint || 'center'}
                                                onChange={e => updateHero(i, { focalPoint: e.target.value as any })}
                                            >
                                                <option value="center">Center Subject (Default)</option>
                                                <option value="top">Top Focus</option>
                                                <option value="bottom">Bottom Focus</option>
                                                <option value="left">Left Focus</option>
                                                <option value="right">Right Focus</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Text Contrast Treatment</label>
                                            <select
                                                className="w-full p-2 border rounded-lg text-sm bg-white"
                                                value={slide.textBackdrop || 'none'}
                                                onChange={e => updateHero(i, { textBackdrop: e.target.value as 'none' | 'soft' })}
                                            >
                                                <option value="none">None — Crisp Full Image</option>
                                                <option value="soft">Soft Feather Behind Text</option>
                                            </select>
                                        </div>
                                    </div>
                                    {(slide.image || slide.videoUrl) && (
                                        <div className="rounded-xl overflow-hidden border border-stone-200 bg-[#FAF8F5]">
                                            <div className="px-3 py-1.5 bg-stone-100/80 border-b border-stone-200 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-stone-500">
                                                <span>Live Hero Slide Preview</span>
                                                <span>{slide.theme === 'light' ? 'Cream Copy' : 'White Copy'} • {slide.textBackdrop === 'soft' ? 'Soft Feather' : 'Full Clarity'}</span>
                                            </div>
                                            <div className="relative h-36 sm:h-40 w-full overflow-hidden flex items-center px-5 bg-[#2E1F15]">
                                                {slide.image ? (
                                                    <NextImage
                                                        src={slide.image}
                                                        alt={slide.title || 'Slide preview'}
                                                        fill
                                                        unoptimized
                                                        className={`object-cover ${
                                                            slide.focalPoint === 'top' ? 'object-top' :
                                                            slide.focalPoint === 'bottom' ? 'object-bottom' :
                                                            slide.focalPoint === 'left' ? 'object-left' :
                                                            slide.focalPoint === 'right' ? 'object-right' : 'object-center'
                                                        }`}
                                                    />
                                                ) : null}
                                                {slide.textBackdrop === 'soft' && (
                                                    <div
                                                        className={`absolute inset-y-0 w-1/2 pointer-events-none ${
                                                            slide.mediaPosition === 'left' ? 'right-0' : 'left-0'
                                                        } ${
                                                            slide.theme === 'light'
                                                                ? slide.mediaPosition === 'left'
                                                                    ? 'bg-gradient-to-l from-[#FBF7F1]/75 to-transparent'
                                                                    : 'bg-gradient-to-r from-[#FBF7F1]/75 to-transparent'
                                                                : slide.mediaPosition === 'left'
                                                                    ? 'bg-gradient-to-l from-[#1C120C]/65 to-transparent'
                                                                    : 'bg-gradient-to-r from-[#1C120C]/65 to-transparent'
                                                        }`}
                                                    />
                                                )}
                                                <div className={`relative z-10 max-w-[60%] space-y-1 ${slide.mediaPosition === 'left' ? 'ml-auto text-right' : 'text-left'}`}>
                                                    <p className={`font-serif text-base font-bold leading-tight truncate ${slide.theme === 'light' ? 'text-[#2E1F15]' : 'text-white'}`}>
                                                        {slide.title || 'Campaign Heading'}
                                                    </p>
                                                    <p className={`text-[11px] line-clamp-1 ${slide.theme === 'light' ? 'text-[#4A3222]' : 'text-stone-100'}`}>
                                                        {slide.subtitle || 'Campaign subtitle copy'}
                                                    </p>
                                                    <span className={`inline-block mt-1 px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider ${slide.theme === 'light' ? 'bg-[#2E1F15] text-white' : 'bg-white text-[#2E1F15]'}`}>
                                                        {slide.buttonText || 'BUY NOW'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Primary CTA Label</label>
                                            <input className="w-full p-2 border rounded-lg text-sm" value={slide.buttonText} onChange={e => updateHero(i, { buttonText: e.target.value })} />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Primary CTA Link</label>
                                            <input className="w-full p-2 border rounded-lg text-sm" value={slide.link} onChange={e => updateHero(i, { link: e.target.value })} placeholder="/shop" />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Secondary Label (optional)</label>
                                            <input className="w-full p-2 border rounded-lg text-sm" value={slide.secondaryLabel || ''} onChange={e => updateHero(i, { secondaryLabel: e.target.value })} placeholder="Our Heritage" />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Secondary Link (optional)</label>
                                            <input className="w-full p-2 border rounded-lg text-sm" value={slide.secondaryHref || ''} onChange={e => updateHero(i, { secondaryHref: e.target.value })} placeholder="/about" />
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-bold text-stone-500 uppercase mb-1">Schedule Start (optional)</label>
                                            <input
                                                type="datetime-local"
                                                className="w-full p-2 border rounded-lg text-xs"
                                                value={slide.startsAt ? (() => { const d = new Date(slide.startsAt); if (Number.isNaN(d.getTime())) return ''; const pad = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; })() : ''}
                                                onChange={(e) => updateHero(i, { startsAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-500 uppercase mb-1">Schedule End (optional)</label>
                                            <input
                                                type="datetime-local"
                                                className="w-full p-2 border rounded-lg text-xs"
                                                value={slide.endsAt ? (() => { const d = new Date(slide.endsAt); if (Number.isNaN(d.getTime())) return ''; const pad = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; })() : ''}
                                                onChange={(e) => updateHero(i, { endsAt: e.target.value ? new Date(e.target.value).toISOString() : null })}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                    {heroSlides.length === 0 && <div className="p-12 text-center border-2 border-dashed rounded-2xl text-stone-400">No slides added. Click Add Slide to begin.</div>}
                </div>
            </section>

            {/* Homepage Sections Visibility, Order & Copy Overrides */}
            <Card title="Homepage Sections & Ordering" icon={<Layers className="text-amber-600" />}>
                <p className="text-xs text-stone-500 -mt-3 mb-5">
                    Reorder sections on the homepage, toggle visibility, or customize section titles without touching code. Blank copy uses localization defaults.
                </p>
                <div className="space-y-3">
                    {sectionsConfig.map((sec, idx) => (
                        <div key={sec.key} className="rounded-xl border border-stone-200 bg-stone-50/50 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <span className="text-xs font-mono font-bold text-stone-400 w-5">#{idx + 1}</span>
                                    <span className="font-bold text-sm text-stone-900">{sec.label}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => updateSection(idx, { isVisible: !sec.isVisible })}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                                            sec.isVisible
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                : 'bg-stone-100 text-stone-500 border-stone-200'
                                        }`}
                                    >
                                        {sec.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                        {sec.isVisible ? 'Visible' : 'Hidden'}
                                    </button>
                                    <button type="button" aria-label={`Move ${sec.label} up`} disabled={idx === 0} onClick={() => moveSection(idx, 'up')} className="p-1.5 rounded border border-stone-200 bg-white text-stone-600 hover:text-stone-900 disabled:opacity-30"><MoveUp className="w-3.5 h-3.5" /></button>
                                    <button type="button" aria-label={`Move ${sec.label} down`} disabled={idx === sectionsConfig.length - 1} onClick={() => moveSection(idx, 'down')} className="p-1.5 rounded border border-stone-200 bg-white text-stone-600 hover:text-stone-900 disabled:opacity-30"><MoveDown className="w-3.5 h-3.5" /></button>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                <input
                                    type="text"
                                    placeholder="Custom Heading (optional)"
                                    value={sec.heading || ''}
                                    onChange={(e) => updateSection(idx, { heading: e.target.value })}
                                    className="px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                                />
                                <input
                                    type="text"
                                    placeholder="Custom Subheading (optional)"
                                    value={sec.subheading || ''}
                                    onChange={(e) => updateSection(idx, { subheading: e.target.value })}
                                    className="px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                                />
                                <input
                                    type="text"
                                    placeholder="CTA Label (optional)"
                                    value={sec.ctaLabel || ''}
                                    onChange={(e) => updateSection(idx, { ctaLabel: e.target.value })}
                                    className="px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                                />
                                <input
                                    type="text"
                                    placeholder="CTA URL e.g. /shop"
                                    value={sec.ctaHref || ''}
                                    onChange={(e) => updateSection(idx, { ctaHref: e.target.value })}
                                    className="px-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg"
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </Card>

            {/* Side Banners */}
            <section className="space-y-4">
                <div className="flex justify-between items-center">
                    <h2 className="text-xl font-serif font-bold text-stone-900 flex items-center gap-2">
                        <ImageIcon className="text-stone-400 w-5 h-5" />
                        Promo Banners
                    </h2>
                    <button
                        onClick={addBanner}
                        className="text-amber-700 font-bold text-sm bg-amber-50 px-3 py-1.5 rounded-lg hover:bg-amber-100 transition-colors"
                    >
                        + Add Banner
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {banners.map((banner, i) => (
                        <div key={i} className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative">
                            <button onClick={() => removeBanner(i)} className="absolute top-4 right-4 text-stone-400 hover:text-red-500"><X className="w-4 h-4" /></button>
                            <div className="space-y-4">
                                <ImageUpload images={banner.image ? [banner.image] : []} onChange={urls => updateBanner(i, { image: urls[0] || '' })} maxImages={1} />
                                <div className="grid grid-cols-1 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Link Title (Optional)</label>
                                        <input className="w-full p-2 border rounded-lg text-sm" value={banner.title || ''} onChange={e => updateBanner(i, { title: e.target.value })} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Target Link</label>
                                        <input className="w-full p-2 border rounded-lg text-sm" value={banner.link} onChange={e => updateBanner(i, { link: e.target.value })} placeholder="/category/shampoo" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                    {banners.length === 0 && <div className="md:col-span-2 p-12 text-center border-2 border-dashed rounded-2xl text-stone-400">No banners added.</div>}
                </div>
            </section>

            {/* Community Reviews */}
            <section className="space-y-4">
                <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h3 className="font-serif text-lg font-bold text-stone-900 flex items-center gap-2">
                            <Video className="w-5 h-5 text-amber-700" />
                            Dedicated Video Showcase Manager
                        </h3>
                        <p className="text-xs text-stone-600 mt-1">
                            Manage published/draft vertical 9:16 videos, poster thumbnails, ordering, and live card previews in the dedicated Video Showcase console.
                        </p>
                    </div>
                    <Link
                        href="/admin/videos"
                        className="px-4 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 inline-flex items-center gap-2 whitespace-nowrap"
                    >
                        Open Video Showcase <ArrowRight className="w-4 h-4" />
                    </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white p-5 rounded-2xl border border-stone-200">
                    <div>
                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Community Section Title</label>
                        <input
                            className="w-full p-2.5 border border-stone-200 rounded-lg text-sm"
                            value={communityHeading.title}
                            onChange={(e) => setCommunityHeading({ ...communityHeading, title: e.target.value })}
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Community Section Subtitle</label>
                        <input
                            className="w-full p-2.5 border border-stone-200 rounded-lg text-sm"
                            value={communityHeading.subtitle}
                            onChange={(e) => setCommunityHeading({ ...communityHeading, subtitle: e.target.value })}
                        />
                    </div>
                </div>

                <div className="flex flex-wrap justify-between items-center gap-3">
                    <div>
                        <h2 className="text-xl font-serif font-bold text-stone-900 flex items-center gap-2">
                            <ImageIcon className="text-stone-400 w-5 h-5" />
                            Fallback Community Carousel Items
                        </h2>
                        <p className="text-xs text-stone-500 mt-0.5">
                            Used if no published items exist in Video Showcase. For drafts, posters, and pagination, use Video Showcase above.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setCommunityReviews((prev) => [...prev, { mediaUrl: '', mediaType: 'video', productId: '', caption: '' }])}
                        className="text-amber-700 font-bold text-sm bg-amber-50 px-3 py-1.5 rounded-lg hover:bg-amber-100 transition-colors"
                    >
                        + Add Video / Card
                    </button>
                </div>

                <div className="bg-amber-50/50 border-2 border-amber-200/50 border-dashed rounded-2xl p-6 relative">
                    <h3 className="text-sm font-bold text-amber-900 mb-1">Quick Bulk Video Upload (9:16 Reels / Routine Clips)</h3>
                    <p className="text-xs text-amber-700/80 mb-4">
                        Drop multiple MP4, MOV, or WebM videos here to create community video cards automatically, then pick each card&apos;s product below.
                    </p>
                    <VideoUpload
                        videoUrl=""
                        multiple
                        onChange={() => {}}
                        onBulkUrls={(urls) => {
                            const newCards: CommunityReview[] = urls.map((url) => ({
                                mediaUrl: url,
                                mediaType: 'video',
                                productId: '',
                                caption: '',
                            }));
                            setCommunityReviews((prev) => [...prev, ...newCards]);
                        }}
                    />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {communityReviews.map((review, i) => (
                        <div key={i} className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative group">
                            <button type="button" onClick={() => setCommunityReviews((prev) => prev.filter((_, idx) => idx !== i))} className="absolute top-4 right-4 text-stone-400 hover:text-red-500 z-10">
                                <X className="w-4 h-4" />
                            </button>
                            <button type="button" onClick={() => {
                                setCommunityReviews((prev) => {
                                    if (i <= 0 || i >= prev.length) return prev;
                                    const next = [...prev];
                                    [next[i], next[i - 1]] = [next[i - 1], next[i]];
                                    return next;
                                });
                            }} className="absolute top-4 right-10 text-stone-400 hover:text-stone-900 z-10">
                                <MoveUp className="w-4 h-4" />
                            </button>

                            <div className="space-y-4">
                                <div className="flex gap-4 mb-2">
                                    <label className="flex items-center gap-2 cursor-pointer text-sm font-bold text-stone-700">
                                        <input type="radio" checked={review.mediaType === 'video'} onChange={() => {
                                            setCommunityReviews((prev) => prev.map((item, idx) => (idx === i ? { ...item, mediaType: 'video' } : item)));
                                        }} className="text-amber-600" /> Video
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer text-sm font-bold text-stone-700">
                                        <input type="radio" checked={review.mediaType === 'image'} onChange={() => {
                                            setCommunityReviews((prev) => prev.map((item, idx) => (idx === i ? { ...item, mediaType: 'image' } : item)));
                                        }} className="text-amber-600" /> Image
                                    </label>
                                </div>

                                {review.mediaType === 'video' ? (
                                    <VideoUpload
                                        videoUrl={review.mediaUrl || ''}
                                        onChange={(url) => {
                                            setCommunityReviews((prev) => prev.map((item, idx) => (idx === i ? { ...item, mediaUrl: url || '' } : item)));
                                        }}
                                    />
                                ) : (
                                    <ImageUpload
                                        images={review.mediaUrl ? [review.mediaUrl] : []}
                                        onChange={urls => {
                                            setCommunityReviews((prev) => prev.map((item, idx) => (idx === i ? { ...item, mediaUrl: urls[0] || '' } : item)));
                                        }}
                                        maxImages={1}
                                    />
                                )}
                                
                                <div>
                                    <label className="block text-xs font-bold text-stone-400 uppercase mb-1">
                                        Caption / Handle (optional)
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={60}
                                        placeholder="e.g. @aavya.ktm • Step 3 Gloss"
                                        className="w-full p-2 border border-stone-200 rounded-lg text-sm"
                                        value={review.caption || ''}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setCommunityReviews((prev) => prev.map((item, idx) => (idx === i ? { ...item, caption: val } : item)));
                                        }}
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Linked Product</label>
                                    <ProductSearchPicker
                                        mode="single"
                                        value={review.productId || ''}
                                        onSelect={(p) => {
                                            setCommunityReviews((prev) => prev.map((item, idx) => (idx === i ? { ...item, productId: p.id } : item)));
                                        }}
                                        placeholder="Search product to link..."
                                    />
                                </div>
                            </div>
                        </div>
                    ))}
                    {communityReviews.length === 0 && <div className="md:col-span-2 lg:col-span-3 p-12 text-center border-2 border-dashed rounded-2xl text-stone-400">No community reviews added.</div>}
                </div>
            </section>

            {/* Heritage Section config */}
            <Card title="Heritage Section" icon={<Megaphone className="text-amber-600" />}>
                <div className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Subtitle</label>
                        <input
                            placeholder="e.g. OUR HERITAGE"
                            className="w-full p-2.5 border rounded-lg bg-stone-50"
                            value={heritage.subtitle}
                            onChange={e => setHeritage({ ...heritage, subtitle: e.target.value })}
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Title</label>
                        <input
                            placeholder="e.g. Honoring the Art of Korean Cosmetics."
                            className="w-full p-2.5 border rounded-lg bg-stone-50"
                            value={heritage.title}
                            onChange={e => setHeritage({ ...heritage, title: e.target.value })}
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Body Text</label>
                        <RichTextEditor
                            content={heritage.body}
                            onChange={(value) => setHeritage({ ...heritage, body: value })}
                            placeholder="e.g. Luxe Moon brings the sophisticated tradition of Korean beauty..."
                        />
                    </div>
                </div>
            </Card>

            {/* Promotional Images */}
            <section className="space-y-4">
                <div className="flex justify-between items-center">
                    <h2 className="text-xl font-serif font-bold text-stone-900 flex items-center gap-2">
                        <ImageIcon className="text-stone-400 w-5 h-5" />
                        Brand Story Image
                    </h2>
                </div>

                <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative">
                    <p className="text-sm text-stone-500 mb-4">This image appears in the &quot;Our Heritage&quot; / &quot;Brand Story&quot; section on the homepage.</p>
                    <ImageUpload images={promotionalImages} onChange={setPromotionalImages} maxImages={1} />
                </div>
            </section>
        </div>
    );
}

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm">
            <h2 className="text-xl font-serif font-bold text-stone-900 mb-6 flex items-center gap-2">
                {icon}
                {title}
            </h2>
            {children}
        </div>
    );
}
