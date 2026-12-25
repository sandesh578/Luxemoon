'use client';

import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, Sparkles } from 'lucide-react';
import { formatCurrency } from '@/lib/currency';
import { optimizeImage } from '@/lib/image';

const QuickAddButton = dynamic(
  () => import('@/components/QuickAddButton').then((mod) => mod.QuickAddButton),
  { ssr: false }
);

export interface CommunityReview {
  mediaUrl: string;
  mediaType: 'video' | 'image';
  productId?: string;
  caption?: string;
  product?: {
    id: string;
    slug: string;
    name: string;
    priceInside: number;
    priceOutside?: number;
    originalPrice?: number | null;
    image: string;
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

function CommunityVideoCard({
  review,
  isActive,
  onActivate,
  currencyCode,
}: {
  review: CommunityReview;
  isActive: boolean;
  onActivate: () => void;
  currencyCode: 'USD' | 'NPR';
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);

  const isVideo = review.mediaType === 'video';
  const embedUrl = useMemo(
    () => (isVideo && review.mediaUrl ? getEmbedVideoUrl(review.mediaUrl) : null),
    [isVideo, review.mediaUrl]
  );

  useEffect(() => {
    if (!videoRef.current || embedUrl) return;
    const shouldPlay = (isActive || isHovered) && !isPaused;
    if (shouldPlay) {
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          // Ignore autoplay restriction silently
        });
      }
    } else {
      videoRef.current.pause();
    }
  }, [embedUrl, isActive, isHovered, isPaused]);

  const togglePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsPaused((prev) => !prev);
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsMuted((prev) => !prev);
  };

  const mediaSrc = review.mediaUrl || review.product?.image || '/products/combo.png';

  return (
    <article
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onActivate}
      className={`group relative flex flex-col justify-end shrink-0 snap-center cursor-pointer select-none transition-all duration-500 ${
        isActive
          ? 'w-[258px] sm:w-[272px] md:w-[278px]'
          : 'w-[228px] sm:w-[238px] md:w-[242px]'
      }`}
    >
      {/* Portrait Video / Media Frame — Active Center rises cleanly without CSS transform overlap */}
      <div
        className={`relative w-full rounded-t-2xl overflow-hidden bg-stone-900 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isActive
            ? 'h-[404px] sm:h-[430px] md:h-[448px] shadow-[0_24px_60px_rgba(28,25,23,0.22)] ring-1 ring-amber-500/35 z-20'
            : 'h-[346px] sm:h-[368px] md:h-[382px] mt-8 sm:mt-10 md:mt-[66px] shadow-md ring-1 ring-stone-200/70 opacity-95 hover:opacity-100 z-10'
        }`}
      >
        {isVideo ? (
          embedUrl ? (
            <iframe
              src={embedUrl}
              className="w-full h-full border-0"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              title={review.caption || review.product?.name || 'Community video'}
            />
          ) : (
            <>
              <video
                ref={videoRef}
                src={review.mediaUrl || ''}
                className="w-full h-full object-cover"
                preload="metadata"
                loop
                muted={isMuted}
                playsInline
                crossOrigin="anonymous"
              />
              {/* Stacked Top-Right Mute & Play Controls */}
              <div
                className={`absolute top-3.5 right-3.5 z-30 flex flex-col gap-2 transition-opacity duration-300 ${
                  isActive || isHovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <button
                  type="button"
                  aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                  onClick={toggleMute}
                  className="w-8 h-8 rounded-full bg-stone-950/60 hover:bg-stone-950/85 backdrop-blur-md text-white border border-white/15 flex items-center justify-center shadow-md transition-transform active:scale-95"
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  aria-label={isPaused ? 'Play video' : 'Pause video'}
                  onClick={togglePlay}
                  className="w-8 h-8 rounded-full bg-stone-950/60 hover:bg-stone-950/85 backdrop-blur-md text-white border border-white/15 flex items-center justify-center shadow-md transition-transform active:scale-95"
                >
                  {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5 fill-current" />}
                </button>
              </div>
            </>
          )
        ) : (
          <>
            <Image
              src={optimizeImage(mediaSrc)}
              alt={review.caption || review.product?.name || 'Luxe Moon Community'}
              fill
              quality={75}
              sizes="(max-width: 640px) 248px, 274px"
              className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />
          </>
        )}

        {review.caption && (
          <div className="absolute bottom-3 left-3 right-3 z-20 pointer-events-none">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-950/65 backdrop-blur-md text-white text-[10px] font-semibold tracking-wide border border-white/15">
              <Sparkles className="w-2.5 h-2.5 text-amber-300" />
              {review.caption}
            </span>
          </div>
        )}
      </div>

      {/* Warm Luxe Moon Product Card Footer — Cleanly Aligned Across All Cards */}
      <div
        className={`w-full rounded-b-2xl border border-t-0 px-3.5 py-3.5 space-y-3 transition-colors duration-300 ${
          isActive
            ? 'bg-[#F8F1EA] border-amber-300/60 shadow-lg'
            : 'bg-[#FBF7F3] border-stone-200/80 shadow-sm'
        }`}
      >
        {review.product ? (
          <>
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href={`/products/${review.product.slug}`}
                onClick={(e) => e.stopPropagation()}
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
                  href={`/products/${review.product.slug}`}
                  onClick={(e) => e.stopPropagation()}
                  className="block group/title"
                >
                  <h3 className="text-[12.5px] font-medium text-stone-900 line-clamp-2 group-hover/title:text-amber-800 transition-colors leading-snug min-h-[2.15rem]">
                    {review.product.name}
                  </h3>
                </Link>
                <p className="text-xs text-stone-900 font-bold mt-0.5 tracking-tight">
                  {formatCurrency(review.product.priceInside, currencyCode)}
                </p>
              </div>
            </div>

            <div onClick={(e) => e.stopPropagation()}>
              <QuickAddButton
                product={{
                  ...(review.product as any),
                  priceOutside: review.product.priceOutside ?? review.product.priceInside,
                }}
                label="Add to cart"
                showIcon={false}
                className={`w-full py-2.5 rounded-full text-xs font-semibold tracking-wide transition-all border active:scale-[0.98] ${
                  isActive
                    ? 'bg-stone-900 text-white border-stone-900 hover:bg-amber-800 hover:border-amber-800'
                    : 'bg-white text-stone-900 border-stone-900/80 hover:bg-stone-900 hover:text-white'
                }`}
              />
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-stone-800 line-clamp-2">
              {review.caption || 'Luxe Moon Nano Botox 4-in-1 Routine'}
            </p>
            <Link
              href="/shop"
              onClick={(e) => e.stopPropagation()}
              className="block w-full text-center py-2.5 rounded-full text-xs font-semibold border border-stone-900 text-stone-900 hover:bg-stone-900 hover:text-white transition-all bg-white"
            >
              Shop Routine
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}

const MemoizedCommunityVideoCard = React.memo(CommunityVideoCard);

export function CommunitySlider({
  reviews,
  currencyCode,
}: {
  reviews: CommunityReview[];
  currencyCode: 'USD' | 'NPR';
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(0);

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

  // Start highlighted in the middle when 3+ cards exist so it forms the symmetric centerpiece
  const defaultCenter = normalizedReviews.length >= 3 ? Math.floor(normalizedReviews.length / 2) : 0;
  const [activeIndex, setActiveIndex] = useState(defaultCenter);

  useEffect(() => {
    setActiveIndex(normalizedReviews.length >= 3 ? Math.floor(normalizedReviews.length / 2) : 0);
  }, [normalizedReviews.length]);

  const CARD_WIDTH = isMobile ? 236 : 250;
  const GAP = isMobile ? 16 : 20;

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      setViewportWidth(window.innerWidth);
    };
    handleResize();
    let resizeTimer: ReturnType<typeof setTimeout>;
    const throttledResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(handleResize, 150);
    };
    window.addEventListener('resize', throttledResize);
    return () => {
      window.removeEventListener('resize', throttledResize);
      clearTimeout(resizeTimer);
    };
  }, []);

  const shouldCenterGroup = useMemo(() => {
    if (!viewportWidth) return true;
    const totalContentWidth =
      normalizedReviews.length * CARD_WIDTH + Math.max(0, normalizedReviews.length - 1) * GAP + 36;
    return totalContentWidth <= viewportWidth - 48;
  }, [normalizedReviews.length, CARD_WIDTH, GAP, viewportWidth]);

  // Keep desktop centered on the default spotlight card when horizontally scrollable, without leaving blank left gaps
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || shouldCenterGroup) return;
    const centerTarget = el.querySelector(`[data-index="${defaultCenter}"]`) as HTMLElement | null;
    if (centerTarget) {
      el.scrollLeft = Math.max(
        0,
        centerTarget.offsetLeft - (el.clientWidth - centerTarget.clientWidth) / 2
      );
    }
  }, [defaultCenter, shouldCenterGroup, viewportWidth]);

  const centerCard = useCallback((idx: number) => {
    setActiveIndex(idx);
    const el = scrollRef.current?.querySelector(`[data-index="${idx}"]`) as HTMLElement | null;
    if (el && !shouldCenterGroup) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [shouldCenterGroup]);

  const updateScrollButtons = useCallback(() => {
    if (!scrollRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
    setCanScrollLeft(scrollLeft > 16);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 16);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.addEventListener('scroll', updateScrollButtons, { passive: true });
      updateScrollButtons();
    }
    return () => el?.removeEventListener('scroll', updateScrollButtons);
  }, [updateScrollButtons, normalizedReviews.length]);

  useEffect(() => {
    if (!scrollRef.current || shouldCenterGroup || !isMobile) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const nextIndex = Number((entry.target as HTMLElement).dataset.index);
            setActiveIndex((prev) => (prev === nextIndex ? prev : nextIndex));
          }
        });
      },
      {
        root: scrollRef.current,
        rootMargin: '0px -45% 0px -45%',
        threshold: 0,
      }
    );

    scrollRef.current.querySelectorAll('[data-card]').forEach((c) => observer.observe(c));
    return () => observer.disconnect();
  }, [isMobile, normalizedReviews, shouldCenterGroup]);

  const scroll = (dir: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const step = CARD_WIDTH + GAP;
    scrollRef.current.scrollBy({ left: dir === 'left' ? -step : step, behavior: 'smooth' });
  };

  if (!normalizedReviews.length) return null;

  return (
    <section
      aria-label="Loved by the Community"
      className="w-full relative bg-[#FDFCFB] py-16 md:py-24 overflow-hidden border-y border-stone-200/60 scroll-mt-24"
      style={{ isolation: 'isolate' }}
    >
      <div className="max-w-7xl mx-auto px-6 text-center mb-10 md:mb-14 relative z-20 space-y-2.5">
        <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-700">
          Real Nepal Routines
        </span>
        <h2 className="text-3xl md:text-[42px] font-normal text-stone-900 tracking-tight font-serif leading-tight">
          Loved by the Community
        </h2>
        <p className="text-stone-500 text-sm md:text-base max-w-xl mx-auto font-light">
          Watch how our community uses Nano Botox 4-in-1 for smoother, shinier hair and tap below to shop each formula.
        </p>
      </div>

      <div className="relative max-w-[1440px] mx-auto">
        {!shouldCenterGroup && (
          <div className="hidden md:block absolute inset-y-0 left-0 right-0 px-4 pointer-events-none z-30">
            <button
              type="button"
              aria-label="Scroll community stories left"
              onClick={() => scroll('left')}
              className={`absolute left-3 top-[42%] w-11 h-11 rounded-full bg-white/95 shadow-lg flex items-center justify-center hover:bg-stone-50 transition-all pointer-events-auto border border-stone-200 ${
                !canScrollLeft ? 'opacity-0 invisible' : 'opacity-100 visible'
              }`}
            >
              <ChevronLeft className="w-5 h-5 text-stone-800" />
            </button>
            <button
              type="button"
              aria-label="Scroll community stories right"
              onClick={() => scroll('right')}
              className={`absolute right-3 top-[42%] w-11 h-11 rounded-full bg-white/95 shadow-lg flex items-center justify-center hover:bg-stone-50 transition-all pointer-events-auto border border-stone-200 ${
                !canScrollRight ? 'opacity-0 invisible' : 'opacity-100 visible'
              }`}
            >
              <ChevronRight className="w-5 h-5 text-stone-800" />
            </button>
          </div>
        )}

        <div
          ref={scrollRef}
          className={`flex items-end pb-6 px-5 md:px-10 no-scrollbar w-full overflow-x-auto relative z-10 snap-x snap-mandatory scroll-smooth ${
            shouldCenterGroup ? 'justify-center' : 'justify-start'
          }`}
          style={{
            gap: `${GAP}px`,
          }}
        >
          {normalizedReviews.map((review, i) => (
            <div key={`${review.mediaUrl}-${i}`} data-index={i} data-card className="snap-center shrink-0">
              <MemoizedCommunityVideoCard
                review={review}
                isActive={activeIndex === i}
                onActivate={() => centerCard(i)}
                currencyCode={currencyCode}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
