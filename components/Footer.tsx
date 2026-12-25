'use client';
import { Phone, Mail, MapPin, Instagram, Facebook, Music2 } from 'lucide-react';
import Link from 'next/link';
import { useConfig, useI18n } from './Providers';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { optimizeImage } from '@/lib/image';
import { sanitizeExternalHref } from '@/lib/security';

export const Footer = () => {
  const config = useConfig();
  const { t } = useI18n();
  const pathname = usePathname();

  if (pathname.startsWith('/admin')) {
    return null;
  }

  const instagramHref = sanitizeExternalHref(config.instagramUrl);
  const facebookHref = sanitizeExternalHref(config.facebookUrl);
  const tiktokHref = sanitizeExternalHref(config.tiktokUrl);

  return (
    <footer className="bg-[#2E1F15] text-stone-300 pt-12 md:pt-14 pb-20 md:pb-10 px-4">
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-12">
        <div className="space-y-4">
          {config.logoUrl ? (
            <Image
              src={optimizeImage(config.logoUrl)}
              alt={config.storeName}
              width={120}
              height={32}
              className="h-8 w-auto object-contain brightness-0 invert"
            />
          ) : (
            <h3 className="font-serif text-2xl text-white">{config.storeName}</h3>
          )}
          {config.footerContent ? (
            <div
              className="prose prose-sm prose-invert max-w-xs text-stone-400 prose-p:my-0 prose-a:text-amber-400"
              dangerouslySetInnerHTML={{
                __html: config.footerContent,
              }}
            />
          ) : (
            <p className="text-sm text-stone-400 max-w-xs">{t('footer.defaultCopy')}</p>
          )}
          {(instagramHref || facebookHref || tiktokHref) && (
            <div className="flex gap-4 pt-2">
              {instagramHref && (
                <a
                  href={instagramHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="hover:text-amber-500 transition-colors"
                >
                  <Instagram className="w-5 h-5" />
                </a>
              )}
              {facebookHref && (
                <a
                  href={facebookHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="hover:text-amber-500 transition-colors"
                >
                  <Facebook className="w-5 h-5" />
                </a>
              )}
              {tiktokHref && (
                <a
                  href={tiktokHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="TikTok"
                  className="hover:text-amber-500 transition-colors"
                >
                  <Music2 className="w-5 h-5" />
                </a>
              )}
            </div>
          )}
        </div>

        <div>
          <h4 className="text-white font-bold mb-6 tracking-wide text-sm uppercase">
            {t('footer.shop')}
          </h4>
          <ul className="space-y-3 text-sm">
            <li>
              <Link href="/shop" className="hover:text-amber-500 transition-colors">
                {t('footer.allProducts')}
              </Link>
            </li>
            <li>
              <Link href="/shop?filter=bestsellers" className="hover:text-amber-500 transition-colors">
                Best Sellers
              </Link>
            </li>
            <li>
              <Link href="/wishlist" className="hover:text-amber-500 transition-colors">
                My Wishlist
              </Link>
            </li>
            <li>
              <Link href="/track-order" className="hover:text-amber-500 transition-colors">
                Track Your Order
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-bold mb-6 tracking-wide text-sm uppercase">
            {t('footer.support')}
          </h4>
          <ul className="space-y-3 text-sm">
            <li>
              <Link href="/about" className="hover:text-amber-500 transition-colors">
                {t('footer.ourStory')}
              </Link>
            </li>
            <li>
              <Link href="/delivery-policy" className="hover:text-amber-500 transition-colors">
                {t('footer.deliveryPolicy')}
              </Link>
            </li>
            <li>
              <Link href="/refund-policy" className="hover:text-amber-500 transition-colors">
                {t('footer.refundPolicy')}
              </Link>
            </li>
            <li>
              <Link href="/privacy" className="hover:text-amber-500 transition-colors">
                {t('footer.privacyPolicy')}
              </Link>
            </li>
            <li>
              <Link href="/terms" className="hover:text-amber-500 transition-colors">
                {t('footer.terms')}
              </Link>
            </li>
            <li>
              <Link href="/contact" className="hover:text-amber-500 transition-colors">
                {t('footer.contactUs')}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-bold mb-6 tracking-wide text-sm uppercase">
            {t('footer.contact')}
          </h4>
          <ul className="space-y-4 text-sm">
            <li>
              <a
                href={`tel:${config.contactPhone?.replace(/[^0-9+]/g, '')}`}
                className="flex items-start gap-3 hover:text-amber-500 transition-colors group"
              >
                <Phone className="w-5 h-5 text-amber-600 mt-0.5 group-hover:scale-110 transition-transform" />
                <span>{config.contactPhone}</span>
              </a>
            </li>
            <li>
              <a
                href={`mailto:${config.contactEmail}`}
                className="flex items-start gap-3 hover:text-amber-500 transition-colors group"
              >
                <Mail className="w-5 h-5 text-amber-600 mt-0.5 group-hover:scale-110 transition-transform" />
                <span className="break-all">{config.contactEmail}</span>
              </a>
            </li>
            <li>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(config.contactAddress || '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-3 hover:text-amber-500 transition-colors group"
              >
                <MapPin className="w-5 h-5 text-amber-600 mt-0.5 group-hover:scale-110 transition-transform flex-shrink-0" />
                <span className="leading-relaxed">{config.contactAddress}</span>
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="max-w-7xl mx-auto mt-10 md:mt-12 pt-6 border-t border-stone-800 text-center text-xs text-stone-400">
        &copy; {new Date().getFullYear()} {config.storeName}. {t('footer.allRightsReserved')}
      </div>
    </footer>
  );
};
