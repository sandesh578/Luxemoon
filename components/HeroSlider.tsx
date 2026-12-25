'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronRight, ChevronLeft, ShieldCheck, Truck } from 'lucide-react';
import { sanitizeExternalHref } from '@/lib/security';
import { optimizeImage } from '@/lib/image';

interface Slide {
    image: string;
    mobileImage?: string;
    title: string;
    subtitle: string;
    link: string;
    buttonText: string;
    layout?: 'showcase' | 'banner';
}

export const HeroSlider = ({ slides }: { slides: Slide[] }) => {
    const [current, setCurrent] = useState(0);
    const scrollRef = useRef<HTMLDivElement>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const scrollRafRef = useRef<number | null>(null);
    const programmaticUntilRef = useRef<number>(0);
    const slideCount = slides?.length || 0;

    const scrollToIndex = useCallback((index: number) => {
        if (!scrollRef.current) return;
        programmaticUntilRef.current = Date.now() + 700;
        const slideWidth = scrollRef.current.clientWidth;
        scrollRef.current.scrollTo({
            left: slideWidth * index,
            behavior: 'smooth',
        });
    }, []);

    const resetTimer = useCallback(() => {
        if (timerRef.current) clearInterval(timerRef.current);
        if (slideCount <= 1) return;
        timerRef.current = setInterval(() => {
            setCurrent((prev) => {
                const next = (prev + 1) % slideCount;
                scrollToIndex(next);
                return next;
            });
        }, 6500);
    }, [slideCount, scrollToIndex]);

    useEffect(() => {
        resetTimer();
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
            if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
        };
    }, [resetTimer]);

    const handleScroll = useCallback(() => {
        if (!scrollRef.current) return;
        if (Date.now() < programmaticUntilRef.current) return;
        if (scrollRafRef.current !== null) return;

        scrollRafRef.current = requestAnimationFrame(() => {
            if (!scrollRef.current || Date.now() < programmaticUntilRef.current) {
                scrollRafRef.current = null;
                return;
            }
            const slideWidth = scrollRef.current.clientWidth;
            const scrollPosition = scrollRef.current.scrollLeft;
            const nextIndex = slideWidth > 0 ? Math.round(scrollPosition / slideWidth) : 0;
            setCurrent((prev) => (prev === nextIndex ? prev : nextIndex));
            scrollRafRef.current = null;
        });
    }, []);

    const goToSlide = useCallback(
        (index: number) => {
            scrollToIndex(index);
            setCurrent(index);
            resetTimer();
        },
        [scrollToIndex, resetTimer]
    );

    if (!slides || slideCount === 0) return null;

    return (
        <section
            aria-label="Featured Luxe Moon Showcase"
            className="relative w-full min-h-[520px] sm:min-h-[540px] md:h-[min(600px,76vh)] md:min-h-[500px] overflow-hidden bg-[#15100E] group"
            style={{ touchAction: 'pan-y' }}
        >
            {/* Subtle warm champagne glow across stage */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_72%_45%,rgba(217,119,6,0.16),transparent_58%),radial-gradient(ellipse_at_18%_80%,rgba(245,235,220,0.06),transparent_50%)]"
            />

            <div
                ref={scrollRef}
                onScroll={handleScroll}
                className="flex w-full h-full overflow-x-auto snap-x snap-mandatory no-scrollbar"
                style={{ touchAction: 'pan-x pan-y', willChange: 'scroll-position' }}
            >
                {slides.map((slide, index) => {
                    const isActive = index === current;
                    const isFirst = index === 0;
                    const fallbackSrc =
                        'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
                    const desktopSrc = optimizeImage(slide.image || slide.mobileImage) || fallbackSrc;
                    const mobileSrc = optimizeImage(slide.mobileImage || slide.image) || fallbackSrc;
                    const hasSeparateMobile = Boolean(slide.mobileImage && slide.mobileImage !== slide.image);
                    const isFullBleedBanner = slide.layout === 'banner';
                    const HeadingTag = isFirst ? 'h1' : 'h2';

                    return (
                        <div
                            key={index}
                            aria-hidden={!isActive}
                            className="w-full h-full flex-shrink-0 snap-center relative flex items-center"
                        >
                            {isFullBleedBanner ? (
                                <>
                                    {hasSeparateMobile ? (
                                        <>
                                            <Image
                                                src={mobileSrc}
                                                className="object-cover object-center md:hidden"
                                                alt={slide.title || 'Luxe Moon Hero'}
                                                fill
                                                quality={isFirst ? 85 : 75}
                                                priority={false}
                                                loading={isFirst ? 'eager' : 'lazy'}
                                                sizes="100vw"
                                            />
                                            <Image
                                                src={desktopSrc}
                                                className="object-cover object-center hidden md:block"
                                                alt={slide.title || 'Luxe Moon Hero'}
                                                fill
                                                quality={isFirst ? 85 : 75}
                                                priority={isFirst}
                                                loading={isFirst ? 'eager' : 'lazy'}
                                                sizes="100vw"
                                                fetchPriority={isFirst ? 'high' : 'auto'}
                                            />
                                        </>
                                    ) : (
                                        <Image
                                            src={desktopSrc}
                                            className="object-cover object-center"
                                            alt={slide.title || 'Luxe Moon Hero'}
                                            fill
                                            quality={isFirst ? 85 : 75}
                                            priority={isFirst}
                                            loading={isFirst ? 'eager' : 'lazy'}
                                            sizes="100vw"
                                            fetchPriority={isFirst ? 'high' : 'auto'}
                                        />
                                    )}
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/30 pointer-events-none" />

                                    <div className="relative z-10 max-w-4xl mx-auto px-6 sm:px-10 text-center space-y-4 md:space-y-5">
                                        <span className="inline-block px-3.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[10px] sm:text-xs font-bold tracking-[0.22em] uppercase text-amber-200">
                                            Korean Nano Botox • Official Nepal Store
                                        </span>
                                        <HeadingTag
                                            className="font-serif text-3xl sm:text-5xl lg:text-6xl text-white leading-[1.08] tracking-tight"
                                            style={{ textShadow: '0 2px 16px rgba(0,0,0,0.55)' }}
                                        >
                                            {slide.title}
                                        </HeadingTag>
                                        <p className="text-white/90 text-sm sm:text-base md:text-lg font-light max-w-2xl mx-auto leading-relaxed">
                                            {slide.subtitle}
                                        </p>
                                        <div className="pt-2 flex justify-center">
                                            <Link
                                                href={sanitizeExternalHref(slide.link) || '/shop'}
                                                tabIndex={isActive ? 0 : -1}
                                                className="inline-flex items-center justify-center gap-2 group/btn px-8 py-3.5 bg-white text-stone-900 font-bold rounded-full hover:bg-amber-50 hover:scale-[1.02] transition-all shadow-xl text-xs sm:text-sm tracking-wide active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#15100E]"
                                            >
                                                {slide.buttonText || 'SHOP NOW'}
                                                <ChevronRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                                            </Link>
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <>
                                    {/* Subtle warm dark ambient background without extra blurred image decode overhead */}
                                    <div
                                        aria-hidden="true"
                                        className="absolute inset-0 bg-gradient-to-br from-[#1C1511] via-[#15100E] to-[#231914] pointer-events-none"
                                    />

                                    <div className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 md:px-10 lg:px-14 py-8 md:py-10 grid grid-cols-1 md:grid-cols-12 items-center gap-6 md:gap-8 lg:gap-10">
                                        {/* Centered Luxury Focal Image Frame — museum mat preserves portrait bottles completely uncropped */}
                                        <div className="order-1 md:order-2 md:col-span-6 lg:col-span-5 flex items-center justify-center">
                                            <div className="relative w-[195px] sm:w-[225px] md:w-[260px] lg:w-[300px] aspect-[3/4] max-h-[265px] sm:max-h-[305px] md:max-h-[395px] lg:max-h-[450px] rounded-[24px] overflow-hidden bg-[#F4ECE2] border border-amber-200/30 shadow-[0_28px_80px_rgba(0,0,0,0.68)] ring-1 ring-white/10">
                                                {hasSeparateMobile ? (
                                                    <>
                                                        <Image
                                                            src={mobileSrc}
                                                            className="object-contain object-center md:hidden"
                                                            alt={slide.title || 'Luxe Moon Hero'}
                                                            fill
                                                            quality={isFirst ? 85 : 75}
                                                            priority={false}
                                                            loading={isFirst ? 'eager' : 'lazy'}
                                                            sizes="(max-width: 768px) 225px, 300px"
                                                        />
                                                        <Image
                                                            src={desktopSrc}
                                                            className="object-contain object-center hidden md:block"
                                                            alt={slide.title || 'Luxe Moon Hero'}
                                                            fill
                                                            quality={isFirst ? 85 : 75}
                                                            priority={isFirst}
                                                            loading={isFirst ? 'eager' : 'lazy'}
                                                            sizes="(max-width: 768px) 225px, 300px"
                                                            fetchPriority={isFirst ? 'high' : 'auto'}
                                                        />
                                                    </>
                                                ) : (
                                                    <Image
                                                        src={desktopSrc}
                                                        className="object-contain object-center"
                                                        alt={slide.title || 'Luxe Moon Hero'}
                                                        fill
                                                        quality={isFirst ? 85 : 75}
                                                        priority={isFirst}
                                                        loading={isFirst ? 'eager' : 'lazy'}
                                                        sizes="(max-width: 768px) 225px, 300px"
                                                        fetchPriority={isFirst ? 'high' : 'auto'}
                                                    />
                                                )}
                                            </div>
                                        </div>

                                        {/* Editorial Typography & CTA (centered on mobile, balanced left-aligned on tablet/desktop) */}
                                        <div
                                            className={`order-2 md:order-1 md:col-span-6 lg:col-span-7 text-center md:text-left space-y-3 sm:space-y-4 md:space-y-5 transition-all duration-700 ${
                                                isActive ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
                                            }`}
                                        >
                                            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-300/30 text-[10px] sm:text-xs font-bold tracking-[0.2em] uppercase text-amber-200">
                                                Korean Nano Botox • Official Nepal Store
                                            </span>
                                            <HeadingTag
                                                className="font-serif text-3xl sm:text-4xl md:text-[38px] lg:text-[50px] xl:text-[54px] text-white leading-[1.08] tracking-tight"
                                                style={{ textShadow: '0 2px 18px rgba(0,0,0,0.45)' }}
                                            >
                                                {slide.title}
                                            </HeadingTag>
                                            <p className="text-stone-300 text-xs sm:text-sm md:text-base lg:text-lg font-light max-w-xl mx-auto md:mx-0 leading-relaxed line-clamp-3 md:line-clamp-none">
                                                {slide.subtitle}
                                            </p>
                                            <div className="pt-1 md:pt-2 flex flex-col lg:flex-row items-center md:items-start lg:items-center justify-center md:justify-start gap-3 sm:gap-4">
                                                <Link
                                                    href={sanitizeExternalHref(slide.link) || '/shop'}
                                                    tabIndex={isActive ? 0 : -1}
                                                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap group/btn px-7 py-3 md:px-8 md:py-3.5 bg-[#FDFCFB] text-stone-900 font-bold rounded-full hover:bg-amber-100 hover:scale-[1.02] transition-all shadow-xl text-xs sm:text-sm tracking-wide active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#15100E]"
                                                >
                                                    {slide.buttonText || 'SHOP NOW'}
                                                    <ChevronRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                                                </Link>
                                                <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-4 gap-y-1 text-[11px] sm:text-xs text-stone-300/90 font-medium">
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <Truck className="w-3.5 h-3.5 text-amber-400" /> 77 Districts COD
                                                    </span>
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <ShieldCheck className="w-3.5 h-3.5 text-amber-400" /> Authentic Formula
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    );
                })}
            </div>

            {slideCount > 1 && (
                <>
                    <div className="absolute bottom-2 md:bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5 sm:gap-2.5 z-20">
                        {slides.map((_, i) => (
                            <button
                                key={i}
                                type="button"
                                onClick={() => goToSlide(i)}
                                aria-label={`Go to slide ${i + 1}`}
                                className="py-2.5 px-1 flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                            >
                                <span
                                    className={`block transition-all duration-500 rounded-full h-1 sm:h-1.5 ${
                                        i === current
                                            ? 'w-7 sm:w-10 bg-amber-400'
                                            : 'w-3 sm:w-4 bg-white/35 hover:bg-white/60'
                                    }`}
                                />
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={() => goToSlide((current - 1 + slideCount) % slideCount)}
                        aria-label="Previous slide"
                        className="absolute left-3 md:left-5 top-1/2 -translate-y-1/2 p-2.5 md:p-3 rounded-full bg-black/40 text-white hover:bg-white hover:text-stone-900 border border-white/15 transition-all backdrop-blur-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:scale-105 active:scale-95 hidden md:flex z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    >
                        <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                        type="button"
                        onClick={() => goToSlide((current + 1) % slideCount)}
                        aria-label="Next slide"
                        className="absolute right-3 md:right-5 top-1/2 -translate-y-1/2 p-2.5 md:p-3 rounded-full bg-black/40 text-white hover:bg-white hover:text-stone-900 border border-white/15 transition-all backdrop-blur-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:scale-105 active:scale-95 hidden md:flex z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    >
                        <ChevronRight className="w-5 h-5" />
                    </button>
                </>
            )}
        </section>
    );
};
