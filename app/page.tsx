import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { Suspense } from 'react';
import { prisma } from '@/lib/prisma';
import { ChevronRight, Star, ShieldCheck, Zap, ArrowRight, MessageCircle, Truck } from 'lucide-react';
import { translate, type Locale, DEFAULT_LOCALE } from '@/lib/i18n';
import { unstable_cache } from 'next/cache';
import { formatCurrency } from '@/lib/currency';
import { getSiteConfig } from '@/lib/settings-server';
import { isDiscountActive } from '@/lib/settings';
import { optimizeImage } from '@/lib/image';
import { sanitizeAdminHtml } from '@/lib/sanitize-admin-html';
import { buildWhatsAppUrl, renderWhatsAppTemplate, resolveWhatsAppTemplates } from '@/lib/whatsapp';

// ─── ISR: statically generate this page and revalidate every 5 minutes ───────
// Removing the cookies() read (getLocaleServer) was the critical change —
// that single call was what forced Next.js into fully dynamic SSR mode,
// meaning every visitor triggered a cold DB round-trip. Locale switching
// still works correctly client-side via Providers.tsx.
export const revalidate = 300;
import {
  serializeStorefrontProduct,
  storefrontProductSelect,
  type StorefrontProductRecord,
  type StorefrontProduct,
  visibleStorefrontProductWhere,
} from '@/lib/storefront-products';

const NANOPLASTIA_SLUGS = ['anti-hair-fall-shampoo', 'shining-silk-hair-mask', 'soft-silky-serum'] as const;

type HomepageCommunityReview = {
  productId?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  [key: string]: unknown;
};

// AnimateIn/StaggerContainer/StaggerItem wrap above-the-fold content — import statically
// so Next.js includes them in the main bundle (no async chunk waterfall).
import { AnimateIn, StaggerContainer, StaggerItem } from '@/components/AnimateIn';

// HeroSlider is above-the-fold — import statically for better LCP
import { HeroSlider } from '@/components/HeroSlider';

// CommunitySlider, QuickAddButton are truly below-the-fold/optional — keep dynamic.
const CommunitySlider = dynamic(() => import('@/components/CommunitySlider').then((mod) => mod.CommunitySlider));
const QuickAddButton = dynamic(() => import('@/components/QuickAddButton').then((mod) => mod.QuickAddButton));

// ─── Default slide used when hero DB query fails or returns empty ─────────────
const DEFAULT_HERO_SLIDE = {
  image: '/products/combo.png',
  title: 'Nano Botox 4-in-1',
  subtitle:
    'Shampoo + Hair Mask + Hair Serum. Build stronger, smoother, shinier hair with Cash on Delivery & WhatsApp orders across Nepal.',
  link: '/shop',
  buttonText: 'SHOP 3-STEP ROUTINE',
};

// ─── FAST PATH: Only hero slides — single tiny select, ~50ms on warm cache ───
// Keeps completely separate from the heavy product queries so the hero renders
// even while the rest of the page is still loading.
const getCachedHeroSlides = unstable_cache(
  async () => {
    try {
      const content = await prisma.homepageContent.findUnique({
        where: { id: 1 },
        select: { heroSlides: true },
      });
      return (content?.heroSlides as any[]) ?? [];
    } catch {
      return [];
    }
  },
  ['home-hero-slides-v1'],
  { tags: ['homepage-content'], revalidate: 300 }
);

