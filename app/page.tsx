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
import { sanitizeExternalHref } from '@/lib/security';
import { buildWhatsAppUrl, renderWhatsAppTemplate, resolveWhatsAppTemplates } from '@/lib/whatsapp';
import {
  filterActiveHeroSlides,
  normalizeHomepageSections,
  type HeroSlideConfig,
  type HomepageSectionConfig,
} from '@/lib/homepage-sections';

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
const DEFAULT_HERO_SLIDE: HeroSlideConfig = {
  image: '/hero/hero-combo-desktop.webp',
  mobileImage: '/hero/hero-combo-mobile.webp',
  title: 'Nano Botox 4-in-1',
  subtitle:
    'Shampoo + Hair Mask + Hair Serum. Salon-grade Korean care for stronger, smoother, shinier hair.',
  link: '/products/nano-botox-3-step-combo',
  buttonText: 'BUY NOW',
  theme: 'light',
  mediaType: 'image',
  mediaPosition: 'right',
  focalPoint: 'center',
  layout: 'banner',
  isActive: true,
};

// ─── FAST PATH: Only hero slides — single tiny select, ~50ms on warm cache ───
// Keeps completely separate from the heavy product queries so the hero renders
// even while the rest of the page is still loading.
const getCachedHeroSlides = unstable_cache(
  async () => {
    const content = await prisma.homepageContent.findUnique({
      where: { id: 1 },
      select: { heroSlides: true, heroAutoplayMs: true },
    });
    return {
      slides: filterActiveHeroSlides(content?.heroSlides),
      autoplayMs: typeof content?.heroAutoplayMs === 'number' ? content.heroAutoplayMs : 6500,
    };
  },
  ['home-hero-slides-v2'],
  { tags: ['homepage-content'], revalidate: 300 }
);

