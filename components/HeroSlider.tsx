'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { sanitizeExternalHref } from '@/lib/security';
import { optimizeImage } from '@/lib/image';
import type { HeroFocalPoint, HeroSlideConfig } from '@/lib/homepage-sections';

const OBJECT_POSITION_CLASS: Record<HeroFocalPoint, string> = {
  center: 'object-top md:object-[78%_center] lg:object-center',
  top: 'object-top',
  bottom: 'object-bottom',
  left: 'object-left',
  right: 'object-right',
};

export const HeroSlider = ({
  slides,
  autoplayMs = 6500,
}: {
  slides: HeroSlideConfig[];
  autoplayMs?: number;
}) => {
  const slideCount = slides?.length || 0;
  const [current, setCurrent] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    if (current >= slideCount && slideCount > 0) {
      setCurrent(0);
    }
  }, [current, slideCount]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setPrefersReducedMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  const goToSlide = useCallback(
    (index: number) => {
      if (slideCount <= 1) return;
      const wrapped = ((index % slideCount) + slideCount) % slideCount;
      setCurrent(wrapped);
    },
    [slideCount]
  );

  useEffect(() => {
    if (slideCount <= 1 || isPaused || prefersReducedMotion || autoplayMs <= 0) {
      return;
    }
    const intervalMs = Math.max(2500, autoplayMs);
    const id = setInterval(() => {
      setCurrent((prev) => (prev + 1) % slideCount);
    }, intervalMs);
    return () => clearInterval(id);
  }, [slideCount, isPaused, prefersReducedMotion, autoplayMs]);

  if (!slides || slideCount === 0) return null;

  const activeSlide = slides[current] || slides[0];
  const isLightTheme = activeSlide?.theme === 'light';

  const handleTouchStart = (e: React.TouchEvent) => {
    if (slideCount <= 1) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchStartY.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (slideCount <= 1 || touchStartX.current === null || touchStartY.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const endY = e.changedTouches[0]?.clientY ?? touchStartY.current;
    const dx = endX - touchStartX.current;
    const dy = endY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      goToSlide(dx < 0 ? current + 1 : current - 1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (slideCount <= 1) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToSlide(current - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToSlide(current + 1);
    }
  };

  const fallbackSrc =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  return (
    <section
      id="hero-slider"
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured Luxe Moon Campaign Slider"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative w-full h-[520px] sm:h-[540px] md:h-[560px] lg:h-[clamp(540px,72vh,680px)] overflow-hidden bg-[#2E1F15] focus:outline-none"
    >
      <div className="relative w-full h-full grid">
        {slides.map((slide, index) => {
          const isActive = index === current;
          const isFirst = index === 0;
          const slideLight = slide.theme === 'light';
          const isVideoSlide = slide.mediaType === 'video' && Boolean(slide.videoUrl);
          const desktopSrc = optimizeImage(slide.image || slide.posterUrl || slide.mobileImage) || fallbackSrc;
          const mobileSrc = optimizeImage(slide.mobileImage || slide.posterUrl || slide.image) || fallbackSrc;
          const hasSeparateMobile = Boolean(slide.mobileImage && slide.mobileImage !== slide.image);
          const HeadingTag = isFirst ? 'h1' : 'h2';
          const alignRight = slide.mediaPosition === 'left';
          const primaryHref = sanitizeExternalHref(slide.link) || '/shop';
          const secondaryHref = sanitizeExternalHref(slide.secondaryHref) || '/shop';
          const posClass = OBJECT_POSITION_CLASS[slide.focalPoint || 'center'];

          return (
            <div
              key={`${slide.title}-${index}`}
              aria-hidden={!isActive}
              aria-roledescription="slide"
              aria-label={`Slide ${index + 1} of ${slideCount}${slide.title ? `: ${slide.title}` : ''}`}
              className={`col-start-1 row-start-1 relative w-full h-full flex items-end pb-11 md:pb-0 md:items-center transition-all duration-500 ease-[cubic-bezier(0.22,0.61,0.36,1)] ${
                isActive
                  ? 'opacity-100 scale-100 z-10 pointer-events-auto'
                  : 'opacity-0 scale-[1.015] z-0 pointer-events-none'
              }`}
            >
              {/* Complete Full-Bleed Background Media Covering Entire Hero Below Header */}
              {isVideoSlide && slide.videoUrl ? (
                <>
                  <Image
                    src={mobileSrc}
                    alt={slide.title || 'Luxe Moon Campaign'}
                    fill
                    quality={isFirst ? 85 : 75}
                    priority={isFirst}
                    loading={isFirst ? 'eager' : 'lazy'}
                    sizes="100vw"
                    fetchPriority={isFirst ? 'high' : 'auto'}
                    className={`object-cover ${posClass} md:hidden`}
                  />
                  <video
                    src={slide.videoUrl}
                    poster={desktopSrc !== fallbackSrc ? desktopSrc : undefined}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload={isFirst ? 'metadata' : 'none'}
                    className={`hidden md:block absolute inset-0 w-full h-full object-cover ${posClass}`}
                  />
                </>
              ) : hasSeparateMobile ? (
                <>
                  <Image
                    src={mobileSrc}
                    alt={slide.title || 'Luxe Moon Campaign'}
                    fill
                    quality={isFirst ? 85 : 75}
                    priority={false}
                    loading={isFirst ? 'eager' : 'lazy'}
                    sizes="100vw"
                    fetchPriority={isFirst ? 'high' : 'auto'}
                    className={`object-cover ${posClass} md:hidden`}
                  />
                  <Image
                    src={desktopSrc}
                    alt={slide.title || 'Luxe Moon Campaign'}
                    fill
                    quality={isFirst ? 85 : 75}
                    priority={isFirst}
                    loading={isFirst ? 'eager' : 'lazy'}
                    sizes="100vw"
                    fetchPriority={isFirst ? 'high' : 'auto'}
                    className={`object-cover ${posClass} hidden md:block`}
                  />
                </>
              ) : (
                <Image
                  src={desktopSrc}
                  alt={slide.title || 'Luxe Moon Campaign'}
                  fill
                  quality={isFirst ? 85 : 75}
                  priority={isFirst}
                  loading={isFirst ? 'eager' : 'lazy'}
                  sizes="100vw"
                  fetchPriority={isFirst ? 'high' : 'auto'}
                  className={`object-cover ${posClass}`}
                />
              )}

              {/* Optional Localized Contrast Feather Only When Explicitly Enabled (Never dims/fades clear hero photography by default) */}
              {slide.textBackdrop === 'soft' && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute ${
                    alignRight
                      ? 'inset-x-0 bottom-0 h-[44%] md:inset-y-0 md:left-auto md:right-0 md:h-full md:w-[46%]'
                      : 'inset-x-0 bottom-0 h-[44%] md:inset-y-0 md:left-0 md:h-full md:w-[46%]'
                  } ${
                    slideLight
                      ? alignRight
                        ? 'bg-gradient-to-t from-[#FBF7F1]/75 via-[#FBF7F1]/25 to-transparent md:bg-gradient-to-l md:from-[#FBF7F1]/72 md:via-[#FBF7F1]/20 md:to-transparent'
                        : 'bg-gradient-to-t from-[#FBF7F1]/75 via-[#FBF7F1]/25 to-transparent md:bg-gradient-to-r md:from-[#FBF7F1]/72 md:via-[#FBF7F1]/20 md:to-transparent'
                      : alignRight
                        ? 'bg-gradient-to-t from-[#1C120C]/70 via-[#1C120C]/25 to-transparent md:bg-gradient-to-l md:from-[#1C120C]/65 md:via-[#1C120C]/20 md:to-transparent'
                        : 'bg-gradient-to-t from-[#1C120C]/70 via-[#1C120C]/25 to-transparent md:bg-gradient-to-r md:from-[#1C120C]/65 md:via-[#1C120C]/20 md:to-transparent'
                  }`}
                />
              )}

              {/* Campaign Copy & Primary BUY NOW CTA Centered on Mobile, Directional Editorial on Tablet/Desktop */}
              <div className="relative z-10 lm-container px-6 sm:px-14 md:px-20">
                <div
                  className={`max-w-xl mx-auto md:mx-0 transition-all duration-500 ease-[cubic-bezier(0.22,0.61,0.36,1)] ${
                    isActive ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
                  } text-center ${alignRight ? 'md:ml-auto md:text-right' : 'md:mr-auto md:text-left'} space-y-2.5 sm:space-y-4`}
                >
                  {slide.eyebrow && (
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-full border text-[10px] sm:text-xs font-bold tracking-[0.2em] uppercase ${
                        slideLight
                          ? 'bg-[#FDFCFB]/80 border-[#C68A3C]/35 text-[#8A4D16]'
                          : 'bg-black/30 backdrop-blur-sm border-amber-200/35 text-amber-100'
                      }`}
                    >
                      {slide.eyebrow}
                    </span>
                  )}

                  <HeadingTag
                    className={`font-serif text-3xl sm:text-5xl lg:text-[54px] font-medium leading-[1.08] tracking-tight ${
                      slideLight ? 'text-[#2E1F15]' : 'text-white'
                    }`}
                    style={
                      slideLight
                        ? undefined
                        : { textShadow: '0 2px 18px rgba(0,0,0,0.52), 0 1px 3px rgba(0,0,0,0.35)' }
                    }
                  >
                    {slide.title}
                  </HeadingTag>

                  {slide.subtitle && (
                    <p
                      className={`text-sm sm:text-base lg:text-lg font-light leading-relaxed line-clamp-2 sm:line-clamp-3 ${
                        slideLight ? 'text-[#4A3222]' : 'text-stone-100/95'
                      }`}
                      style={
                        slideLight
                          ? undefined
                          : { textShadow: '0 1px 12px rgba(0,0,0,0.52), 0 1px 2px rgba(0,0,0,0.35)' }
                      }
                    >
                      {slide.subtitle}
                    </p>
                  )}

                  <div
                    className={`pt-2 flex flex-wrap items-center justify-center gap-3 ${
                      alignRight ? 'md:justify-end' : 'md:justify-start'
                    }`}
                  >
                    <Link
                      href={primaryHref}
                      tabIndex={isActive ? 0 : -1}
                      className={`inline-flex items-center justify-center gap-2 px-7 py-3 sm:px-8 sm:py-3.5 rounded-full text-xs sm:text-sm font-bold tracking-[0.14em] uppercase transition-all shadow-lg active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C] ${
                        slideLight
                          ? 'bg-[#2E1F15] text-[#FDFCFB] hover:bg-[#4A3222]'
                          : 'bg-[#FDFCFB] text-[#2E1F15] hover:bg-amber-50'
                      }`}
                    >
                      {slide.buttonText || 'BUY NOW'}
                      <ChevronRight className="w-4 h-4" />
                    </Link>

                    {slide.secondaryLabel && (
                      <Link
                        href={secondaryHref}
                        tabIndex={isActive ? 0 : -1}
                        className={`inline-flex items-center justify-center gap-2 px-6 py-3 sm:py-3.5 rounded-full border text-xs sm:text-sm font-semibold tracking-wide transition-colors ${
                          slideLight
                            ? 'border-[#2E1F15]/40 text-[#2E1F15] hover:bg-[#2E1F15]/10'
                            : 'border-white/45 text-white hover:bg-white/15'
                        }`}
                      >
                        {slide.secondaryLabel}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Editorial Left / Right Arrows + Bottom Dash Indicators */}
      {slideCount > 1 && (
        <>
          <button
            type="button"
            onClick={() => goToSlide(current - 1)}
            aria-label="Previous slide"
            className={`flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-md border transition-all absolute left-2.5 sm:left-5 top-[38%] md:top-1/2 -translate-y-1/2 z-20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C] ${
              isLightTheme
                ? 'bg-white/90 text-[#2E1F15] border-stone-200/90 hover:bg-white shadow-sm'
                : 'bg-white/90 text-[#2E1F15] border-white/25 hover:bg-white shadow-md'
            }`}
          >
            <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={() => goToSlide(current + 1)}
            aria-label="Next slide"
            className={`flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-md border transition-all absolute right-2.5 sm:right-5 top-[38%] md:top-1/2 -translate-y-1/2 z-20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C] ${
              isLightTheme
                ? 'bg-white/90 text-[#2E1F15] border-stone-200/90 hover:bg-white shadow-sm'
                : 'bg-white/90 text-[#2E1F15] border-white/25 hover:bg-white shadow-md'
            }`}
          >
            <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <div
            className="absolute bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2 z-20"
            role="tablist"
            aria-label="Choose a hero slide"
          >
            {slides.map((_, i) => {
              const active = i === current;
              return (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-current={active ? 'true' : undefined}
                  aria-label={`Go to slide ${i + 1}`}
                  onClick={() => goToSlide(i)}
                  className="py-2 px-0.5 flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
                >
                  <span
                    className={`block rounded-full transition-all duration-300 ${
                      active
                        ? 'w-7 sm:w-10 h-[3px] bg-[#C68A3C]'
                        : isLightTheme
                          ? 'w-4 sm:w-6 h-[2.5px] bg-[#2E1F15]/25 hover:bg-[#2E1F15]/55'
                          : 'w-4 sm:w-6 h-[2.5px] bg-white/40 hover:bg-white/75'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
