import { prisma } from './prisma';
import { getCloudinary } from './cloudinary';
import { extractCloudinaryPublicId } from './upload-config';
import { logger } from './logger';

interface ReferenceCheckTarget {
  publicId?: string | null;
  url?: string | null;
  excludeShoppableVideoId?: string;
}

export async function countMediaReferences(target: ReferenceCheckTarget): Promise<number> {
  const cleanPublicId = target.publicId?.trim() || extractCloudinaryPublicId(target.url) || '';
  const cleanUrl = target.url?.trim() || '';

  if (!cleanPublicId && !cleanUrl) {
    return 0;
  }

  const orTerms: Array<{ contains?: string; equals?: string }> = [];
  if (cleanPublicId) orTerms.push({ contains: cleanPublicId });
  if (cleanUrl) orTerms.push({ equals: cleanUrl });

  const [
    videoRefs,
    productUrlRefs,
    allProductsImages,
    categoryRefs,
    siteConfigRefs,
    transformationRefs,
    homepage,
    reviewMatches,
    orderProofRefs,
  ] = await Promise.all([
    prisma.shoppableVideo.count({
      where: {
        ...(target.excludeShoppableVideoId ? { id: { not: target.excludeShoppableVideoId } } : {}),
        OR: [
          ...(cleanPublicId ? [{ videoPublicId: cleanPublicId }, { posterPublicId: cleanPublicId }] : []),
          ...(cleanUrl
            ? [
                { videoUrl: cleanUrl },
                { posterUrl: cleanUrl },
              ]
            : []),
          ...(cleanPublicId
            ? [
                { videoUrl: { contains: cleanPublicId } },
                { posterUrl: { contains: cleanPublicId } },
              ]
            : []),
        ],
      },
    }),
    prisma.product.count({
      where: {
        OR: orTerms.map((term) => ({ videoUrl: term })),
      },
    }),
    prisma.product.findMany({
      select: { id: true, images: true, comparisonImages: true },
    }),
    prisma.category.count({
      where: {
        OR: orTerms.map((term) => ({ image: term })),
      },
    }),
    prisma.siteConfig.findUnique({
      where: { id: 1 },
      select: { logoUrl: true, qrPaymentImageUrl: true, faviconUrl: true },
    }),
    prisma.transformation.count({
      where: {
        OR: [
          ...orTerms.map((term) => ({ beforeImage: term })),
          ...orTerms.map((term) => ({ afterImage: term })),
        ],
      },
    }),
    prisma.homepageContent.findUnique({
      where: { id: 1 },
      select: { heroSlides: true, banners: true, promotionalImages: true, communityReviews: true },
    }),
    prisma.review.findMany({
      select: { images: true, video: true },
    }),
    prisma.order.count({
      where: {
        OR: orTerms.map((term) => ({ paymentProofUrl: term })),
      },
    }),
  ]);

  let imageArrayMatches = 0;
  for (const prod of allProductsImages) {
    const allImgs = [...(prod.images || []), ...(prod.comparisonImages || [])];
    if (allImgs.some((img) => (cleanUrl && img === cleanUrl) || (cleanPublicId && img.includes(cleanPublicId)))) {
      imageArrayMatches++;
    }
  }

  let reviewMediaMatches = 0;
  for (const rev of reviewMatches) {
    const revUrls = [...(rev.images || []), ...(rev.video ? [rev.video] : [])];
    if (revUrls.some((img) => (cleanUrl && img === cleanUrl) || (cleanPublicId && img.includes(cleanPublicId)))) {
      reviewMediaMatches++;
    }
  }

  let siteConfigMatches = 0;
  if (siteConfigRefs) {
    for (const val of [siteConfigRefs.logoUrl, siteConfigRefs.qrPaymentImageUrl, siteConfigRefs.faviconUrl]) {
      if (val && ((cleanUrl && val === cleanUrl) || (cleanPublicId && val.includes(cleanPublicId)))) {
        siteConfigMatches++;
      }
    }
  }

  let homepageMatches = 0;
  if (homepage) {
    const serialized = JSON.stringify(homepage);
    if ((cleanPublicId && serialized.includes(cleanPublicId)) || (cleanUrl && serialized.includes(cleanUrl))) {
      homepageMatches = 1;
    }
  }

  return (
    videoRefs +
    productUrlRefs +
    imageArrayMatches +
    categoryRefs +
    siteConfigMatches +
    transformationRefs +
    homepageMatches +
    reviewMediaMatches +
    orderProofRefs
  );
}

export async function deleteCloudinaryAssetIfUnused({
  publicId,
  url,
  resourceType,
  excludeShoppableVideoId,
}: {
  publicId?: string | null;
  url?: string | null;
  resourceType?: 'image' | 'video';
  excludeShoppableVideoId?: string;
}): Promise<{ deleted: boolean; skipped?: boolean; reason?: string; references?: number }> {
  const resolvedPublicId = (publicId || extractCloudinaryPublicId(url) || '').trim();
  if (!resolvedPublicId || !resolvedPublicId.startsWith('luxemoon/') || resolvedPublicId.includes('..')) {
    return { deleted: false, skipped: true, reason: 'external_or_non_cloudinary_asset' };
  }

  const references = await countMediaReferences({
    publicId: resolvedPublicId,
    url,
    excludeShoppableVideoId,
  });

  if (references > 0) {
    logger.info('media.cleanup.skipped_referenced', {
      publicId: resolvedPublicId,
      references,
    });
    return {
      deleted: false,
      skipped: true,
      reason: 'referenced_elsewhere',
      references,
    };
  }

  const cloudinary = getCloudinary();
  if (!cloudinary) {
    return { deleted: false, skipped: true, reason: 'cloudinary_not_configured' };
  }

  const primaryType = resourceType || 'image';
  let result = await cloudinary.uploader.destroy(resolvedPublicId, {
    invalidate: true,
    resource_type: primaryType,
  });

  if (!resourceType && result?.result === 'not_found') {
    const videoAttempt = await cloudinary.uploader.destroy(resolvedPublicId, {
      invalidate: true,
      resource_type: 'video',
    });
    if (videoAttempt?.result === 'ok') {
      result = videoAttempt;
    }
  }

  const ok = result?.result === 'ok' || result?.result === 'not_found';
  if (!ok) {
    logger.error('media.cleanup.cloudinary_failed', { publicId: resolvedPublicId, result });
    return { deleted: false, reason: 'cloudinary_destroy_failed' };
  }

  if (result?.result === 'not_found') {
    return { deleted: false, skipped: true, reason: 'not_found' };
  }

  logger.info('media.cleanup.deleted', { publicId: resolvedPublicId, resourceType: primaryType });
  return { deleted: true };
}