async function getSafeHeroSlides() {
  try {
    return await getCachedHeroSlides();
  } catch {
    return { slides: [] as HeroSlideConfig[], autoplayMs: 6500 };
  }
}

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
      sectionsConfig: normalizeHomepageSections((content as { sectionsConfig?: unknown } | null)?.sectionsConfig),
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
    sectionsConfig,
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

  const renderSection = (section: HomepageSectionConfig) => {
    if (!section.isVisible) return null;

    switch (section.key) {
      case 'bestSellers':
        if (!bestSellers.length) return null;
        return (
          <ProductGrid
            key="bestSellers"
            id="best-sellers"
            title={section.heading || t('home.bestTitle')}
            subtitle={section.subheading || t('home.bestSubtitle')}
            products={bestSellers}
            href={section.ctaHref || '/shop?filter=bestsellers'}
            viewAllLabel={section.ctaLabel || t('home.viewAll')}
            offerLabel={t('home.offer')}
            newLabel={t('home.newBadge')}
            currencyCode={currencyCode}
            priorityCount={2}
          />
        );

      case 'trustBar':
        return (
          <div key="trustBar" className="mt-6 md:mt-10 bg-[#2E1F15] overflow-hidden py-3.5 md:py-4 border-y border-stone-800">
            <div className="lm-container flex flex-wrap justify-center md:justify-between items-center gap-4 md:gap-6">
              <TrustItem icon={<Star className="w-4 h-4 text-[#C68A3C]" />} text={t('home.trustPremiumFormula')} />
              <TrustItem icon={<Truck className="w-4 h-4 text-[#C68A3C]" />} text={`Cash on Delivery • ${estimatedDeliveryInside} Valley`} />
              <TrustItem icon={<MessageCircle className="w-4 h-4 text-[#25D366]" />} text="Instant WhatsApp Ordering" />
              <TrustItem icon={<ShieldCheck className="w-4 h-4 text-[#C68A3C]" />} text={t('home.trustAuthentic')} />
            </div>
          </div>
        );

      case 'heritage':
        return (
          <AnimateIn key="heritage">
            <section id="heritage" className="lm-section-top pb-8 md:pb-12 bg-[#FDFCFB] relative overflow-hidden scroll-anchor">
              <div className="lm-container grid grid-cols-1 md:grid-cols-12 gap-[clamp(24px,4vw,64px)] items-center">
                <div className="md:col-span-5 lg:col-span-5">
                  <div className="relative aspect-[4/5] rounded-[20px] overflow-hidden bg-[#FBF7F1] p-3 border border-stone-200/75 shadow-[var(--lm-shadow-soft)]">
                    <Image
                      src={optimizeImage(
                        (((content?.promotionalImages as string[]) || [])[0]) ||
                          '/products/mask.jpg'
                      )}
                      className="object-contain p-1"
                      alt="Luxe Moon Brand Heritage"
                      fill
                      quality={85}
                      sizes="(max-width: 768px) 100vw, 42vw"
                      loading="lazy"
                    />
                  </div>
                </div>
                <div className="md:col-span-7 lg:col-span-7 space-y-5 md:space-y-6">
                  <div className="space-y-3.5">
                    <span className="text-[#A8611E] font-semibold tracking-[0.2em] text-xs uppercase block">
                      {(content as any)?.heritageSubtitle || t('home.heritageLabel')}
                    </span>
                    <h2 className="text-2xl md:text-3xl lg:text-4xl font-serif font-semibold text-[#2E1F15] leading-tight tracking-tight whitespace-pre-line">
                      {section.heading || (content as any)?.heritageTitle || (
                        <>
                          {t('home.heritageTitleLine1')} <br />
                          <span className="italic text-amber-700">{t('home.heritageTitleLine2')}</span>
                        </>
                      )}
                    </h2>
                    <div className="section-divider" />
                    {(content as any)?.heritageBody ? (
                      <div
                        className="prose prose-base max-w-none text-[#5C3A21]/90 prose-headings:font-serif prose-headings:text-[#2E1F15] prose-a:text-amber-700"
                        dangerouslySetInnerHTML={{ __html: sanitizeAdminHtml((content as any).heritageBody) }}
                      />
                    ) : (
                      <p className="text-[#5C3A21]/90 leading-relaxed text-base md:text-lg whitespace-pre-line">
                        {t('home.heritageBody')}
                      </p>
                    )}
                  </div>
                  <Link
                    href={section.ctaHref || '/about'}
                    className="group inline-flex items-center gap-2 font-bold text-[#2E1F15] border-b-2 border-[#C68A3C] pb-1 hover:text-amber-700 transition-colors text-sm"
                  >
                    {section.ctaLabel || t('home.readFullStory')}{' '}
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </Link>
                </div>
              </div>
            </section>
          </AnimateIn>
        );

      case 'threeStep':
        if (!nanoplastiaProducts || nanoplastiaProducts.length === 0) return null;
        return (
          <section
            key="threeStep"
            id="three-step-routine"
            className="py-[clamp(40px,4.5vw,72px)] bg-gradient-to-b from-[#2E1F15] to-[#1F150E] border-y border-stone-800 text-[#F6EFE7] scroll-anchor"
          >
            <div className="lm-container space-y-[var(--space-heading)]">
              <AnimateIn className="text-center space-y-3">
                <span className="text-[#E6AD6E] font-semibold tracking-[0.2em] text-xs uppercase block">
                  {t('home.nanoLabel')}
                </span>
                <h2 className="text-2xl md:text-3xl lg:text-4xl font-serif font-semibold tracking-tight text-white">
                  {section.heading || t('home.nanoTitle')}
                </h2>
                <p className="text-stone-300 max-w-lg mx-auto text-sm md:text-base">
                  {section.subheading || t('home.nanoSubtitle')}
                </p>
                <div className="section-divider mx-auto !bg-[#C68A3C]" />
              </AnimateIn>
              <StaggerContainer className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--space-card)] md:gap-6">
                {nanoplastiaProducts.map((p, i) => {
                  const derivedDiscount =
                    p.discountPercent && p.discountPercent > 0 && isDiscountActive(p.discountStart, p.discountEnd)
                      ? p.discountPercent
                      : p.originalPrice && p.originalPrice > p.priceInside
                      ? Math.max(1, Math.round(((p.originalPrice - p.priceInside) / p.originalPrice) * 100))
                      : 0;

                  return (
                    <StaggerItem key={p.id} staggerIndex={i} className="group flex flex-col items-center text-center bg-white/5 rounded-[20px] p-4 border border-white/10">
                      <Link
                        prefetch={i < 4 ? true : undefined}
                        href={`/products/${p.slug}`}
                        className="w-full relative aspect-[4/5] rounded-2xl overflow-hidden bg-[#FBF7F1] p-2 mb-4 shadow-md block border border-stone-200/30"
                      >
                        {p.images && p.images[0] && (
                          <Image
                            src={optimizeImage(p.images[0])}
                            className="object-contain p-1 group-hover:scale-[1.03] transition-transform duration-500"
                            alt={p.name}
                            fill
                            quality={85}
                            sizes="(max-width: 640px) 100vw, 33vw"
                            loading="lazy"
                          />
                        )}
                        {derivedDiscount > 0 && (
                          <span className="absolute top-2 left-2 bg-[#C68A3C] text-white text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm z-10">
                            {derivedDiscount}% OFF
                          </span>
                        )}
                        <span className="absolute top-2 right-2 bg-[#2E1F15]/85 backdrop-blur-md text-amber-200 border border-white/15 text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider z-10">
                          Step {i + 1}
                        </span>
                      </Link>
                      <h3 className="font-serif text-base md:text-lg text-white line-clamp-2 min-h-[2.6em] mb-1.5 group-hover:text-[#E6AD6E] transition-colors">
                        {p.name}
                      </h3>
                      <div className="flex items-center justify-center gap-3 mb-3.5">
                        <span className="font-bold text-[#E6AD6E] text-base">
                          {formatPrice(p.priceInside)}
                        </span>
                        {p.originalPrice && p.originalPrice > p.priceInside && (
                          <span className="text-stone-300/80 line-through text-xs">
                            {formatPrice(p.originalPrice)}
                          </span>
                        )}
                      </div>
                      <div className="w-full mt-auto">
                        <QuickAddButton
                          product={p}
                          className="w-full py-2.5 bg-[#C68A3C] text-white text-xs sm:text-sm font-bold rounded-full flex items-center justify-center gap-2 hover:bg-[#A8611E] transition-colors shadow-md active:scale-[0.98]"
                        />
                      </div>
                    </StaggerItem>
                  );
                })}
              </StaggerContainer>
              <div className="text-center pt-1">
                <Link
                  href={section.ctaHref || '/shop'}
                  className="inline-flex items-center gap-2 font-bold text-[#E6AD6E] border-b-2 border-[#C68A3C]/50 pb-1 hover:text-amber-300 transition-colors uppercase tracking-wider text-xs sm:text-sm"
                >
                  {section.ctaLabel || t('home.shop3Step')} <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </section>
        );

      case 'featuredCollections':
        if (!featuredProducts.length) return null;
        return (
          <ProductGrid
            key="featuredCollections"
            id="featured-collections"
            title={section.heading || t('home.featuredTitle')}
            subtitle={section.subheading || t('home.featuredSubtitle')}
            products={featuredProducts}
            href={section.ctaHref || '/shop?filter=featured'}
            viewAllLabel={section.ctaLabel || t('home.viewAll')}
            offerLabel={t('home.offer')}
            newLabel={t('home.newBadge')}
            currencyCode={currencyCode}
            priorityCount={0}
          />
        );

      case 'newArrivals':
        if (!newArrivals.length) return null;
        return (
          <ProductGrid
            key="newArrivals"
            id="new-arrivals"
            title={section.heading || t('home.newTitle')}
            subtitle={section.subheading || t('home.newSubtitle')}
            products={newArrivals}
            href={section.ctaHref || '/shop?filter=new'}
            viewAllLabel={section.ctaLabel || t('home.viewAll')}
            offerLabel={t('home.offer')}
            newLabel={t('home.newBadge')}
            currencyCode={currencyCode}
            priorityCount={0}
          />
        );

      case 'banners': {
        const activeBanners = (content?.banners as any[])?.filter((b: any) => b?.image) || [];
        if (activeBanners.length === 0) return null;
        return (
          <AnimateIn key="banners">
            <section id="campaign-banners" className="lm-section-top pb-6 bg-[#FDFCFB] scroll-anchor">
              <div className="lm-container grid grid-cols-1 md:grid-cols-2 gap-[var(--space-card)] md:gap-6">
                {activeBanners.map((banner: any, i: number) => (
                  <Link
                    key={i}
                    href={sanitizeExternalHref(banner.link) || '/shop'}
                    className="relative group overflow-hidden rounded-[20px] aspect-[16/9] shadow-[var(--lm-shadow-soft)] hover:shadow-lg transition-shadow duration-300 block bg-[#FBF7F1] border border-stone-200/75"
                  >
                    <Image
                      src={optimizeImage(banner.image)}
                      className="object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      alt={banner.title || 'Campaign Banner'}
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/25 to-transparent group-hover:from-black/65 transition-colors duration-300" />
                    <div className="absolute inset-0 flex items-center p-6 md:p-8">
                      <div className="max-w-xs space-y-2.5">
                        {banner.title && (
                          <h3 className="text-xl md:text-2xl font-serif font-semibold text-white leading-tight tracking-tight">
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
        );
      }

      case 'community':
        if (!communityReviews || communityReviews.length === 0) return null;
        return (
          <CommunitySlider
            key="community"
            reviews={communityReviews as any}
            currencyCode={currencyCode}
            sectionTitle={section.heading || communityTitle}
            sectionSubtitle={section.subheading || communitySubtitle}
          />
        );

      case 'concierge':
        return (
          <section key="concierge" id="nepal-concierge" className="lm-section-top pb-10 md:pb-12 bg-[#FDFCFB] scroll-anchor">
            <div className="lm-container rounded-[24px] bg-gradient-to-r from-[#1C1511] via-[#2E1F15] to-[#3D2616] text-white p-7 md:p-11 shadow-[var(--lm-shadow-soft)] border border-stone-800 flex flex-col lg:flex-row items-center justify-between gap-6 lg:gap-8">
              <div className="space-y-2.5 max-w-2xl text-center lg:text-left">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">
                  <MessageCircle className="w-4 h-4" /> Nepal Concierge &amp; Fast Dispatch
                </span>
                <h2 className="font-serif text-2xl md:text-3xl lg:text-4xl font-semibold tracking-tight">
                  {section.heading || 'Need Help Choosing Your Haircare Routine?'}
                </h2>
                <p className="text-stone-300 text-sm md:text-base leading-relaxed">
                  {section.subheading ||
                    `Order directly on WhatsApp in 30 seconds or pay via Cash on Delivery / Fonepay QR. Inside Kathmandu Valley: ${estimatedDeliveryInside} • Outside Valley (77 Districts): ${estimatedDeliveryOutside}. Free delivery above ${formatPrice(freeDeliveryThreshold)}.`}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
                {whatsappOrderEnabled !== false && (
                  <a
                    href={nepalWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-7 py-3.5 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all whitespace-nowrap"
                  >
                    <MessageCircle className="w-5 h-5" /> Order on WhatsApp
                  </a>
                )}
                <Link
                  href={section.ctaHref || '/products/nano-botox-3-step-combo'}
                  className="px-7 py-3.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/25 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                >
                  {section.ctaLabel || 'Shop 3-Step Combo'} <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </section>
        );

      case 'brandValues':
        return (
          <section key="brandValues" id="brand-values" className="py-[clamp(44px,4.8vw,72px)] bg-[#2E1F15] text-[#F6EFE7] scroll-anchor">
            <StaggerContainer className="lm-container grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10 text-center">
              <StaggerItem staggerIndex={0} className="space-y-3">
                <div className="w-14 h-14 bg-[#C68A3C]/15 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Zap className="w-7 h-7 text-[#E6AD6E]" />
                </div>
                <h3 className="font-serif text-xl md:text-2xl font-semibold tracking-tight text-white">{t('home.quickAbsorption')}</h3>
                <p className="text-stone-300 leading-relaxed text-sm md:text-base">{t('home.quickAbsorptionBody')}</p>
              </StaggerItem>
              <StaggerItem staggerIndex={1} className="space-y-3">
                <div className="w-14 h-14 bg-[#C68A3C]/15 rounded-full flex items-center justify-center mx-auto mb-3">
                  <ShieldCheck className="w-7 h-7 text-[#E6AD6E]" />
                </div>
                <h3 className="font-serif text-xl md:text-2xl font-semibold tracking-tight text-white">{t('home.cleanIngredients')}</h3>
                <p className="text-stone-300 leading-relaxed text-sm md:text-base">{t('home.cleanIngredientsBody')}</p>
              </StaggerItem>
              <StaggerItem staggerIndex={2} className="space-y-3">
                <div className="w-14 h-14 bg-[#C68A3C]/15 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Star className="w-7 h-7 text-[#E6AD6E]" />
                </div>
                <h3 className="font-serif text-xl md:text-2xl font-semibold tracking-tight text-white">{t('home.professionalCare')}</h3>
                <p className="text-stone-300 leading-relaxed text-sm md:text-base">{t('home.professionalCareBody')}</p>
              </StaggerItem>
            </StaggerContainer>
          </section>
        );

      default:
        return null;
    }
  };

  return <>{sectionsConfig.map((section) => renderSection(section))}</>;
}

// ─── Page entry point ─────────────────────────────────────────────────────────
// ISR: Next.js pre-renders this page at build time and re-renders every 5 min.
// Hero is populated from the cached DB read (getCachedHeroSlides).
// Everything else streams in via Suspense.
export default async function Home() {
  // Use DEFAULT_LOCALE for ISR — client-side locale switching still works
  // because Providers.tsx reads the locale cookie on hydration.
  const locale: Locale = DEFAULT_LOCALE;
  const heroData = await getSafeHeroSlides();
  const slides = heroData.slides.length > 0 ? heroData.slides : [DEFAULT_HERO_SLIDE];

  return (
    <div className="min-h-screen bg-[#FDFCFB]">
      {/* Hero: renders immediately — no product DB query blocking it */}
      <HeroSlider slides={slides} autoplayMs={heroData.autoplayMs} />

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
    <div className="flex items-center gap-2 text-stone-200">
      {icon}
      <span className="text-[10px] md:text-xs font-semibold uppercase tracking-widest">{text}</span>
    </div>
  );
}

function ProductGrid({
  id,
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
  id: string;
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
    <section id={id} className="lm-section-top pb-6 md:pb-8 bg-[#FDFCFB] scroll-anchor">
      <div className="lm-container space-y-[var(--space-heading)]">
        <AnimateIn className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="font-serif text-2xl md:text-3xl lg:text-[36px] font-semibold text-[#2E1F15] leading-tight tracking-tight">
              {title}
            </h2>
            <p className="text-[#5C3A21]/80 max-w-lg text-sm md:text-base">{subtitle}</p>
          </div>
          <Link
            href={href}
            className="group inline-flex items-center gap-2 font-bold text-[#2E1F15] border-b-2 border-stone-300 pb-1 hover:border-[#C68A3C] transition-all text-xs sm:text-sm uppercase tracking-wider self-start sm:self-end shrink-0"
          >
            {viewAllLabel} <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </AnimateIn>

        <StaggerContainer className="flex overflow-x-auto snap-x snap-mandatory gap-3.5 pb-2 -mx-1 px-1 no-scrollbar sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-[var(--space-card)] sm:overflow-visible sm:pb-0 sm:mx-0 sm:px-0">
          {products.map((p, i) => (
            <StaggerItem key={p.id} staggerIndex={i} className="w-[68%] xs:w-[58%] shrink-0 snap-start sm:w-auto sm:shrink">
              <Link
                prefetch={i < 4 ? true : undefined}
                href={`/products/${p.slug}`}
                className="block group rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C68A3C] focus-visible:ring-offset-4"
              >
                <div className="relative aspect-[4/5] rounded-[20px] overflow-hidden bg-[#FBF7F1] p-2 mb-3 shadow-[var(--lm-shadow-soft)] group-hover:shadow-lg transition-shadow duration-300 border border-stone-200/75">
                  {p.images && p.images[0] && (
                    <Image
                      src={optimizeImage(p.images[0])}
                      className="object-contain p-1 group-hover:scale-[1.03] transition-transform duration-500"
                      alt={p.name}
                      fill
                      quality={85}
                      sizes="(max-width: 640px) 68vw, (max-width: 1024px) 50vw, 25vw"
                      priority={i < priorityCount}
                      loading={i < priorityCount ? 'eager' : 'lazy'}
                    />
                  )}
                  {p.originalPrice && p.originalPrice > p.priceInside && (
                    <span className="absolute top-2.5 left-2.5 bg-[#C68A3C] text-white text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm z-10">
                      {offerLabel}
                    </span>
                  )}
                  {p.isNew && (
                    <span className="absolute top-2.5 right-2.5 bg-[#2E1F15] text-white text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm z-10 uppercase tracking-wider">
                      {newLabel}
                    </span>
                  )}
                </div>
                <div className="space-y-1 px-0.5">
                  <h3 className="font-serif text-[15px] md:text-base font-medium text-[#2E1F15] line-clamp-2 min-h-[2.6em] group-hover:text-[#A8611E] transition-colors leading-snug">
                    {p.name}
                  </h3>
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-[#2E1F15] text-sm">
                      {formatCurrency(p.priceInside, currencyCode)}
                    </span>
                    {p.originalPrice && p.originalPrice > p.priceInside && (
                      <span className="text-[#6E5644] line-through text-xs font-medium">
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
