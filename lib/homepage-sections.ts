import { sanitizeExternalHref } from './security';

export type HeroSlideTheme = 'dark' | 'light';
export type HeroMediaType = 'image' | 'video';
export type HeroMediaPosition = 'left' | 'right';
export type HeroSlideLayout = 'showcase' | 'banner';
export type HeroFocalPoint = 'center' | 'top' | 'bottom' | 'left' | 'right';
export type HeroTextBackdrop = 'none' | 'soft';

export interface HeroSlideConfig {
  image: string;
  mobileImage?: string;
  mediaType?: HeroMediaType;
  videoUrl?: string;
  posterUrl?: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  link: string;
  buttonText: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  theme?: HeroSlideTheme;
  mediaPosition?: HeroMediaPosition;
  focalPoint?: HeroFocalPoint;
  textBackdrop?: HeroTextBackdrop;
  layout?: HeroSlideLayout;
  isActive?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
}

export type HomepageSectionKey =
  | 'bestSellers'
  | 'trustBar'
  | 'heritage'
  | 'threeStep'
  | 'featuredCollections'
  | 'newArrivals'
  | 'banners'
  | 'community'
  | 'concierge'
  | 'brandValues';

export interface HomepageSectionConfig {
  key: HomepageSectionKey;
  label: string;
  isVisible: boolean;
  sortOrder: number;
  heading?: string;
  subheading?: string;
  ctaLabel?: string;
  ctaHref?: string;
}

export const DEFAULT_HOMEPAGE_SECTIONS: HomepageSectionConfig[] = [
  { key: 'bestSellers', label: 'Best Sellers Rail', isVisible: true, sortOrder: 0 },
  { key: 'trustBar', label: 'Nepal Trust Bar', isVisible: true, sortOrder: 1 },
  { key: 'heritage', label: 'Heritage / Brand Philosophy', isVisible: true, sortOrder: 2 },
  { key: 'threeStep', label: 'Nano Botox 3-Step Routine', isVisible: true, sortOrder: 3 },
  { key: 'featuredCollections', label: 'Featured Collections Rail', isVisible: true, sortOrder: 4 },
  { key: 'newArrivals', label: 'New Arrivals Rail', isVisible: true, sortOrder: 5 },
  { key: 'banners', label: 'Promotional Campaign Banners', isVisible: false, sortOrder: 6 },
  { key: 'community', label: 'Loved by the Community Showcase', isVisible: true, sortOrder: 7 },
  { key: 'concierge', label: 'WhatsApp & Nepal Delivery Concierge', isVisible: true, sortOrder: 8 },
  { key: 'brandValues', label: 'Brand Values Band', isVisible: true, sortOrder: 9 },
];

const DEFAULT_SECTION_MAP = new Map<HomepageSectionKey, HomepageSectionConfig>(
  DEFAULT_HOMEPAGE_SECTIONS.map((s) => [s.key, s])
);

function cleanShortText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
}

