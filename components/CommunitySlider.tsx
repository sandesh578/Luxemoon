'use client';

import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, Sparkles, VideoOff } from 'lucide-react';
import { formatCurrency } from '@/lib/currency';
import { optimizeImage } from '@/lib/image';
import { deriveCloudinaryVideoPoster } from '@/lib/upload-config';
import { useLocationContext, type ProductVariantOption } from '@/components/Providers';

const QuickAddButton = dynamic(
  () => import('@/components/QuickAddButton').then((mod) => mod.QuickAddButton),
  { ssr: false }
);

export interface CommunityReview {
  id?: string;
  title?: string | null;
  description?: string | null;
  mediaUrl: string;
  mediaType: 'video' | 'image';
  posterUrl?: string | null;
  creatorName?: string | null;
  caption?: string | null;
  productId?: string;
  isFeatured?: boolean;
  product?: {
    id: string;
    slug: string;
    name: string;
    priceInside: number;
    priceOutside?: number;
    basePriceInside?: number;
    basePriceOutside?: number;
    originalPrice?: number | null;
    stock?: number;
    variants?: ProductVariantOption[];
    discountPercent?: number;
    discountFixed?: number | null;
    discountStart?: string | null;
    discountEnd?: string | null;
    image: string;
    isAvailable?: boolean;
  };
}

function getEmbedVideoUrl(url: string): string | null {
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]+)/
  );
  if (ytMatch) {
    return `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?autoplay=0&rel=0`;
  }
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return null;
}

