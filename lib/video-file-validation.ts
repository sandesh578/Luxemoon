import { getUploadLimits } from './upload-config';

export interface ValidatedVideoMetadata {
  durationSeconds: number;
  width: number;
  height: number;
  isPortrait: boolean;
  detectedFormat: 'mp4' | 'mov' | 'webm';
}

function bytesMatch(bytes: Uint8Array, offset: number, expected: number[]): boolean {
  if (bytes.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

export async function inspectImageMagicBytes(
  file: File,
  allowSvg = false
): Promise<{ valid: boolean; reason?: string }> {
  const buf = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const isJpeg = bytesMatch(buf, 0, [0xff, 0xd8, 0xff]);
  const isPng = bytesMatch(buf, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const isWebp =
    bytesMatch(buf, 0, [0x52, 0x49, 0x46, 0x46]) &&
    bytesMatch(buf, 8, [0x57, 0x45, 0x42, 0x50]);

  if (isJpeg || isPng || isWebp) {
    return { valid: true };
  }

  if (allowSvg) {
    const text = new TextDecoder().decode(buf).trim().toLowerCase();
    if (text.startsWith('<svg') || text.startsWith('<?xml')) {
      const fullText = (await file.slice(0, 512 * 1024).text()).toLowerCase();
      if (
        fullText.includes('<script') ||
        fullText.includes('javascript:') ||
        fullText.includes('<foreignobject') ||
        /\son[a-z]+\s*=/.test(fullText)
      ) {
        return {
          valid: false,
          reason: 'SVG logo contains active script or event-handler markup and was rejected.',
        };
      }
      return { valid: true };
    }
  }

  return {
    valid: false,
    reason: allowSvg
      ? 'Unsupported or corrupted image file. Use a valid JPG, PNG, WebP, or SVG.'
      : 'Unsupported or corrupted image file. Use a valid JPG, PNG, or WebP.',
  };
}

export async function inspectVideoMagicBytes(
  file: File
): Promise<{ valid: boolean; format?: 'mp4' | 'mov' | 'webm'; reason?: string }> {
  const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());

  // WebM (EBML header: 1A 45 DF A3)
  if (bytesMatch(buf, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { valid: true, format: 'webm' };
  }

  // ISO BMFF MP4 / MOV ('ftyp' at byte offset 4)
  if (bytesMatch(buf, 4, [0x66, 0x74, 0x79, 0x70])) {
    const brand = String.fromCharCode(buf[8] || 0, buf[9] || 0, buf[10] || 0, buf[11] || 0);
    return { valid: true, format: brand === 'qt  ' ? 'mov' : 'mp4' };
  }

  return {
    valid: false,
    reason: 'Invalid video binary header. Only genuine MP4 (H.264), MOV, or WebM videos are supported.',
  };
}

export async function inspectVideoFileForUpload(file: File): Promise<ValidatedVideoMetadata> {
  const limits = getUploadLimits();
  if (file.size > limits.maxVideoBytes) {
    throw new Error(`Video exceeds ${limits.maxVideoMb}MB limit.`);
  }

  const headerCheck = await inspectVideoMagicBytes(file);
  if (!headerCheck.valid || !headerCheck.format) {
    throw new Error(headerCheck.reason || 'Unsupported video format.');
  }

  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return {
      durationSeconds: 0,
      width: 0,
      height: 0,
      isPortrait: true,
      detectedFormat: headerCheck.format,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const meta = await new Promise<{ duration: number; width: number; height: number }>(
      (resolve, reject) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.muted = true;
        const timer = setTimeout(() => reject(new Error('Timed out reading video metadata.')), 10_000);

        video.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve({
            duration: video.duration,
            width: video.videoWidth,
            height: video.videoHeight,
          });
        };
        video.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Video codec cannot be decoded by browsers. Please upload H.264 MP4 or WebM.'));
        };
        video.src = objectUrl;
      }
    );

    if (!Number.isFinite(meta.duration) || meta.duration <= 0) {
      throw new Error('Could not determine video duration.');
    }
    if (meta.duration > limits.maxVideoDurationSeconds) {
      throw new Error(`Video duration (${Math.round(meta.duration)}s) exceeds ${limits.maxVideoDurationSeconds}s limit.`);
    }
    if (meta.width < limits.minVideoWidth || meta.height < limits.minVideoWidth) {
      throw new Error(`Video resolution (${meta.width}x${meta.height}) is too small.`);
    }

    return {
      durationSeconds: Number(meta.duration.toFixed(1)),
      width: meta.width,
      height: meta.height,
      isPortrait: meta.height >= meta.width,
      detectedFormat: headerCheck.format,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