// ─── SLOW PATH: Full homepage data (5 DB queries, product-heavy) ─────────────
// This runs inside <Suspense> so it never blocks the hero from rendering.
const getCachedHomepageData = unstable_cache(
  async () => {
    const [config, content] = await Promise.all([
      getSiteConfig(),
      prisma.homepageContent.findUnique({ where: { id: 1 } }),
    ]);

    const communityReviewsRaw = Array.isArray((content as { communityReviews?: unknown } | null)?.communityReviews)
      ? ((content?.communityReviews as HomepageCommunityReview[]) ?? [])
      : [];
    const communityProductIds: string[] = Array.from(
      new Set(
        communityReviewsRaw
          .map((review) => review?.productId)
          .filter((productId: unknown): productId is string => typeof productId === 'string' && productId.length > 0)
      )
    );

    const [targetedProductsRaw, bestsellerFallbackRaw, publishedShoppableVideosRaw] = await Promise.all([
      prisma.product.findMany({
        where: {
          ...visibleStorefrontProductWhere,
          OR: [
            { isFeatured: true },
            { isNew: true },
            { isBestSeller: true },
            { slug: { in: [...NANOPLASTIA_SLUGS] } },
            ...(communityProductIds.length > 0 ? [{ id: { in: communityProductIds } }] : []),
          ],
        },
        select: storefrontProductSelect as any,
        orderBy: [
          { isBestSeller: 'desc' },
          { totalOrdersCount: 'desc' },
          { createdAt: 'desc' },
        ] as any,
        take: 48,
      }) as unknown as Promise<StorefrontProductRecord[]>,
      prisma.product.findMany({
        where: visibleStorefrontProductWhere,
        select: storefrontProductSelect as any,
        orderBy: [{ totalOrdersCount: 'desc' }, { createdAt: 'desc' }] as any,
        take: 12,
      }) as unknown as Promise<StorefrontProductRecord[]>,
      prisma.shoppableVideo.findMany({
        where: {
          isPublished: true,
          product: { is: visibleStorefrontProductWhere },
        },
        orderBy: [{ sortOrder: 'asc' }, { isFeatured: 'desc' }, { createdAt: 'desc' }],
        take: 24,
        include: {
          product: { select: storefrontProductSelect as any },
        },
      }),
    ]);

    const serializedProducts = new Map<string, StorefrontProduct>();
    const serialize = (product: (typeof targetedProductsRaw)[number]) => {
      const cached = serializedProducts.get(product.id);
      if (cached) return cached;
      const serialized = serializeStorefrontProduct(product, config);
      serializedProducts.set(product.id, serialized);
      return serialized;
    };

    const targetedProducts = targetedProductsRaw.map(serialize);
    const communityProductById = new Map(targetedProducts.map((product) => [product.id, product]));

    const featuredProducts = targetedProducts.filter((product) => product.isFeatured).slice(0, 4);
    const newArrivals = targetedProducts.filter((product) => product.isNew).slice(0, 4);
    const manualBestSellers = targetedProducts.filter((product) => product.isBestSeller).slice(0, 4);
    const nanoplastiaProducts = targetedProducts
      .filter((product) => NANOPLASTIA_SLUGS.includes(product.slug as (typeof NANOPLASTIA_SLUGS)[number]))
      .sort(
        (left, right) =>
          NANOPLASTIA_SLUGS.indexOf(left.slug as (typeof NANOPLASTIA_SLUGS)[number]) -
          NANOPLASTIA_SLUGS.indexOf(right.slug as (typeof NANOPLASTIA_SLUGS)[number])
      );

    const bestSellerIds = new Set(manualBestSellers.map((product) => product.id));
    const bestsellerFallback = bestsellerFallbackRaw
      .map(serialize)
      .filter((product) => !bestSellerIds.has(product.id))
      .slice(0, Math.max(0, 4 - manualBestSellers.length));
    const bestSellers = [...manualBestSellers, ...bestsellerFallback];

    const dedicatedVideoItems = publishedShoppableVideosRaw.map((video) => {
      const serialized = serializeStorefrontProduct(
        video.product as unknown as StorefrontProductRecord,
        config
      );
      return {
        id: video.id,
        title: video.title,
        description: video.description,
        mediaUrl: video.videoUrl,
        mediaType: 'video' as const,
        posterUrl: video.posterUrl,
        creatorName: video.creatorName,
        caption: video.caption || video.title,
        productId: serialized.id,
        isFeatured: video.isFeatured,
        product: {
          ...serialized,
          image:
            serialized.images[0] ||
            'https://images.unsplash.com/photo-1527799820374-dcf8d9d4a388?q=80&w=200',
          isAvailable: serialized.stock > 0,
        },
      };
    });

    const configuredReviews = communityReviewsRaw
      .filter((review) => Boolean(review?.mediaUrl))
      .map((review) => {
        if (!review.productId) return review;
        const product = communityProductById.get(review.productId);
        if (!product) return null;
        return {
          ...review,
          product: {
            ...product,
            image:
              product.images[0] ||
              'https://images.unsplash.com/photo-1527799820374-dcf8d9d4a388?q=80&w=200',
            isAvailable: product.stock > 0,
          },
        };
      })
      .filter((review): review is NonNullable<typeof review> => Boolean(review));

    const fallbackCommunitySource: Array<{ slug: string; mediaUrl?: string; caption: string }> = [
      { slug: 'anti-hair-fall-shampoo', caption: 'Step 1 • Cleanse Roots' },
      { slug: 'shining-silk-hair-mask', caption: 'Step 2 • Deep Silk Mask' },
      { slug: 'nano-botox-3-step-combo', caption: 'Complete 3-Step Routine' },
      { slug: 'soft-silky-serum', caption: 'Step 3 • Glass Shine Serum' },
      { slug: 'anti-hair-fall-shampoo', mediaUrl: '/products/shampoo2.jpg', caption: 'Daily Salon Finish' },
    ];

    const defaultShowcaseReviews = fallbackCommunitySource
      .map((entry) => {
        const product = targetedProducts.find((p) => p.slug === entry.slug);
        if (!product) return null;
        const primaryImage =
          product.images[0] ||
          'https://images.unsplash.com/photo-1527799820374-dcf8d9d4a388?q=80&w=400';
        return {
          mediaUrl: entry.mediaUrl || primaryImage,
          mediaType: 'image' as const,
          productId: product.id,
          caption: entry.caption,
          product: {
            ...product,
            image: primaryImage,
            isAvailable: product.stock > 0,
          },
        };
      })
      .filter((review): review is NonNullable<typeof review> => Boolean(review));

    const fullCommunityReviews =
      dedicatedVideoItems.length > 0
        ? dedicatedVideoItems
        : configuredReviews.length > 0
          ? configuredReviews
          : defaultShowcaseReviews;

    return {
      content,
      featuredProducts,
      newArrivals,
      bestSellers,
      nanoplastiaProducts,
      communityReviews: fullCommunityReviews,
      communityTitle: (content as { communityTitle?: string | null } | null)?.communityTitle ?? null,
      communitySubtitle: (content as { communitySubtitle?: string | null } | null)?.communitySubtitle ?? null,
      currencyCode: config.currencyCode,
      storeName: config.storeName,
      whatsappNumber: config.whatsappNumber,
      whatsappOrderEnabled: config.whatsappOrderEnabled,
      whatsappTemplates: config.whatsappTemplates,
      freeDeliveryThreshold: config.freeDeliveryThreshold,
      estimatedDeliveryInside: config.estimatedDeliveryInside,
      estimatedDeliveryOutside: config.estimatedDeliveryOutside,
    } as const;
  },
  ['home-page-data-v5'],
  { tags: ['products', 'homepage-content', 'shoppable-videos', 'config'], revalidate: 300 }
);

