'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronRight, ChevronLeft, ShieldCheck, Truck } from 'lucide-react';
import { sanitizeExternalHref } from '@/lib/security';
import { optimizeImage } from '@/lib/image';
import type { HeroSlideConfig } from '@/lib/homepage-sections';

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
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured Luxe Moon Showcase"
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
      className={`relative w-full min-h-[500px] sm:min-h-[540px] lg:min-h-[clamp(520px,74vh,720px)] overflow-hidden transition-colors duration-500 focus:outline-none ${
        isLightTheme
          ? 'bg-gradient-to-br from-[#FDFCFB] via-[#FBF7F1] to-[#F3E9DC] text-[#2E1F15]'
          : 'bg-gradient-to-br from-[#1C1511] via-[#2E1F15] to-[#1A120D] text-white'
      }`}
    >
      {/* Subtle warm radial atmosphere */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${
          isLightTheme
            ? 'bg-[radial-gradient(ellipse_at_75%_35%,rgba(198,138,60,0.14),transparent_58%)]'
            : 'bg-[radial-gradient(ellipse_at_72%_40%,rgba(198,138,60,0.18),transparent_58%),radial-gradient(ellipse_at_15%_85%,rgba(246,239,231,0.06),transparent_50%)]'
        }`}
      />

      <div className="relative w-full min-h-[500px] sm:min-h-[540px] lg:min-h-[clamp(520px,74vh,720px)] grid">
        {slides.map((slide, index) => {
          const isActive = index === current;
          const isFirst = index === 0;
          const slideLight = slide.theme === 'light';
          const isBanner = slide.layout === 'banner';
          const isVideoSlide = slide.mediaType === 'video' && Boolean(slide.videoUrl);
          const desktopSrc = optimizeImage(slide.image || slide.posterUrl || slide.mobileImage) || fallbackSrc;
          const mobileSrc = optimizeImage(slide.mobileImage || slide.posterUrl || slide.image) || fallbackSrc;
          const hasSeparateMobile = Boolean(slide.mobileImage && slide.mobileImage !== slide.image);
          const HeadingTag = isFirst ? 'h1' : 'h2';
          const mediaLeft = slide.mediaPosition === 'left';
          const primaryHref = sanitizeExternalHref(slide.link) || '/shop';
          const secondaryHref = sanitizeExternalHref(slide.secondaryHref) || '/shop';

          return (
            <div
              key={`${slide.title}-${index}`}
              aria-hidden={!isActive}
              aria-roledescription="slide"
              aria-label={`Slide ${index + 1} of ${slideCount}${slide.title ? `: ${slide.title}` : ''}`}
              className={`col-start-1 row-start-1 w-full h-full flex items-center transition-all duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)] ${
                isActive
                  ? 'opacity-100 translate-y-0 z-10 pointer-events-auto'
                  : 'opacity-0 translate-y-3 z-0 pointer-events-none'
              }`}
            >
              {isBanner ? (
                <div className="relative w-full h-full min-h-[500px] sm:min-h-[540px] lg:min-h-[clamp(520px,74vh,720px)] flex items-center">
                  {isVideoSlide && slide.videoUrl ? (
                    <>
                      <Image
                        src={mobileSrc}
                        alt={slide.title || 'Luxe Moon Hero'}
                        fill
                        quality={isFirst ? 85 : 75}
                        priority={isFirst}
                        loading={isFirst ? 'eager' : 'lazy'}
                        sizes="100vw"
                        fetchPriority={isFirst ? 'high' : 'auto'}
                        className="object-cover object-center md:hidden"
                      />
                      <video
                        src={slide.videoUrl}
                        poster={desktopSrc !== fallbackSrc ? desktopSrc : undefined}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload={isFirst ? 'metadata' : 'none'}
                        className="hidden md:block absolute inset-0 w-full h-full object-cover object-center"
                      />
                    </>
                  ) : hasSeparateMobile ? (
                    <>
                      <Image
                        src={mobileSrc}
                        alt={slide.title || 'Luxe Moon Hero'}
                        fill
                        quality={isFirst ? 85 : 75}
                        priority={false}
                        loading={isFirst ? 'eager' : 'lazy'}
                        sizes="100vw"
                        className="object-cover object-center md:hidden"
                      />
                      <Image
                        src={desktopSrc}
                        alt={slide.title || 'Luxe Moon Hero'}
                        fill
                        quality={isFirst ? 85 : 75}
                        priority={isFirst}
                        loading={isFirst ? 'eager' : 'lazy'}
                        sizes="100vw"
                        fetchPriority={isFirst ? 'high' : 'auto'}
                        className="object-cover object-center hidden md:block"
                      />
                    </>
                  ) : (
                    <Image
                      src={desktopSrc}
                      alt={slide.title || 'Luxe Moon Hero'}
                      fill
                      quality={isFirst ? 85 : 75}
                      priority={isFirst}
                      loading={isFirst ? 'eager' : 'lazy'}
                      sizes="100vw"
                      fetchPriority={isFirst ? 'high' : 'auto'}
                      className="object-cover object-center"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/40 to-black/25 pointer-events-none" />

                  <div className="relative z-10 lm-container py-12 md:py-16">
                    <div className="max-w-2xl text-left space-y-4 md:space-y-5 text-white">
                      {slide.eyebrow && (
                        <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[10px] sm:text-xs font-bold tracking-[0.2em] uppercase text-amber-200">
                          {slide.eyebrow}
                        </span>
                      )}
                      <HeadingTag
                        className="font-serif text-3xl sm:text-5xl lg:text-6xl text-white leading-[1.08] tracking-tight"
                        style={{ textShadow: '0 2px 16px rgba(0,0,0,0.45)' }}
                      >
                        {slide.title}
                      </HeadingTag>
                      {slide.subtitle && (
                        <p className="text-white/90 text-sm sm:text-base md:text-lg font-light max-w-xl leading-relaxed line-clamp-3">
                          {slide.subtitle}
                        </p>
                      )}
                      <div className="pt-2 flex flex-wrap items-center gap-3">
                        <Link
                          href={primaryHref}
                          tabIndex={isActive ? 0 : -1}
                          className="inline-flex items-center justify-center gap-2 px-7 py-3.5 bg-[#FDFCFB] text-[#2E1F15] font-bold rounded-full hover:bg-amber-50 transition-all shadow-lg text-xs sm:text-sm tracking-wide active:scale-[0.98]"
                        >
                          {slide.buttonText || 'SHOP NOW'}
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                        {slide.secondaryLabel && (
                          <Link
                            href={secondaryHref}
                            tabIndex={isActive ? 0 : -1}
                            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full border border-white/40 text-white hover:bg-white/10 transition-colors text-xs sm:text-sm font-semibold"
                          >
                            {slide.secondaryLabel}
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative z-10 lm-container px-4 sm:px-6 md:px-10 py-10 md:py-12 pb-14 md:pb-16 grid grid-cols-1 lg:grid-cols-12 items-center gap-7 lg:gap-10">
                  {/* Editorial Media Card — 4/5 desktop portrait framing without clipping bottle labels */}
                  <div
                    className={`order-1 ${
                      mediaLeft ? 'lg:order-1 lg:col-span-6' : 'lg:order-2 lg:col-span-6'
                    } flex items-center justify-center`}
                  >
                    <div
                      className={`relative w-[225px] sm:w-[320px] lg:w-[400px] aspect-[4/5] max-h-[300px] sm:max-h-[410px] lg:max-h-[520px] rounded-[24px] overflow-hidden border p-1.5 sm:p-2 transition-shadow ${
                        slideLight
                          ? 'bg-[#FDFCFB] border-stone-200/80 shadow-[0_18px_45px_-16px_rgba(46,31,21,0.2)]'
                          : 'bg-[#FBF7F1] border-amber-200/35 shadow-[0_24px_65px_-16px_rgba(0,0,0,0.6)] ring-1 ring-white/10'
                      }`}
                    >
                      {isVideoSlide && slide.videoUrl ? (
                        <>
                          <Image
                            src={mobileSrc}
                            alt={slide.title || 'Luxe Moon Hero'}
                            fill
                            quality={isFirst ? 85 : 75}
                            priority={isFirst}
                            loading={isFirst ? 'eager' : 'lazy'}
                            sizes="(max-width: 640px) 300px, 430px"
                            fetchPriority={isFirst ? 'high' : 'auto'}
                            className="object-contain object-center md:hidden p-2"
                          />
                          <video
                            src={slide.videoUrl}
                            poster={desktopSrc !== fallbackSrc ? desktopSrc : undefined}
                            autoPlay
                            muted
                            loop
                            playsInline
                            preload={isFirst ? 'metadata' : 'none'}
                            className="hidden md:block w-full h-full object-cover rounded-[18px]"
                          />
                        </>
                      ) : hasSeparateMobile ? (
                        <>
                          <Image
                            src={mobileSrc}
                            alt={slide.title || 'Luxe Moon Hero'}
                            fill
                            quality={isFirst ? 85 : 75}
                            priority={false}
                            loading={isFirst ? 'eager' : 'lazy'}
                            sizes="(max-width: 640px) 300px, 430px"
                            className="object-contain object-center md:hidden p-2"
                          />
                          <Image
                            src={desktopSrc}
                            alt={slide.title || 'Luxe Moon Hero'}
                            fill
                            quality={isFirst ? 85 : 75}
                            priority={isFirst}
                            loading={isFirst ? 'eager' : 'lazy'}
                            sizes="(max-width: 640px) 300px, 430px"
                            fetchPriority={isFirst ? 'high' : 'auto'}
                            className="object-contain object-center hidden md:block p-2"
                          />
                        </>
                      ) : (
                        <Image
                          src={desktopSrc}
                          alt={slide.title || 'Luxe Moon Hero'}
                          fill
                          quality={isFirst ? 85 : 75}
                          priority={isFirst}
                          loading={isFirst ? 'eager' : 'lazy'}
                          sizes="(max-width: 640px) 300px, 430px"
                          fetchPriority={isFirst ? 'high' : 'auto'}
                          className="object-contain object-center p-2"
                        />
                      )}
                    </div>
                  </div>

                  {/* Editorial Typography & CTA (52% column proportion on desktop) */}
                  <div
                    className={`order-2 ${
                      mediaLeft ? 'lg:order-2 lg:col-span-6 lg:pl-4' : 'lg:order-1 lg:col-span-6 lg:pr-4'
                    } text-center lg:text-left space-y-4 md:space-y-5`}
                  >
                    <span
                      className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-[10px] sm:text-xs font-bold tracking-[0.2em] uppercase ${
                        slideLight
                          ? 'bg-[#C68A3C]/12 border-[#C68A3C]/30 text-[#8A4D16]'
                          : 'bg-[#C68A3C]/15 border-amber-300/30 text-amber-200'
                      }`}
                    >
                      {slide.eyebrow || 'Korean Nano Botox • Official Nepal Store'}
                    </span>

                    <HeadingTag
                      className={`font-serif text-3xl sm:text-4xl md:text-[44px] lg:text-[52px] leading-[1.08] tracking-tight ${
                        slideLight ? 'text-[#2E1F15]' : 'text-white'
                      }`}
                      style={slideLight ? undefined : { textShadow: '0 2px 18px rgba(0,0,0,0.4)' }}
                    >
                      {slide.title}
                    </HeadingTag>

                    {slide.subtitle && (
                      <p
                        className={`text-sm sm:text-base md:text-lg font-light max-w-xl mx-auto lg:mx-0 leading-relaxed line-clamp-2 md:line-clamp-3 ${
                          slideLight ? 'text-[#5C3A21]/85' : 'text-stone-300'
                        }`}
                      >
                        {slide.subtitle}
                      </p>
                    )}

                    <div className="pt-1 md:pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-3 sm:gap-4">
                      <Link
                        href={primaryHref}
                        tabIndex={isActive ? 0 : -1}
                        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap px-7 py-3.5 font-bold rounded-full transition-all shadow-lg text-xs sm:text-sm tracking-wide active:scale-[0.98] ${
                          slideLight
                            ? 'bg-[#2E1F15] text-[#FDFCFB] hover:bg-[#4A3222]'
                            : 'bg-[#FDFCFB] text-[#2E1F15] hover:bg-amber-100'
                        }`}
                      >
                        {slide.buttonText || 'SHOP NOW'}
                        <ChevronRight className="w-4 h-4" />
                      </Link>
                      {slide.secondaryLabel ? (
                        <Link
                          href={secondaryHref}
                          tabIndex={isActive ? 0 : -1}
                          className={`inline-flex items-center justify-center gap-2 whitespace-nowrap px-6 py-3.5 rounded-full border font-semibold text-xs sm:text-sm transition-colors ${
                            slideLight
                              ? 'border-[#2E1F15]/25 text-[#2E1F15] hover:border-[#2E1F15] hover:bg-[#2E1F15]/5'
                              : 'border-white/30 text-white hover:bg-white/10'
                          }`}
                        >
                          {slide.secondaryLabel}
                        </Link>
                      ) : (
                        <div
                          className={`flex flex-wrap items-center justify-center lg:justify-start gap-x-4 gap-y-1 text-[11px] sm:text-xs font-medium ${
                            slideLight ? 'text-[#5C3A21]/80' : 'text-stone-300/90'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-[#C68A3C]" /> 77 Districts COD
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-[#C68A3C]" /> Authentic Formula
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Visible BOJ-Style Editorial Arrows + Dash Pagination when >1 slide */}
      {slideCount > 1 && (
        <>
          <button
            type="button"
            onClick={() => goToSlide(current - 1)}
            aria-label="Previous slide"
            className={`hidden md:flex items-center justify-center w-12 h-12 rounded-full border transition-all backdrop-blur-md absolute left-4 lg:left-6 top-1/2 -translate-y-1/2 z-20 active:scale-95 ${
              isLightTheme
                ? 'bg-white/90 text-[#2E1F15] border-stone-200 hover:bg-[#2E1F15] hover:text-white shadow-md'
                : 'bg-black/35 text-white border-white/20 hover:bg-white hover:text-[#2E1F15] shadow-md'
            }`}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => goToSlide(current + 1)}
            aria-label="Next slide"
            className={`hidden md:flex items-center justify-center w-12 h-12 rounded-full border transition-all backdrop-blur-md absolute right-4 lg:right-6 top-1/2 -translate-y-1/2 z-20 active:scale-95 ${
              isLightTheme
                ? 'bg-white/90 text-[#2E1F15] border-stone-200 hover:bg-[#2E1F15] hover:text-white shadow-md'
                : 'bg-black/35 text-white border-white/20 hover:bg-white hover:text-[#2E1F15] shadow-md'
            }`}
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <div
            className="absolute bottom-3 md:bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2 z-20"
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
                  className="py-2.5 px-1 flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C]"
                >
                  <span
                    className={`block rounded-full transition-all duration-300 ${
                      active
                        ? 'w-7 sm:w-9 h-1 bg-[#C68A3C]'
                        : isLightTheme
                          ? 'w-3.5 sm:w-4 h-[3px] bg-[#2E1F15]/25 hover:bg-[#2E1F15]/55'
                          : 'w-3.5 sm:w-4 h-[3px] bg-white/35 hover:bg-white/65'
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
