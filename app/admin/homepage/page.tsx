'use client';

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Loader2, Plus, X, MoveUp, MoveDown, Save, Megaphone, Monitor, Image as ImageIcon, Video, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { getHomepageContent, updateHomepageContent } from '../actions';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { VideoUpload } from '@/components/admin/VideoUpload';
import { ProductSearchPicker } from '@/components/admin/ProductSearchPicker';

const RichTextEditor = dynamic(
    () => import('@/components/RichTextEditor').then((mod) => mod.RichTextEditor),
    {
        ssr: false,
        loading: () => <div className="h-40 rounded-lg border border-stone-200 bg-stone-50 animate-pulse" />,
    }
);

interface HeroSlide {
    image: string;
    mobileImage?: string;
    title: string;
    subtitle: string;
    link: string;
    buttonText: string;
    layout?: 'showcase' | 'banner';
}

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
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);
    const [banners, setBanners] = useState<Banner[]>([]);
    const [promotionalImages, setPromotionalImages] = useState<string[]>([]);
    const [communityReviews, setCommunityReviews] = useState<CommunityReview[]>([]);
    const [noticeBar, setNoticeBar] = useState({ text: '', enabled: false, still: false });
    const [heritage, setHeritage] = useState({ subtitle: '', title: '', body: '' });
    const [communityHeading, setCommunityHeading] = useState({
        title: 'Real People. Real Routines. Real Results.',
        subtitle: 'Discover how our community enjoys their favourite Luxe Moon products.',
    });

    useEffect(() => {
        fetchContent();
    }, []);

    const fetchContent = async () => {
        try {
            const data = await getHomepageContent();
            if (data) {
                setHeroSlides((data.heroSlides as unknown as HeroSlide[]) || []);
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
    };

    const handleSave = async () => {
        setSaving(true);
        const res = await updateHomepageContent({
            heroSlides,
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
            toast.success('Homepage updated!');
        } else {
            toast.error(res.error || 'Failed to update');
        }
        setSaving(false);
    };

    // Hero Slide Helpers
    const addHero = () => setHeroSlides([...heroSlides, { image: '', mobileImage: '', title: '', subtitle: '', link: '', buttonText: 'Shop Now' }]);
    const removeHero = (i: number) => setHeroSlides(heroSlides.filter((_, idx) => idx !== i));
    const updateHero = (i: number, fields: Partial<HeroSlide>) => {
        const next = [...heroSlides];
        next[i] = { ...next[i], ...fields };
        setHeroSlides(next);
    };
    const moveHero = (i: number, dir: 'up' | 'down') => {
        const next = [...heroSlides];
        const target = dir === 'up' ? i - 1 : i + 1;
        if (target < 0 || target >= next.length) return;
        [next[i], next[target]] = [next[target], next[i]];
        setHeroSlides(next);
    };

    // Banner Helpers
    const addBanner = () => setBanners([...banners, { image: '', link: '', title: '' }]);
    const removeBanner = (i: number) => setBanners(banners.filter((_, idx) => idx !== i));
    const updateBanner = (i: number, fields: Partial<Banner>) => {
        const next = [...banners];
        next[i] = { ...next[i], ...fields };
        setBanners(next);
    };

    if (loading) return <div className="p-10 text-center"><Loader2 className="animate-spin inline-block mr-2" /> Loading...</div>;

    return (
        <div className="max-w-5xl space-y-8 pb-20">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6 sm:gap-4">
                <div>
                    <h1 className="text-3xl font-serif font-bold text-stone-900">Homepage Content</h1>
                    <p className="text-stone-500">Manage hero slides, banners, and promotional notice bar.</p>
                </div>
                <button
                    onClick={handleSave}
                    disabled={saving}
                    className="bg-stone-900 text-white px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-stone-800 disabled:opacity-50 transition-all sticky top-8 z-10 shadow-lg"
                >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Save All Changes
                </button>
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
                <div className="flex justify-between items-center">
                    <h2 className="text-xl font-serif font-bold text-stone-900 flex items-center gap-2">
                        <Monitor className="text-stone-400 w-5 h-5" />
                        Hero Carousel
                    </h2>
                    <button
                        onClick={addHero}
                        className="text-amber-700 font-bold text-sm bg-amber-50 px-3 py-1.5 rounded-lg hover:bg-amber-100 transition-colors"
                    >
                        + Add Slide
                    </button>
                </div>

                <div className="bg-amber-50/50 border-2 border-amber-200/50 border-dashed rounded-2xl p-6 relative">
                    <h3 className="text-sm font-bold text-amber-900 mb-1">Quick Bulk Upload (Create Multiple Slides)</h3>
                    <p className="text-xs text-amber-700/80 mb-4">Drop multiple images/SVGs here to instantly auto-generate new slides.</p>
                    <ImageUpload 
                        images={[]}
                        onChange={(urls) => {
                            const newSlides = urls.map(url => ({
                                image: url,
                                mobileImage: '',
                                title: '',
                                subtitle: '',
                                link: '',
                                buttonText: ''
                            }));
                            setHeroSlides((prev) => [...prev, ...newSlides]);
                        }}
                        maxImages={10}
                    />
                </div>

                <div className="grid grid-cols-1 gap-6">
                    {heroSlides.map((slide, i) => (
                        <div key={i} className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative group">
                            <div className="absolute top-4 right-4 flex gap-2">
                                <button onClick={() => moveHero(i, 'up')} className="p-1.5 text-stone-400 hover:text-stone-900"><MoveUp className="w-4 h-4" /></button>
                                <button onClick={() => moveHero(i, 'down')} className="p-1.5 text-stone-400 hover:text-stone-900"><MoveDown className="w-4 h-4" /></button>
                                <button onClick={() => removeHero(i)} className="p-1.5 text-stone-400 hover:text-red-500"><X className="w-4 h-4" /></button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-2">Desktop Image (16:9)</label>
                                        <ImageUpload images={slide.image ? [slide.image] : []} onChange={urls => updateHero(i, { image: urls[0] || '' })} maxImages={1} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-2">Mobile Image (16:9, optional)</label>
                                        <ImageUpload images={slide.mobileImage ? [slide.mobileImage] : []} onChange={urls => updateHero(i, { mobileImage: urls[0] || '' })} maxImages={1} />
                                    </div>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Title</label>
                                        <input className="w-full p-2 border rounded-lg text-lg font-serif" value={slide.title} onChange={e => updateHero(i, { title: e.target.value })} />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Subtitle</label>
                                        <textarea className="w-full p-2 border rounded-lg text-sm" rows={2} value={slide.subtitle} onChange={e => updateHero(i, { subtitle: e.target.value })} />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Hero Layout</label>
                                            <select
                                                className="w-full p-2 border rounded-lg text-sm bg-white"
                                                value={slide.layout || 'showcase'}
                                                onChange={e => updateHero(i, { layout: e.target.value as 'showcase' | 'banner' })}
                                            >
                                                <option value="showcase">Centered Showcase (Best for Product Photos)</option>
                                                <option value="banner">Full-Bleed Landscape Banner (16:9)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Button Text</label>
                                            <input className="w-full p-2 border rounded-lg text-sm" value={slide.buttonText} onChange={e => updateHero(i, { buttonText: e.target.value })} />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Link URL</label>
                                            <input className="w-full p-2 border rounded-lg text-sm" value={slide.link} onChange={e => updateHero(i, { link: e.target.value })} placeholder="/shop" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                    {heroSlides.length === 0 && <div className="p-12 text-center border-2 border-dashed rounded-2xl text-stone-400">No slides added. Click Add Slide to begin.</div>}
                </div>
            </section>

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
                        onClick={() => setCommunityReviews([...communityReviews, { mediaUrl: '', mediaType: 'video', productId: '', caption: '' }])}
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
                            <button onClick={() => setCommunityReviews(communityReviews.filter((_, idx) => idx !== i))} className="absolute top-4 right-4 text-stone-400 hover:text-red-500 z-10">
                                <X className="w-4 h-4" />
                            </button>
                            <button onClick={() => {
                                const next = [...communityReviews];
                                if (i > 0) {
                                    [next[i], next[i - 1]] = [next[i - 1], next[i]];
                                    setCommunityReviews(next);
                                }
                            }} className="absolute top-4 right-10 text-stone-400 hover:text-stone-900 z-10">
                                <MoveUp className="w-4 h-4" />
                            </button>

                            <div className="space-y-4">
                                <div className="flex gap-4 mb-2">
                                    <label className="flex items-center gap-2 cursor-pointer text-sm font-bold text-stone-700">
                                        <input type="radio" checked={review.mediaType === 'video'} onChange={() => {
                                            const next = [...communityReviews];
                                            next[i].mediaType = 'video';
                                            setCommunityReviews(next);
                                        }} className="text-amber-600" /> Video
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer text-sm font-bold text-stone-700">
                                        <input type="radio" checked={review.mediaType === 'image'} onChange={() => {
                                            const next = [...communityReviews];
                                            next[i].mediaType = 'image';
                                            setCommunityReviews(next);
                                        }} className="text-amber-600" /> Image
                                    </label>
                                </div>

                                {review.mediaType === 'video' ? (
                                    <VideoUpload
                                        videoUrl={review.mediaUrl || ''}
                                        onChange={(url) => {
                                            const next = [...communityReviews];
                                            next[i].mediaUrl = url || '';
                                            setCommunityReviews(next);
                                        }}
                                    />
                                ) : (
                                    <ImageUpload
                                        images={review.mediaUrl ? [review.mediaUrl] : []}
                                        onChange={urls => {
                                            const next = [...communityReviews];
                                            next[i].mediaUrl = urls[0] || '';
                                            setCommunityReviews(next);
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
                                            const next = [...communityReviews];
                                            next[i].caption = e.target.value;
                                            setCommunityReviews(next);
                                        }}
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-stone-400 uppercase mb-1">Linked Product</label>
                                    <ProductSearchPicker
                                        mode="single"
                                        value={review.productId || ''}
                                        onSelect={(p) => {
                                            const next = [...communityReviews];
                                            next[i].productId = p.id;
                                            setCommunityReviews(next);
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
