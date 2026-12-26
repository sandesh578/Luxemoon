'use client';

import Image from 'next/image';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { optimizeImage } from '@/lib/image';

export function AuthBrandPanel({
  eyebrow = 'Luxe Moon Nepal • Rooted in Korea',
  headlineLine1,
  headlineLine2,
  description,
  imageSrc = '/products/combo.png',
  imageAlt = 'Luxe Moon Nano Botox 4-in-1 Korean Hair Care Collection',
  imageCaption = 'Nano Botox 4-in-1 Biotin + Keratin Collection',
  highlights,
}: {
  eyebrow?: string;
  headlineLine1: string;
  headlineLine2: string;
  description: string;
  imageSrc?: string;
  imageAlt?: string;
  imageCaption?: string;
  highlights: string[];
}) {
  return (
    <section className="hidden lg:flex rounded-[28px] border border-stone-200/85 bg-[#FBF7F1] p-9 xl:p-11 shadow-[var(--lm-shadow-soft)] flex-col justify-between gap-7">
      <div className="space-y-4">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-[#A8611E]">
          <Sparkles className="w-3.5 h-3.5 text-[#C68A3C]" />
          {eyebrow}
        </span>

        <h1 className="text-4xl xl:text-[44px] font-serif font-medium text-[#2E1F15] leading-[1.12] tracking-tight">
          {headlineLine1}
          <br />
          <span className="italic text-[#8A4D16]">{headlineLine2}</span>
        </h1>

        <p className="text-sm xl:text-[15px] text-[#5C3A21]/85 leading-relaxed max-w-md">
          {description}
        </p>
      </div>

      {/* Crisp Editorial Product Frame matching Storefront Identity */}
      <div className="relative rounded-[22px] bg-white border border-stone-200/80 p-4 shadow-sm flex items-center gap-5">
        <div className="relative w-28 h-36 shrink-0 rounded-2xl bg-[#FBF7F1] border border-stone-200/70 overflow-hidden p-1.5">
          <Image
            src={optimizeImage(imageSrc)}
            alt={imageAlt}
            fill
            quality={85}
            sizes="112px"
            className="object-contain p-1"
          />
        </div>
        <div className="space-y-2.5 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#A8611E]">
            Korean Nanoplastia Ritual
          </p>
          <p className="font-serif text-lg text-[#2E1F15] leading-snug">
            {imageCaption}
          </p>
          <div className="h-px w-10 bg-[#C68A3C]/70" />
          <p className="text-xs text-[#5C3A21]/80 leading-relaxed">
            Sulfate-free, paraben-free salon restoration delivered across all 77 districts of Nepal.
          </p>
        </div>
      </div>

      {/* Clean Storefront Member Highlights */}
      <div className="grid grid-cols-1 gap-2.5">
        {highlights.map((item, idx) => (
          <div
            key={item}
            className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium ${
              idx === 0
                ? 'bg-[#2E1F15] text-[#FDFCFB] shadow-sm'
                : 'bg-white border border-stone-200/85 text-[#2E1F15]'
            }`}
          >
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                idx === 0 ? 'text-[#E6AD6E]' : 'text-[#C68A3C]'
              }`}
            />
            <span>{item}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
