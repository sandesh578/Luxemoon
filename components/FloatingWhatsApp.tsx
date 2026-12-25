'use client';

import React, { useEffect, useState } from 'react';
import { MessageCircle, X, Sparkles, Truck, ShoppingBag } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCart, useConfig, useI18n } from './Providers';
import { buildWhatsAppUrl, renderWhatsAppTemplate, resolveWhatsAppTemplates } from '@/lib/whatsapp';

export function FloatingWhatsApp() {
  const pathname = usePathname();
  const rawConfig = useConfig();
  const config = rawConfig as import('./Providers').SiteConfig;
  const { items } = useCart();
  const { t, locale } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  // Disable on admin pages
  if (pathname.startsWith('/admin') || pathname === '/admin/login') {
    return null;
  }

  const isNe = locale === 'ne';
  const productSlugMatch = pathname.match(/^\/products\/([^/]+)/);
  const contextSuffix = productSlugMatch
    ? ` (inquiring about ${productSlugMatch[1].replace(/-/g, ' ')})`
    : '';

  const templates = resolveWhatsAppTemplates(config.whatsappTemplates);
  const storeName = config.storeName || 'Luxe Moon Nepal';

  const quickTopics = [
    {
      icon: ShoppingBag,
      label: isNe ? 'नयाँ अर्डर / सल्लाह' : 'Place Order / Hair Advice',
      message: renderWhatsAppTemplate(templates.conciergeGreeting, {
        storeName,
        context: contextSuffix,
      }),
    },
    {
      icon: Truck,
      label: isNe ? 'मेरो अर्डर ट्र्याक गर्नुहोस्' : 'Track My Order',
      message: renderWhatsAppTemplate(templates.conciergeTrackOrder, { storeName }),
    },
    {
      icon: Sparkles,
      label: isNe ? '३-स्टेप रुटिन सोधपुछ' : '3-Step Routine Guide',
      message: renderWhatsAppTemplate(templates.conciergeRoutineGuide, { storeName }),
    },
  ];

  return (
    <div
      className={`fixed ${items.length > 0 ? 'bottom-20' : 'bottom-4'} md:bottom-6 right-4 md:right-6 z-50 flex-col items-end gap-3 ${
        productSlugMatch ? 'hidden md:flex' : 'flex'
      }`}
    >
      {menuOpen && (
        <div className="w-72 bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden animate-fade-in-up">
          <div className="bg-gradient-to-r from-[#1C1917] to-[#3D2616] text-white px-4 py-3 flex items-center justify-between">
            <div>
              <p className="font-serif font-bold text-sm">Luxe Moon Concierge</p>
              <p className="text-[11px] text-emerald-300 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#25D366] inline-block" />
                {isNe ? 'नेपाल WhatsApp सहायता' : 'Nepal WhatsApp Support'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="p-1 rounded-full hover:bg-white/10"
              aria-label="Close WhatsApp menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 space-y-2">
            {quickTopics.map((topic) => {
              const Icon = topic.icon;
              return (
                <a
                  key={topic.label}
                  href={buildWhatsAppUrl(config.whatsappNumber, topic.message)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 p-2.5 rounded-xl border border-stone-100 hover:border-emerald-300 hover:bg-emerald-50/60 transition-colors text-left"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-stone-800">{topic.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        className="whatsapp-bounce-in flex items-center justify-center w-12 h-12 md:w-14 md:h-14 bg-[#25D366] text-white rounded-full shadow-2xl hover:scale-110 transition-transform duration-300 group relative"
        aria-label={t('whatsapp.chatAriaLabel')}
      >
        {menuOpen ? <X className="w-6 h-6" /> : <MessageCircle className="w-7 h-7" />}

        {!menuOpen && (
          <span className="absolute right-16 px-3 py-1.5 bg-white text-stone-800 text-xs font-bold rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none whitespace-nowrap">
            {t('whatsapp.tooltip')}
            <div className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-3 bg-white rotate-45" />
          </span>
        )}
      </button>
    </div>
  );
}