// ─── Skeleton: shown while HomeContent is streaming in ───────────────────────
// Matches the visual weight of the trust bar + first product grid section
// so there's no layout shift when real content arrives.
function HomeContentSkeleton() {
  return (
    <div className="animate-pulse" aria-hidden="true">
      {/* Best sellers grid placeholder (matches HomeContent order) */}
      <div className="py-16 md:py-20 lg:py-24 px-4 bg-[#FDFCFB]">
        <div className="max-w-7xl mx-auto space-y-10 md:space-y-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="h-8 bg-stone-200 rounded w-48" />
              <div className="h-4 bg-stone-200 rounded w-72" />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 md:gap-8">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="space-y-4">
                <div className="aspect-[3/4] rounded-2xl bg-stone-200" />
                <div className="h-4 bg-stone-200 rounded w-3/4" />
                <div className="h-4 bg-stone-200 rounded w-1/3" />
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* Trust bar placeholder */}
      <div className="bg-stone-900 overflow-hidden py-3.5 md:py-4 border-y border-stone-800">
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap justify-center md:justify-between items-center gap-6 md:gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-3 bg-stone-700 rounded-full w-28" />
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Async server component: all sections below hero ─────────────────────────
// Runs inside <Suspense fallback={<HomeContentSkeleton />}> in Home().
// Because it's a separate async component, it can take as long as needed
// without blocking the hero from painting.
async function HomeContent({ locale }: { locale: Locale }) {
  const t = (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);

  const homeData = await getCachedHomepageData();
  const {
    content,
    featuredProducts,
    newArrivals,
    bestSellers,
    nanoplastiaProducts,
    communityReviews,
    communityTitle,
    communitySubtitle,
    currencyCode: cachedCurrencyCode,
    storeName,
    whatsappNumber,
    whatsappOrderEnabled,
    whatsappTemplates,
    freeDeliveryThreshold,
    estimatedDeliveryInside,
    estimatedDeliveryOutside,
  } = homeData;

  const currencyCode = cachedCurrencyCode === 'USD' ? 'USD' : 'NPR';
  const formatPrice = (amount: number) => formatCurrency(amount, currencyCode);
  const waTemplates = resolveWhatsAppTemplates(whatsappTemplates);
  const nepalWhatsAppUrl = buildWhatsAppUrl(
    whatsappNumber,
    renderWhatsAppTemplate(waTemplates.conciergeHeroOrder, {
      storeName: storeName || 'Luxe Moon Nepal',
    })
  );

  return (
    <>
      {/* 2. Best Sellers — priorityCount=2 preloads first 2 images (above fold) */}
      {bestSellers.length > 0 && (
        <ProductGrid
          title={t('home.bestTitle')}
          subtitle={t('home.bestSubtitle')}
          products={bestSellers}
          href="/shop?filter=bestsellers"
          viewAllLabel={t('home.viewAll')}
          offerLabel={t('home.offer')}
          newLabel={t('home.newBadge')}
          currencyCode={currencyCode}
          priorityCount={2}
        />
      )}

      {/* 3. Trust Bar */}
      <div className="bg-stone-900 overflow-hidden py-3.5 md:py-4 border-y border-stone-800">
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap justify-center md:justify-between items-center gap-6 md:gap-4">
          <TrustItem icon={<Star className="w-4 h-4 text-amber-500" />} text={t('home.trustPremiumFormula')} />
          <TrustItem icon={<Truck className="w-4 h-4 text-amber-500" />} text={`Cash on Delivery • ${estimatedDeliveryInside} Valley`} />
          <TrustItem icon={<MessageCircle className="w-4 h-4 text-[#25D366]" />} text="Instant WhatsApp Ordering" />
          <TrustItem icon={<ShieldCheck className="w-4 h-4 text-amber-500" />} text={t('home.trustAuthentic')} />
        </div>
      </div>

      {/* 4. Brand Philosophy / Heritage */}
      <AnimateIn>
        <section className="py-16 md:py-20 lg:py-24 px-4 bg-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-96 h-96 bg-amber-50 rounded-full blur-3xl -mr-48 -mt-48 opacity-40" />
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-10 md:gap-16 items-center rounded-3xl border border-stone-200/70 bg-white/80 p-6 md:p-10 shadow-sm">
              <div className="relative aspect-[4/5] rounded-2xl overflow-hidden shadow-lg bg-stone-100 border border-stone-200/70">
              <Image
                src={optimizeImage(
                  (((content?.promotionalImages as string[]) || [])[0]) ||
                  'https://images.unsplash.com/photo-1527799820374-dcf8d9d4a388?q=80&w=1974&auto=format&fit=crop'
                )}
                className="object-cover"
                alt="Brand Story"
                fill
                quality={75}
                sizes="(max-width: 768px) 100vw, 50vw"
                loading="lazy"
              />
            </div>
            <div className="space-y-6 md:space-y-8">
              <div className="space-y-4">
                <span className="text-amber-600 font-semibold tracking-[0.2em] text-xs uppercase">
                  {(content as any)?.heritageSubtitle || t('home.heritageLabel')}
                </span>
                <h2 className="text-2xl md:text-3xl lg:text-4xl font-semibold text-stone-900 leading-tight tracking-tight whitespace-pre-line">
                  {(content as any)?.heritageTitle || (
                    <>
                      {t('home.heritageTitleLine1')} <br />
                      <span className="italic text-amber-700">{t('home.heritageTitleLine2')}</span>
                    </>
                  )}
                </h2>
                <div className="section-divider" />
                {(content as any)?.heritageBody ? (
                  <div
                    className="prose prose-base md:prose-lg max-w-none text-stone-600 prose-headings:font-serif prose-headings:text-stone-900 prose-a:text-amber-600"
                    dangerouslySetInnerHTML={{ __html: sanitizeAdminHtml((content as any).heritageBody) }}
                  />
                ) : (
                  <p className="text-stone-600 leading-relaxed text-base md:text-lg whitespace-pre-line">
                    {t('home.heritageBody')}
                  </p>
                )}
              </div>
              <Link
                href="/about"
                className="group inline-flex items-center gap-2 font-bold text-stone-900 border-b-2 border-amber-600 pb-1 hover:text-amber-700 transition-colors text-sm"
              >
                {t('home.readFullStory')}{' '}
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        </section>
      </AnimateIn>

      {/* 5. Nanoplastia / 3-Step Routine (dark section) */}
      {nanoplastiaProducts && nanoplastiaProducts.length > 0 && (
        <section className="py-16 md:py-20 lg:py-24 px-4 bg-gradient-to-b from-stone-900 to-stone-800 border-y border-stone-700/70 text-[#F6EFE7]">
          <div className="max-w-7xl mx-auto space-y-12 md:space-y-16">
            <AnimateIn className="text-center space-y-4">
              <span className="text-amber-500 font-semibold tracking-[0.2em] text-xs uppercase">
                {t('home.nanoLabel')}
              </span>
              <h2 className="text-2xl md:text-3xl lg:text-4xl font-semibold tracking-tight">
                {t('home.nanoTitle')}
              </h2>
              <p className="text-stone-400 max-w-lg mx-auto text-sm md:text-base">
                {t('home.nanoSubtitle')}
              </p>
              <div className="section-divider mx-auto !bg-amber-600" />
            </AnimateIn>
            <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 md:gap-10">
              {nanoplastiaProducts.map((p, i) => {
                const derivedDiscount =
                  p.discountPercent && p.discountPercent > 0 && isDiscountActive(p.discountStart, p.discountEnd)
                    ? p.discountPercent
                    : p.originalPrice && p.originalPrice > p.priceInside
                    ? Math.max(1, Math.round(((p.originalPrice - p.priceInside) / p.originalPrice) * 100))
                    : 0;

                return (
                  <StaggerItem key={p.id} staggerIndex={i} className="group flex flex-col items-center text-center">
                    <Link
                      prefetch={i < 4 ? true : undefined}
                      href={`/products/${p.slug}`}
                      className="w-full relative aspect-[3/4] rounded-2xl overflow-hidden bg-stone-800 mb-4 md:mb-6 shadow-xl block card-premium border border-stone-700/60"
                    >
                      {p.images && p.images[0] && (
                        <Image
                          src={optimizeImage(p.images[0])}
                          className="object-cover group-hover:scale-105 transition-transform duration-700"
                          alt={p.name}
                          fill
                          quality={75}
                          sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, 33vw"
                          loading="lazy"
                        />
                      )}
                      {derivedDiscount > 0 && (
                        <span className="absolute top-4 left-4 bg-amber-500 text-white text-[10px] font-bold px-3 py-1 rounded-full shadow-lg z-10">
                          {derivedDiscount}% OFF
                        </span>
                      )}
                      <span className="absolute top-4 right-4 bg-stone-950/75 backdrop-blur-md text-amber-200 border border-white/15 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-widest z-10">
                        Step {i + 1}
                      </span>
                      <div className="absolute inset-0 bg-gradient-to-t from-stone-900/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                    </Link>
                    <h3 className="font-serif text-lg md:text-xl text-white mb-2 group-hover:text-amber-500 transition-colors">
                      {p.name}
                    </h3>
                    <div className="flex items-center justify-center gap-3 mb-4 md:mb-6">
                      <span className="font-bold text-amber-500 text-base md:text-lg">
                        {formatPrice(p.priceInside)}
                      </span>
                      {p.originalPrice && p.originalPrice > p.priceInside && (
                        <span className="text-stone-500 line-through text-sm">
                          {formatPrice(p.originalPrice)}
                        </span>
                      )}
                    </div>
                    <div className="w-full max-w-xs transition-all duration-300 opacity-100 translate-y-0 lg:opacity-0 lg:-translate-y-4 pointer-events-auto lg:pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto">
                      <QuickAddButton
                        product={p}
                        className="w-full py-3 bg-amber-600 text-white text-sm font-bold rounded-full flex items-center justify-center gap-2 hover:bg-amber-500 hover:scale-105 transition-all duration-300 shadow-lg shadow-amber-900/20 active:scale-[0.98]"
                      />
                    </div>
                  </StaggerItem>
                );
              })}
            </StaggerContainer>
            <div className="text-center">
              <Link
                href="/shop"
                className="inline-flex items-center gap-2 font-bold text-amber-500 border-b-2 border-amber-600/30 pb-1 hover:text-amber-400 transition-colors uppercase tracking-wider text-sm"
              >
                {t('home.shop3Step')} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 6. Featured Products */}
      {featuredProducts.length > 0 && (
        <ProductGrid
          title={t('home.featuredTitle')}
          subtitle={t('home.featuredSubtitle')}
          products={featuredProducts}
          href="/shop?filter=featured"
          viewAllLabel={t('home.viewAll')}
          offerLabel={t('home.offer')}
          newLabel={t('home.newBadge')}
          currencyCode={currencyCode}
          priorityCount={0}
        />
      )}

      {/* 7. New Arrivals */}
      {newArrivals.length > 0 && (
        <ProductGrid
          title={t('home.newTitle')}
          subtitle={t('home.newSubtitle')}
          products={newArrivals}
          href="/shop?filter=new"
          viewAllLabel={t('home.viewAll')}
          offerLabel={t('home.offer')}
          newLabel={t('home.newBadge')}
          currencyCode={currencyCode}
          priorityCount={0}
        />
      )}

      {/* 8. Campaign Banners */}
      {(content?.banners as any[])?.filter((b: any) => b?.image)?.length > 0 && (
        <AnimateIn>
          <section className="py-16 md:py-20 px-4 bg-white">
            <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
              {(content?.banners as any[])
                ?.filter((b: any) => b?.image)
                .map((banner: any, i: number) => (
                  <Link
                    key={i}
                    href={banner.link || '#'}
                    className="relative group overflow-hidden rounded-3xl aspect-[16/9] shadow-sm hover:shadow-lg transition-shadow duration-500 block bg-stone-100 border border-stone-200/70"
                  >
                    <Image
                      src={banner.image}
                      className="object-cover group-hover:scale-105 transition-transform duration-700"
                      alt={banner.title || 'Campaign Banner'}
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-black/10 group-hover:bg-black/30 transition-colors duration-500" />
                    <div className="absolute inset-0 flex items-center p-6 md:p-10">
                      <div className="max-w-xs space-y-3">
                        {banner.title && (
                          <h3 className="text-xl md:text-2xl font-semibold text-white leading-tight tracking-tight">
                            {banner.title}
                          </h3>
                        )}
                        {banner.link && (
                          <span className="inline-flex items-center gap-1 text-white text-xs font-bold border-b border-white pb-1 group-hover:gap-2 transition-all uppercase tracking-wider">
                            {t('home.exploreNow')} <ChevronRight className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
            </div>
          </section>
        </AnimateIn>
      )}

      {/* 9. Shoppable Community Video Showcase */}
      {communityReviews && communityReviews.length > 0 && (
        <section className="bg-[#FDFCFB]">
          <CommunitySlider
            reviews={communityReviews as any}
            currencyCode={currencyCode}
            sectionTitle={communityTitle}
            sectionSubtitle={communitySubtitle}
          />
        </section>
      )}

      {/* 9.5 Nepal WhatsApp & Nationwide Delivery Concierge */}
      <section className="py-14 px-4 bg-[#FDFCFB]">
        <div className="max-w-7xl mx-auto rounded-3xl bg-gradient-to-r from-[#1C1917] via-[#2C1E14] to-[#3D2616] text-white p-8 md:p-12 shadow-xl border border-stone-800 flex flex-col lg:flex-row items-center justify-between gap-8">
          <div className="space-y-3 max-w-2xl text-center lg:text-left">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">
              <MessageCircle className="w-4 h-4" /> Nepal Concierge &amp; Fast Dispatch
            </span>
            <h2 className="font-serif text-2xl md:text-4xl font-semibold tracking-tight">
              Need Help Choosing Your Haircare Routine?
            </h2>
            <p className="text-stone-300 text-sm md:text-base leading-relaxed">
              Order directly on WhatsApp in 30 seconds or pay via Cash on Delivery / Fonepay QR. Inside Kathmandu Valley: {estimatedDeliveryInside} • Outside Valley (77 Districts): {estimatedDeliveryOutside}. Free delivery above {formatPrice(freeDeliveryThreshold)}.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            {whatsappOrderEnabled !== false && (
              <a
                href={nepalWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-7 py-4 rounded-2xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all whitespace-nowrap"
              >
                <MessageCircle className="w-5 h-5" /> Order on WhatsApp
              </a>
            )}
            <Link
              href="/products/nano-botox-3-step-combo"
              className="px-7 py-4 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap"
            >
              Shop 3-Step Combo <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* 10. Brand Values Grid */}
      <section className="py-16 md:py-20 lg:py-24 px-4 bg-stone-900 text-[#F6EFE7]">
        <StaggerContainer className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-12 text-center">
          <StaggerItem staggerIndex={0} className="space-y-4">
            <div className="w-14 h-14 md:w-16 md:h-16 bg-amber-600/10 rounded-full flex items-center justify-center mx-auto mb-4 md:mb-6">
              <Zap className="w-7 h-7 md:w-8 md:h-8 text-amber-500" />
            </div>
            <h3 className="text-xl md:text-2xl font-semibold tracking-tight">{t('home.quickAbsorption')}</h3>
            <p className="text-stone-400 leading-relaxed text-sm md:text-base">{t('home.quickAbsorptionBody')}</p>
          </StaggerItem>
          <StaggerItem staggerIndex={1} className="space-y-4">
            <div className="w-14 h-14 md:w-16 md:h-16 bg-amber-600/10 rounded-full flex items-center justify-center mx-auto mb-4 md:mb-6">
              <ShieldCheck className="w-7 h-7 md:w-8 md:h-8 text-amber-500" />
            </div>
            <h3 className="text-xl md:text-2xl font-semibold tracking-tight">{t('home.cleanIngredients')}</h3>
            <p className="text-stone-400 leading-relaxed text-sm md:text-base">{t('home.cleanIngredientsBody')}</p>
          </StaggerItem>
          <StaggerItem staggerIndex={2} className="space-y-4">
            <div className="w-14 h-14 md:w-16 md:h-16 bg-amber-600/10 rounded-full flex items-center justify-center mx-auto mb-4 md:mb-6">
              <Star className="w-7 h-7 md:w-8 md:h-8 text-amber-500" />
            </div>
            <h3 className="text-xl md:text-2xl font-semibold tracking-tight">{t('home.professionalCare')}</h3>
            <p className="text-stone-400 leading-relaxed text-sm md:text-base">{t('home.professionalCareBody')}</p>
          </StaggerItem>
        </StaggerContainer>
      </section>
    </>
  );
}

// ─── Page entry point ─────────────────────────────────────────────────────────
// ISR: Next.js pre-renders this page at build time and re-renders every 5 min.
// Hero is populated from the cached DB read (getCachedHeroSlides).
// Everything else streams in via Suspense.
export default async function Home() {
  // Use DEFAULT_LOCALE for ISR — client-side locale switching still works
  // because Providers.tsx reads the locale cookie on hydration.
  const locale: Locale = DEFAULT_LOCALE;
  const heroSlides = await getCachedHeroSlides();
  const slides = heroSlides.length > 0 ? heroSlides : [DEFAULT_HERO_SLIDE];

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#FDFCFB] via-[#FBF7F2] to-[#F6EFE7]">
      {/* Hero: renders immediately — no product DB query blocking it */}
      <HeroSlider slides={slides} />

      {/* Products stream in: skeleton shows instantly, real data follows */}
      <Suspense fallback={<HomeContentSkeleton />}>
        <HomeContent locale={locale} />
      </Suspense>
    </div>
  );
}

// ─── Helper components ────────────────────────────────────────────────────────

function TrustItem({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-2 text-stone-300">
      {icon}
      <span className="text-[10px] md:text-xs font-semibold uppercase tracking-widest">{text}</span>
    </div>
  );
}

function ProductGrid({
  title,
  subtitle,
  products,
  href,
  viewAllLabel,
  offerLabel,
  newLabel,
  currencyCode,
  priorityCount = 0,
}: {
  title: string;
  subtitle: string;
  products: any[];
  href: string;
  viewAllLabel: string;
  offerLabel: string;
  newLabel: string;
  currencyCode: 'USD' | 'NPR';
  /** Number of images from the top of the list to load with high priority (LCP optimisation). */
  priorityCount?: number;
}) {
  return (
    <section className="py-16 md:py-20 lg:py-24 px-4 bg-[#FDFCFB]">
      <div className="max-w-7xl mx-auto space-y-10 md:space-y-14">
        <AnimateIn className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-3">
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-semibold text-stone-900 leading-tight tracking-tight">
              {title}
            </h2>
            <p className="text-stone-500 max-w-lg text-sm md:text-base">{subtitle}</p>
          </div>
          <Link
            href={href}
            className="group inline-flex items-center gap-2 font-bold text-stone-900 border-b-2 border-stone-200 pb-1 hover:border-amber-600 transition-all text-sm uppercase tracking-wider"
          >
            {viewAllLabel} <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </AnimateIn>

        <StaggerContainer className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 md:gap-8">
          {products.map((p, i) => (
            <StaggerItem key={p.id} staggerIndex={i}>
              <Link prefetch={i < 4 ? true : undefined} href={`/products/${p.slug}`} className="block group rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-4">
                <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-stone-100 mb-4 shadow-sm group-hover:shadow-lg transition-shadow duration-300 border border-stone-200/70">
                  {p.images && p.images[0] && (
                    <Image
                      src={optimizeImage(p.images[0])}
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                      alt={p.name}
                      fill
                      quality={75}
                      sizes="(max-width: 640px) 50vw, 25vw"
                      // First `priorityCount` images are above the fold — preload them for LCP
                      priority={i < priorityCount}
                      loading={i < priorityCount ? 'eager' : 'lazy'}
                    />
                  )}
                  {p.originalPrice && p.originalPrice > p.priceInside && (
                    <span className="absolute top-3 left-3 bg-amber-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-md z-10">
                      {offerLabel}
                    </span>
                  )}
                  {p.isNew && (
                    <span className="absolute top-3 right-3 bg-stone-900 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow-md z-10 uppercase tracking-widest">
                      {newLabel}
                    </span>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 transition-colors duration-300" />
                </div>
                <div className="space-y-1.5 px-1">
                  <h3 className="font-serif text-[15px] md:text-base font-medium text-stone-900 line-clamp-2 min-h-[2.5rem] group-hover:text-amber-800 transition-colors leading-snug">
                    {p.name}
                  </h3>
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-stone-900 text-sm">
                      {formatCurrency(p.priceInside, currencyCode)}
                    </span>
                    {p.originalPrice && p.originalPrice > p.priceInside && (
                      <span className="text-stone-400 line-through text-xs font-medium">
                        {formatCurrency(p.originalPrice, currencyCode)}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            </StaggerItem>
          ))}
        </StaggerContainer>
      </div>
    </section>
  );
}
