export type UploadContext = 'products' | 'reviews' | 'logos' | 'videos' | 'posters';
export type UploadAssetType = 'image' | 'video';

function parseBoundedEnvMb(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return Math.round(parsed);
}

export function getUploadLimits() {
  const maxImageMb = parseBoundedEnvMb(process.env.MAX_IMAGE_UPLOAD_MB, 10, 1, 25);
  const maxVideoMb = parseBoundedEnvMb(process.env.MAX_VIDEO_UPLOAD_MB, 50, 5, 100);
  const maxVideoDurationSeconds = parseBoundedEnvMb(
    process.env.MAX_VIDEO_DURATION_SECONDS,
    180,
    15,
    300
  );

  return {
    maxImageBytes: maxImageMb * 1024 * 1024,
    maxVideoBytes: maxVideoMb * 1024 * 1024,
    maxImageMb,
    maxVideoMb,
    maxVideoDurationSeconds,
    minVideoWidth: 240,
    minVideoHeight: 320,
    allowedVideoFormats: ['mp4', 'mov', 'webm'] as const,
    allowedImageFormats: ['jpg', 'jpeg', 'png', 'webp'] as const,
    allowedLogoFormats: ['jpg', 'jpeg', 'png', 'webp', 'svg'] as const,
  };
}

export function sanitizePlainText(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

export function extractCloudinaryPublicId(url: string | null | undefined): string | null {
  if (!url || !url.includes('res.cloudinary.com')) return null;
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const uploadIdx = segments.indexOf('upload');
    if (uploadIdx === -1) return null;
    const afterUpload = segments.slice(uploadIdx + 1);
    // Strip transformation segments like f_auto,q_auto and version segment like v1712345
    const startIdx = afterUpload.findIndex((seg) => /^luxemoon$/i.test(seg));
    const idSegments =
      startIdx !== -1
        ? afterUpload.slice(startIdx)
        : afterUpload.filter((seg) => !/^v\d+$/.test(seg) && !seg.includes(','));
    if (idSegments.length === 0) return null;
    const publicId = idSegments.join('/').replace(/\.[^/.]+$/, '');
    if (!publicId.startsWith('luxemoon/') || publicId.includes('..')) return null;
    return publicId;
  } catch {
    return null;
  }
}

export function deriveCloudinaryVideoPoster(videoUrl: string | null | undefined): string | null {
  if (!videoUrl || !videoUrl.includes('res.cloudinary.com') || !videoUrl.includes('/video/upload/')) {
    return null;
  }
  const withoutTransform = videoUrl.replace(
    '/video/upload/',
    '/video/upload/so_1,f_auto,q_auto/'
  );
  return withoutTransform.replace(/\.(mp4|mov|webm)(?:\?.*)?$/i, '.jpg');
}