function parseIsoDateOrNull(val: unknown): string | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  const parsed = new Date(val.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function sanitizeHeroSlide(raw: unknown): HeroSlideConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const mediaType: HeroMediaType = s.mediaType === 'video' ? 'video' : 'image';
  const theme: HeroSlideTheme = s.theme === 'light' ? 'light' : 'dark';
  const mediaPosition: HeroMediaPosition = s.mediaPosition === 'left' ? 'left' : 'right';
  const layout: HeroSlideLayout = s.layout === 'banner' ? 'banner' : 'showcase';
  const validFocals = new Set(['center', 'top', 'bottom', 'left', 'right']);
  const focalPoint: HeroFocalPoint =
    typeof s.focalPoint === 'string' && validFocals.has(s.focalPoint)
      ? (s.focalPoint as HeroFocalPoint)
      : 'center';
  const textBackdrop: HeroTextBackdrop = s.textBackdrop === 'soft' ? 'soft' : 'none';

  const safeImage = sanitizeExternalHref(typeof s.image === 'string' ? s.image : null) || '';
  const safeMobileImage = sanitizeExternalHref(typeof s.mobileImage === 'string' ? s.mobileImage : null) || '';
  const safeVideoUrl = sanitizeExternalHref(typeof s.videoUrl === 'string' ? s.videoUrl : null) || '';
  const safePosterUrl = sanitizeExternalHref(typeof s.posterUrl === 'string' ? s.posterUrl : null) || '';

  return {
    image: safeImage,
    ...(safeMobileImage ? { mobileImage: safeMobileImage } : {}),
    mediaType,
    ...(safeVideoUrl ? { videoUrl: safeVideoUrl } : {}),
    ...(safePosterUrl ? { posterUrl: safePosterUrl } : {}),
    ...(cleanShortText(s.eyebrow, 80) ? { eyebrow: cleanShortText(s.eyebrow, 80) } : {}),
    title: cleanShortText(s.title, 140),
    subtitle: cleanShortText(s.subtitle, 320),
    link: sanitizeExternalHref(typeof s.link === 'string' ? s.link : null) || '/shop',
    buttonText: cleanShortText(s.buttonText, 50) || 'BUY NOW',
    ...(cleanShortText(s.secondaryLabel, 50)
      ? {
          secondaryLabel: cleanShortText(s.secondaryLabel, 50),
          secondaryHref:
            sanitizeExternalHref(typeof s.secondaryHref === 'string' ? s.secondaryHref : null) || '/shop',
        }
      : {}),
    theme,
    mediaPosition,
    focalPoint,
    textBackdrop,
    layout,
    isActive: s.isActive !== false,
    startsAt: parseIsoDateOrNull(s.startsAt),
    endsAt: parseIsoDateOrNull(s.endsAt),
  };
}

export function filterActiveHeroSlides(
  rawSlides: unknown,
  now = new Date()
): HeroSlideConfig[] {
  if (!Array.isArray(rawSlides)) return [];
  const nowMs = now.getTime();
  return rawSlides
    .map(sanitizeHeroSlide)
    .filter((slide): slide is HeroSlideConfig => {
      if (!slide) return false;
      if (slide.isActive === false) return false;
      const hasMedia =
        slide.mediaType === 'video'
          ? Boolean(slide.videoUrl || slide.posterUrl || slide.image || slide.mobileImage)
          : Boolean(slide.image || slide.mobileImage);
      if (!hasMedia && !slide.title) return false;
      if (slide.startsAt && new Date(slide.startsAt).getTime() > nowMs) return false;
      if (slide.endsAt && new Date(slide.endsAt).getTime() < nowMs) return false;
      return true;
    });
}

export function normalizeHomepageSections(raw: unknown): HomepageSectionConfig[] {
  const incoming = new Map<HomepageSectionKey, Partial<HomepageSectionConfig>>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const key = rec.key as HomepageSectionKey;
      if (!DEFAULT_SECTION_MAP.has(key)) continue;
      incoming.set(key, {
        key,
        isVisible: rec.isVisible !== false,
        sortOrder:
          typeof rec.sortOrder === 'number' && Number.isFinite(rec.sortOrder)
            ? Math.max(0, Math.min(99, Math.round(rec.sortOrder)))
            : DEFAULT_SECTION_MAP.get(key)!.sortOrder,
        ...(cleanShortText(rec.heading, 120) ? { heading: cleanShortText(rec.heading, 120) } : {}),
        ...(cleanShortText(rec.subheading, 240)
          ? { subheading: cleanShortText(rec.subheading, 240) }
          : {}),
        ...(cleanShortText(rec.ctaLabel, 50) ? { ctaLabel: cleanShortText(rec.ctaLabel, 50) } : {}),
        ...(sanitizeExternalHref(typeof rec.ctaHref === 'string' ? rec.ctaHref : null)
          ? { ctaHref: sanitizeExternalHref(rec.ctaHref as string)! }
          : {}),
      });
    }
  }

  return DEFAULT_HOMEPAGE_SECTIONS.map((def) => {
    const custom = incoming.get(def.key);
    return {
      ...def,
      ...(custom || {}),
      label: def.label,
    };
  }).sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      (incoming.has(a.key) ? 0 : 1) - (incoming.has(b.key) ? 0 : 1)
  );
}