export function CommunityShowcaseCard({
  review,
  isActive,
  sectionInView,
  isTabVisible = true,
  prefersReducedMotion,
  onActivate,
  currencyCode,
  previewOnly = false,
}: {
  review: CommunityReview;
  isActive: boolean;
  sectionInView: boolean;
  isTabVisible?: boolean;
  prefersReducedMotion: boolean;
  onActivate: () => void;
  currencyCode: 'USD' | 'NPR';
  previewOnly?: boolean;
}) {
  const { isInsideValley } = useLocationContext();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [userPlayOverride, setUserPlayOverride] = useState<boolean | null>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [mediaError, setMediaError] = useState(false);
  const [posterError, setPosterError] = useState(false);

  const isVideo = review.mediaType === 'video';
  const embedUrl = useMemo(
    () => (isVideo && review.mediaUrl ? getEmbedVideoUrl(review.mediaUrl) : null),
    [isVideo, review.mediaUrl]
  );

  // Lazy media attachment: load stream only for active centered card or explicit play
  const shouldAttachVideoSrc = Boolean(
    isVideo && !embedUrl && !mediaError && (isActive || userPlayOverride === true)
  );

  // Strictly play ONLY the single active centered video when section + tab are visible
  const autoWantsPlay = sectionInView && isTabVisible && !prefersReducedMotion && isActive;
  const shouldPlay =
    isActive && isSectionVisiblePlayable(userPlayOverride, autoWantsPlay, sectionInView && isTabVisible);

  useEffect(() => {
    if (!isActive && userPlayOverride !== null) {
      setUserPlayOverride(null);
    }
  }, [isActive, userPlayOverride]);

  useEffect(() => {
    if (!videoRef.current || embedUrl || mediaError) return;
    if (shouldPlay && shouldAttachVideoSrc) {
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          // Respect browser autoplay policies cleanly
        });
      }
    } else {
      videoRef.current.pause();
    }
  }, [embedUrl, mediaError, shouldAttachVideoSrc, shouldPlay]);

  const togglePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isActive) {
      onActivate();
      setUserPlayOverride(true);
      return;
    }
    setUserPlayOverride((prev) => {
      const currentlyPlaying = prev !== null ? prev : autoWantsPlay;
      return !currentlyPlaying;
    });
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isActive) {
      onActivate();
      setIsMuted(false);
      setUserPlayOverride(true);
      return;
    }
    setIsMuted((prev) => !prev);
  };

  const resolvedPoster = useMemo(() => {
    if (review.posterUrl) return optimizeImage(review.posterUrl);
    const derived = deriveCloudinaryVideoPoster(review.mediaUrl);
    if (derived) return derived;
    if (review.product?.image) return optimizeImage(review.product.image);
    return '/products/combo.png';
  }, [review.posterUrl, review.mediaUrl, review.product?.image]);

  const productFallbackImage = useMemo(
    () => (review.product?.image ? optimizeImage(review.product.image) : '/products/combo.png'),
    [review.product?.image]
  );

  const fallbackImage = !posterError ? resolvedPoster : productFallbackImage;
  const badgeText = review.creatorName
    ? review.creatorName
    : review.caption || review.title || null;

  const displayPrice = review.product
    ? isInsideValley
      ? review.product.priceInside
      : review.product.priceOutside ?? review.product.priceInside
    : 0;

  return (
    <article
      onClick={onActivate}
      className={`group relative flex flex-col w-[252px] sm:w-[288px] lg:w-[320px] rounded-[20px] overflow-hidden select-none cursor-pointer origin-center transition-all duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)] opacity-100 ${
        isActive
          ? 'scale-100 z-20 ring-2 ring-[#C68A3C]/90 shadow-[0_24px_56px_-18px_rgba(46,31,21,0.36)] bg-[#F8F1EA]'
          : 'scale-[0.86] sm:scale-[0.88] hover:scale-[0.90] z-10 ring-1 ring-stone-200/85 shadow-sm bg-[#FBF7F1]'
      }`}
    >
      {/* Fixed 9:16 Portrait Media Container — consistent height, zero bottom clipping */}
      <div
        onClick={isVideo && !embedUrl && isActive && !mediaError ? togglePlay : undefined}
        className="relative w-full aspect-[9/16] overflow-hidden bg-stone-900"
      >
        <Image
          src={isVideo ? fallbackImage : optimizeImage(review.mediaUrl || fallbackImage)}
          alt={review.title || review.caption || review.product?.name || 'Luxe Moon Community'}
          fill
          quality={isActive ? 85 : 75}
          sizes="(max-width: 640px) 252px, 320px"
          onError={() => setPosterError(true)}
          className={`object-cover object-center transition-transform duration-500 ${
            !isVideo && isActive ? 'group-hover:scale-105' : ''
          }`}
        />

        {isVideo && !mediaError && (
          embedUrl ? (
            <iframe
              src={embedUrl}
              className="relative z-10 w-full h-full border-0"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              loading="lazy"
              title={review.title || review.caption || review.product?.name || 'Community video'}
            />
          ) : (
            <>
              <video
                ref={videoRef}
                src={shouldAttachVideoSrc ? review.mediaUrl : undefined}
                poster={fallbackImage}
                onError={() => setMediaError(true)}
                onCanPlay={() => {
                  if (shouldPlay && videoRef.current?.paused) {
                    videoRef.current.play().catch(() => {});
                  }
                }}
                className="relative z-10 w-full h-full object-cover"
                preload={isActive ? 'metadata' : 'none'}
                loop
                muted={isMuted}
                playsInline
              />
              {/* 44px touch-friendly top-right Mute & Play/Pause controls */}
              <div
                className={`absolute top-2.5 right-2.5 z-30 flex flex-col gap-1 transition-opacity duration-200 ${
                  isActive ? 'opacity-100' : 'opacity-80 group-hover:opacity-100'
                }`}
              >
                <button
                  type="button"
                  aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                  title={isMuted ? 'Enable sound' : 'Mute sound'}
                  onClick={toggleMute}
                  className="w-11 h-11 rounded-full flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
                >
                  <span
                    className={`w-8 h-8 rounded-full backdrop-blur-md border flex items-center justify-center shadow-md transition-colors ${
                      isMuted
                        ? 'bg-[#2E1F15]/75 hover:bg-[#2E1F15] text-white border-white/25'
                        : 'bg-[#C68A3C] hover:bg-[#B2772D] text-white border-amber-200/50'
                    }`}
                  >
                    {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={shouldPlay ? 'Pause video' : 'Play video'}
                  title={shouldPlay ? 'Pause video' : 'Play video'}
                  onClick={togglePlay}
                  className="w-11 h-11 rounded-full flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
                >
                  <span className="w-8 h-8 rounded-full bg-[#2E1F15]/75 hover:bg-[#2E1F15] backdrop-blur-md text-white border border-white/25 flex items-center justify-center shadow-md transition-colors">
                    {shouldPlay ? (
                      <Pause className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    )}
                  </span>
                </button>
              </div>
              {isActive && !shouldPlay && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                  <span className="w-12 h-12 rounded-full bg-[#2E1F15]/75 backdrop-blur-md text-white border border-white/30 flex items-center justify-center shadow-xl">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </span>
                </div>
              )}
            </>
          )
        )}

        {isVideo && mediaError && (
          <div className="absolute inset-0 z-20 bg-stone-950/55 flex flex-col items-center justify-center text-white/90 px-4 text-center gap-1.5">
            <VideoOff className="w-5 h-5 text-amber-300" />
            <span className="text-[11px] font-medium">Preview unavailable</span>
          </div>
        )}

        {badgeText && (
          <div className="absolute bottom-3 left-3 right-3 z-20 pointer-events-none">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-950/75 backdrop-blur-md text-white text-[10px] font-semibold tracking-wide border border-white/15 max-w-full truncate">
              <Sparkles className="w-2.5 h-2.5 text-[#E6AD6E] shrink-0" />
              <span className="truncate">{badgeText}</span>
            </span>
          </div>
        )}
      </div>

      {/* Fixed-Height Footer Bar: Name + Price always shown; active centered card exposes Add to Cart */}
      <div className="w-full min-h-[122px] px-3.5 py-3 flex flex-col justify-between gap-2.5 border-t border-stone-200/70">
        {review.product ? (
          <>
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href={previewOnly ? '#' : `/products/${review.product.slug}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (previewOnly) e.preventDefault();
                }}
                className="relative w-11 h-12 shrink-0 rounded-lg overflow-hidden bg-white border border-stone-200/80 p-0.5"
              >
                <Image
                  src={optimizeImage(review.product.image) || '/products/combo.png'}
                  alt={review.product.name}
                  fill
                  sizes="44px"
                  className="object-contain"
                />
              </Link>
              <div className="flex-1 min-w-0">
                <Link
                  href={previewOnly ? '#' : `/products/${review.product.slug}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (previewOnly) e.preventDefault();
                  }}
                  className="block group/title rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
                >
                  <h3 className="text-[12.5px] font-medium text-[#2E1F15] line-clamp-2 group-hover/title:text-amber-800 transition-colors leading-snug min-h-[2.15rem]">
                    {review.product.name}
                  </h3>
                </Link>
                <p className="text-xs text-[#2E1F15] font-bold mt-0.5 tracking-tight">
                  {formatCurrency(displayPrice, currencyCode)}
                </p>
              </div>
            </div>

            <div onClick={(e) => e.stopPropagation()}>
              <QuickAddButton
                product={review.product}
                disabled={previewOnly || review.product.isAvailable === false}
                label={
                  review.product.variants && review.product.variants.length > 0
                    ? 'Select option'
                    : 'Add to cart'
                }
                showIcon={false}
                className={`w-full py-2.5 rounded-full text-xs font-semibold tracking-wide transition-all border active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${
                  isActive
                    ? 'bg-[#2E1F15] text-[#FDFCFB] border-[#2E1F15] hover:bg-[#4A3222] shadow-xs'
                    : 'bg-white text-[#2E1F15] border-[#2E1F15]/30 hover:bg-[#2E1F15] hover:text-[#FDFCFB] hover:border-[#2E1F15]'
                }`}
              />
            </div>
          </>
        ) : (
          <div className="space-y-2.5 flex flex-col justify-between flex-1">
            <p className="text-xs font-semibold text-[#2E1F15] line-clamp-2 min-h-[2.15rem]">
              {review.title || review.caption || 'Luxe Moon Nano Botox 4-in-1 Routine'}
            </p>
            <Link
              href={previewOnly ? '#' : '/shop'}
              onClick={(e) => {
                e.stopPropagation();
                if (previewOnly) e.preventDefault();
              }}
              className="block w-full text-center py-2.5 rounded-full text-xs font-semibold border border-[#2E1F15] text-[#2E1F15] hover:bg-[#2E1F15] hover:text-white transition-all bg-white"
            >
              Shop Routine
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}

function isSectionVisiblePlayable(
  override: boolean | null,
  autoPlay: boolean,
  canPlayInPage: boolean
): boolean {
  if (!canPlayInPage) return false;
  return override !== null ? override : autoPlay;
}

const MemoizedCommunityVideoCard = React.memo(CommunityShowcaseCard);

export function CommunitySlider({
  reviews,
  currencyCode,
  sectionTitle,
  sectionSubtitle,
  eyebrow,
}: {
  reviews: CommunityReview[];
  currencyCode: 'USD' | 'NPR';
  sectionTitle?: string | null;
  sectionSubtitle?: string | null;
  eyebrow?: string | null;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  const [sectionInView, setSectionInView] = useState(false);
  const [isTabVisible, setIsTabVisible] = useState(true);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const normalizedReviews = useMemo(
    () =>
      (reviews || [])
        .filter(Boolean)
        .map((review) => ({
          ...review,
          product: review.product
            ? {
                ...review.product,
                id: (review as any).productId || (review.product as any).id,
              }
            : undefined,
        })),
    [reviews]
  );

  const defaultCenter =
    normalizedReviews.length >= 3 ? Math.floor(normalizedReviews.length / 2) : 0;
  const [activeIndex, setActiveIndex] = useState(defaultCenter);

  useEffect(() => {
    setActiveIndex(normalizedReviews.length >= 3 ? Math.floor(normalizedReviews.length / 2) : 0);
  }, [normalizedReviews.length]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setPrefersReducedMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const onVisibility = () => setIsTabVisible(document.visibilityState !== 'hidden');
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Section-level IntersectionObserver pauses active video when leaving viewport
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        setSectionInView(entries.some((e) => e.isIntersecting));
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const programmaticScrollUntilRef = useRef<number>(0);
  const scrollIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollCardToCenter = useCallback(
    (idx: number, instant = false) => {
      const track = scrollRef.current;
      if (!track) return;
      const card = track.querySelector(`[data-index="${idx}"]`) as HTMLElement | null;
      if (!card) return;
      const trackRect = track.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const targetLeft =
        track.scrollLeft + (cardRect.left - trackRect.left) - (trackRect.width - cardRect.width) / 2;
      programmaticScrollUntilRef.current = Date.now() + (instant ? 80 : 450);
      track.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: instant || prefersReducedMotion ? 'auto' : 'smooth',
      });
    },
    [prefersReducedMotion]
  );

  // Center active spotlight cleanly on mount and viewport resize
  useEffect(() => {
    scrollCardToCenter(defaultCenter, true);
  }, [defaultCenter, scrollCardToCenter]);

  useEffect(() => {
    const track = scrollRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    let prevWidth = track.clientWidth;
    const ro = new ResizeObserver(() => {
      if (track.clientWidth !== prevWidth) {
        prevWidth = track.clientWidth;
        scrollCardToCenter(activeIndex, true);
      }
    });
    ro.observe(track);
    return () => {
      ro.disconnect();
      if (scrollIdleTimerRef.current) clearTimeout(scrollIdleTimerRef.current);
    };
  }, [activeIndex, scrollCardToCenter]);

  const handleTrackScroll = useCallback(() => {
    if (Date.now() < programmaticScrollUntilRef.current) return;
    if (scrollIdleTimerRef.current) clearTimeout(scrollIdleTimerRef.current);
    scrollIdleTimerRef.current = setTimeout(() => {
      const track = scrollRef.current;
      if (!track || dragStateRef.current.active) return;
      const trackRect = track.getBoundingClientRect();
      const trackCenterX = trackRect.left + trackRect.width / 2;
      let nearestIdx = activeIndex;
      let minDist = Number.POSITIVE_INFINITY;
      track.querySelectorAll('[data-index]').forEach((node) => {
        const el = node as HTMLElement;
        const idx = Number(el.dataset.index);
        if (!Number.isFinite(idx)) return;
        const rect = el.getBoundingClientRect();
        const cardCenterX = rect.left + rect.width / 2;
        const dist = Math.abs(cardCenterX - trackCenterX);
        if (dist < minDist) {
          minDist = dist;
          nearestIdx = idx;
        }
      });
      if (nearestIdx !== activeIndex) {
        setActiveIndex(nearestIdx);
      }
    }, 110);
  }, [activeIndex]);

  const activateCard = useCallback(
    (idx: number) => {
      if (dragStateRef.current.moved) {
        dragStateRef.current.moved = false;
        return;
      }
      const wrapped =
        ((idx % normalizedReviews.length) + normalizedReviews.length) % normalizedReviews.length;
      setActiveIndex(wrapped);
      scrollCardToCenter(wrapped, false);
    },
    [normalizedReviews.length, scrollCardToCenter]
  );

  const stepCarousel = useCallback(
    (dir: -1 | 1) => {
      if (normalizedReviews.length <= 1) return;
      const next =
        ((activeIndex + dir) % normalizedReviews.length + normalizedReviews.length) %
        normalizedReviews.length;
      setActiveIndex(next);
      scrollCardToCenter(next, false);
    },
    [activeIndex, normalizedReviews.length, scrollCardToCenter]
  );

  // Desktop drag-to-scroll without hijacking button clicks
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!scrollRef.current || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    dragStateRef.current = {
      active: true,
      startX: e.pageX,
      scrollLeft: scrollRef.current.scrollLeft,
      moved: false,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || !scrollRef.current) return;
    const dx = e.pageX - state.startX;
    if (Math.abs(dx) > 6) {
      state.moved = true;
    }
    scrollRef.current.scrollLeft = state.scrollLeft - dx;
  };

  const endMouseDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 50);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (normalizedReviews.length <= 1) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepCarousel(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepCarousel(1);
    }
  };

  if (!normalizedReviews.length) return null;

  return (
    <section
      id="community-showcase"
      ref={sectionRef}
      role="region"
      aria-roledescription="carousel"
      aria-label="Community Video Showcase"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="w-full relative bg-[#FDFCFB] lm-section-top pb-10 md:pb-12 overflow-hidden border-y border-stone-200/60 scroll-anchor focus:outline-none"
      style={{ isolation: 'isolate' }}
    >
      <div className="lm-container text-center mb-[var(--space-heading)] relative z-20 space-y-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#A8611E]">
          {eyebrow || 'Community Showcase'}
        </span>
        <h2 className="text-3xl md:text-[40px] font-normal text-[#2E1F15] tracking-tight font-serif leading-tight">
          {sectionTitle || 'Real People. Real Routines. Real Results.'}
        </h2>
        <p className="text-[#5C3A21]/80 text-sm md:text-base max-w-xl mx-auto font-light">
          {sectionSubtitle || 'Discover how our community enjoys their favourite Luxe Moon products.'}
        </p>
      </div>

      <div className="relative max-w-[1440px] mx-auto">
        {normalizedReviews.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous community story"
              onClick={() => stepCarousel(-1)}
              className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/95 text-[#2E1F15] shadow-lg border border-stone-200 hover:border-[#C68A3C] md:hover:bg-[#2E1F15] md:hover:text-white transition-all absolute left-2 sm:left-4 md:left-6 top-[38%] sm:top-[40%] z-30 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Next community story"
              onClick={() => stepCarousel(1)}
              className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/95 text-[#2E1F15] shadow-lg border border-stone-200 hover:border-[#C68A3C] md:hover:bg-[#2E1F15] md:hover:text-white transition-all absolute right-2 sm:right-4 md:right-6 top-[38%] sm:top-[40%] z-30 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        <div
          ref={scrollRef}
          onScroll={handleTrackScroll}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={endMouseDrag}
          onMouseLeave={endMouseDrag}
          className={`flex items-center py-5 sm:py-7 px-[max(24px,calc(50%-126px))] sm:px-[max(40px,calc(50%-144px))] lg:px-[max(48px,calc(50%-160px))] gap-0.5 sm:gap-2 no-scrollbar w-full overflow-x-auto relative z-10 snap-x snap-mandatory ${
            isDragging ? 'cursor-grabbing select-none' : 'cursor-grab'
          }`}
          style={{ scrollBehavior: prefersReducedMotion ? 'auto' : 'smooth' }}
        >
          {normalizedReviews.map((review, i) => (
            <div
              key={review.id || `${review.mediaUrl}-${i}`}
              data-index={i}
              data-card
              className="snap-center shrink-0"
            >
              <MemoizedCommunityVideoCard
                review={review}
                isActive={activeIndex === i}
                sectionInView={sectionInView}
                isTabVisible={isTabVisible}
                prefersReducedMotion={prefersReducedMotion}
                onActivate={() => activateCard(i)}
                currencyCode={currencyCode}
              />
            </div>
          ))}
        </div>

        {normalizedReviews.length > 1 && (
          <div className="flex justify-center items-center gap-1.5 mt-1" aria-label="Community story indicator">
            {normalizedReviews.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Focus story ${i + 1}`}
                aria-current={i === activeIndex ? 'true' : undefined}
                onClick={() => activateCard(i)}
                className="py-2 px-0.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
              >
                <span
                  className={`block rounded-full transition-all duration-300 ${
                    i === activeIndex ? 'w-6 h-1 bg-[#C68A3C]' : 'w-2.5 h-1 bg-stone-300 hover:bg-stone-500'
                  }`}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
