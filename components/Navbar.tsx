'use client';
import Link from 'next/link';
import { Menu, ShoppingBag, ArrowRight, Search, Heart, X } from 'lucide-react';
import Image from 'next/image';
import { optimizeImage } from '@/lib/image';
import { useCart, useConfig, useI18n, useWishlist } from './Providers';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LanguageSwitcher } from './LanguageSwitcher';
import dynamic from 'next/dynamic';
import { formatCurrency } from '@/lib/currency';
import { ProfileDropdown } from './ProfileDropdown';
import {
  clearCachedSession,
  emitSessionChanged,
  getOrFetchSession,
  readCachedSession,
  SESSION_CHANGED_EVENT,
  type SessionState,
  writeCachedSession,
} from '@/lib/session-client';

const CartDrawer = dynamic(
  () => import('./CartDrawer').then((mod) => mod.CartDrawer),
  { ssr: false }
);
const MobileMenuDrawer = dynamic(
  () => import('./MobileMenuDrawer').then((mod) => mod.MobileMenuDrawer),
  { ssr: false }
);

interface SearchSuggestion {
  id: string;
  name: string;
  slug: string;
  priceInside: number;
  images: string[];
}

export const Navbar = () => {
  const { items, setIsCartOpen, cartTotal } = useCart();
  const { wishlistIds } = useWishlist();
  const rawConfig = useConfig();
  const { t } = useI18n();
  const config = rawConfig as import('./Providers').SiteConfig;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [session, setSession] = useState<SessionState>({ authenticated: false });
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const itemCount = items.reduce((acc, item) => acc + item.quantity, 0);

  const fetchSession = useCallback(async () => {
    const cachedSession = readCachedSession();
    if (cachedSession) {
      setSession(cachedSession);
      return cachedSession;
    }

    const nextSession = await getOrFetchSession();
    setSession(nextSession);
    return nextSession;
  }, []);

  useEffect(() => {
    if (pathname.startsWith('/admin')) return;
    fetchSession();
  }, [fetchSession, pathname]);

  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    const q = searchTerm.trim();
    if (!searchOpen || q.length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products?suggest=1&q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
        }
      } catch {
        // ignore abort
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchTerm, searchOpen]);

  useEffect(() => {
    const handleSessionChanged = (event: Event) => {
      const nextSession = (event as CustomEvent<SessionState>).detail;
      setSession(nextSession);
      writeCachedSession(nextSession);
    };

    window.addEventListener(SESSION_CHANGED_EVENT, handleSessionChanged);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, handleSessionChanged);
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 1023px)');
    const applyMatch = () => {
      setIsMobileViewport(media.matches);
      if (!media.matches) setMobileOpen(false);
    };
    applyMatch();

    media.addEventListener('change', applyMatch);
    return () => media.removeEventListener('change', applyMatch);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    if (!isMobileViewport) return;
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen, isMobileViewport]);

  const userInitials = useMemo(() => {
    const name = session.user?.name?.trim();
    if (!name) return 'U';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }, [session.user?.name]);

  if (pathname.startsWith('/admin')) {
    return null;
  }

  const menuLinks = [
    { href: '/', label: t('nav.home') },
    { href: '/shop', label: t('nav.shop') },
    { href: '/track-order', label: 'Track Order' },
    { href: '/wishlist', label: 'Wishlist' },
    { href: '/about', label: t('nav.ourStory') },
    { href: '/contact', label: t('nav.contact') },
  ];

  const handleMobileLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      const nextSession = { authenticated: false };
      clearCachedSession();
      try {
        localStorage.removeItem('lm_wishlist');
      } catch {
        // Ignore storage error
      }
      emitSessionChanged(nextSession);
      setSession(nextSession);
      setMobileOpen(false);
      router.push('/');
      router.refresh();
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    setSearchOpen(false);
    router.push(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop');
  };

  // Hide navbar floating cart bar on pages that already have sticky bottom CTAs or checkout controls
  const hideFloatingMobileCartBar =
    pathname.startsWith('/products/') ||
    pathname === '/checkout' ||
    pathname.startsWith('/order-confirmation/');

  return (
    <>
      <header className="sticky top-0 z-40 w-full flex flex-col">
        {config.noticeBarEnabled && config.noticeBarText && (
          <div className="bg-[#2E1F15] text-amber-50 text-[10px] md:text-xs font-bold tracking-widest text-center py-2.5 px-4 uppercase overflow-hidden relative group">
            <div className={config.noticeBarStill ? 'whitespace-normal' : 'lm-marquee-mask overflow-hidden'}>
              <div
                className={
                  config.noticeBarStill
                    ? 'whitespace-normal'
                    : 'whitespace-nowrap inline-block animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none motion-reduce:whitespace-normal'
                }
              >
                <span className="inline-flex gap-8 items-center px-4">
                  {config.noticeBarText}
                  {!config.noticeBarStill && (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C68A3C]" />
                      {config.noticeBarText}
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C68A3C]" />
                      {config.noticeBarText}
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C68A3C]" />
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>
        )}
        <nav className="bg-[#F6EFE7]/95 backdrop-blur-xl border-b border-amber-900/5 z-[100]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-20">
              <div className="flex items-center gap-3 sm:gap-4">
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  aria-expanded={mobileOpen}
                  onClick={() => setMobileOpen(!mobileOpen)}
                  className="lg:hidden text-stone-800 p-1 rounded-lg"
                >
                  <Menu className="w-6 h-6" />
                </button>
                <Link href="/" className="flex items-center gap-3">
                  {config.logoUrl ? (
                    <Image
                      src={optimizeImage(config.logoUrl)}
                      alt={config.storeName}
                      width={160}
                      height={40}
                      className="h-10 w-auto object-contain"
                    />
                  ) : (
                    <div className="flex flex-col">
                      <span className="font-serif text-base sm:text-2xl font-bold text-stone-900 tracking-tighter uppercase whitespace-nowrap">
                        {config.storeName}
                      </span>
                      <span className="text-[8px] sm:text-[9px] tracking-[0.2em] sm:tracking-[0.25em] uppercase text-amber-700 font-bold whitespace-nowrap">
                        {t('nav.rootedInKorea')}
                      </span>
                    </div>
                  )}
                </Link>
              </div>

              <div className="hidden lg:flex items-center gap-6 xl:gap-7 text-sm font-semibold text-stone-600 tracking-wide whitespace-nowrap">
                <Link prefetch={true} href="/" className="hover:text-amber-700 transition-colors">
                  {t('nav.home').toUpperCase()}
                </Link>
                <Link prefetch={true} href="/shop" className="hover:text-amber-700 transition-colors">
                  {t('nav.shop').toUpperCase()}
                </Link>
                <Link prefetch={true} href="/track-order" className="hover:text-amber-700 transition-colors">
                  TRACK ORDER
                </Link>
                <Link prefetch={true} href="/about" className="hover:text-amber-700 transition-colors">
                  {t('nav.ourStory').toUpperCase()}
                </Link>
                <Link prefetch={true} href="/contact" className="hover:text-amber-700 transition-colors">
                  {t('nav.contact').toUpperCase()}
                </Link>
              </div>

              <div className="flex items-center gap-2 sm:gap-4">
                <button
                  type="button"
                  onClick={() => setSearchOpen((prev) => !prev)}
                  aria-label="Toggle product search"
                  className="p-2 text-stone-700 hover:text-amber-700 transition-colors"
                >
                  <Search className="w-5 h-5" />
                </button>

                <Link
                  href="/wishlist"
                  aria-label="Open wishlist"
                  className="relative p-2 text-stone-700 hover:text-amber-700 transition-colors hidden sm:inline-flex"
                >
                  <Heart className="w-5 h-5" />
                  {wishlistIds.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-stone-900 text-white text-[9px] font-bold flex items-center justify-center">
                      {wishlistIds.length}
                    </span>
                  )}
                </Link>

                {config.languageToggleEnabled && (
                  <div className="hidden sm:block">
                    <LanguageSwitcher />
                  </div>
                )}

                <div className="relative" onMouseLeave={() => !isMobileViewport && setProfileOpen(false)}>
                  {!session.authenticated ? (
                    <button
                      type="button"
                      onClick={() => router.push('/login')}
                      className="px-3.5 py-1.5 rounded-full border border-stone-300 text-xs sm:text-sm font-semibold hover:bg-stone-100 transition"
                    >
                      Login
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setProfileOpen((prev) => !prev)}
                      onMouseEnter={() => !isMobileViewport && setProfileOpen(true)}
                      aria-label="Open profile menu"
                      aria-expanded={profileOpen}
                      aria-haspopup="menu"
                      className="hover:scale-105 transition"
                    >
                      <div className="w-9 h-9 rounded-full bg-stone-800 text-white flex items-center justify-center font-medium text-sm">
                        {userInitials}
                      </div>
                    </button>
                  )}

                  {session.authenticated && (
                    <ProfileDropdown
                      open={profileOpen}
                      onClose={() => setProfileOpen(false)}
                      isMobile={isMobileViewport}
                    />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsCartOpen(true)}
                  className="relative group"
                  aria-label="Open cart"
                >
                  <div className="p-2 text-stone-800 group-hover:text-amber-700 transition-colors">
                    <ShoppingBag className="w-6 h-6" />
                    {itemCount > 0 && (
                      <span className="absolute -top-1 -right-1 flex items-center justify-center w-5 h-5 text-[10px] font-bold text-white bg-amber-600 rounded-full shadow-sm border border-[#F6EFE7]">
                        {itemCount}
                      </span>
                    )}
                  </div>
                </button>
              </div>
            </div>

            {searchOpen && (
              <div className="pb-4 pt-1 border-t border-amber-900/10 relative">
                <form onSubmit={handleSearchSubmit} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      autoFocus
                      type="text"
                      aria-label="Search products"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search Nano Botox shampoo, hair mask, serum..."
                      className="w-full pl-10 pr-9 py-2.5 bg-white border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setSearchTerm('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-stone-900 text-white text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-stone-800"
                  >
                    Search
                  </button>
                </form>

                {suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1.5 bg-white border border-stone-200 rounded-2xl shadow-xl divide-y divide-stone-100 overflow-hidden z-[120]">
                    {suggestions.map((s) => (
                      <Link
                        key={s.id}
                        href={`/products/${s.slug}`}
                        onClick={() => setSearchOpen(false)}
                        className="flex items-center justify-between px-4 py-2.5 hover:bg-amber-50/50 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {s.images?.[0] && (
                            <Image
                              src={optimizeImage(s.images[0])}
                              alt={s.name}
                              width={36}
                              height={36}
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                          )}
                          <span className="text-sm font-semibold text-stone-900 truncate">{s.name}</span>
                        </div>
                        <span className="text-xs font-bold text-amber-800 shrink-0 ml-3">
                          {formatCurrency(s.priceInside, config.currencyCode)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>
      </header>

      <MobileMenuDrawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onLogin={() => router.push('/login')}
        onLogout={handleMobileLogout}
        session={session}
        logoUrl={config.logoUrl}
        storeName={config.storeName}
        links={menuLinks}
        languageSwitcher={config.languageToggleEnabled ? <LanguageSwitcher /> : null}
        currentPath={pathname}
      />
      <CartDrawer />

      {itemCount > 0 && !hideFloatingMobileCartBar && (
        <div className="md:hidden fixed bottom-4 left-4 right-4 z-40">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="w-full py-3.5 bg-stone-900 text-white font-bold rounded-xl flex items-center justify-between px-5 shadow-2xl border border-stone-800 animate-slide-in-bottom"
          >
            <span className="flex items-center gap-2 text-sm tracking-wide">
              <ShoppingBag className="w-4 h-4" /> {itemCount}{' '}
              {itemCount > 1 ? t('common.items') : t('common.item')}
            </span>
            <span className="flex items-center gap-2 text-sm">
              {formatCurrency(cartTotal, config.currencyCode)} <ArrowRight className="w-4 h-4 ml-1" />
            </span>
          </button>
        </div>
      )}
    </>
  );
};
