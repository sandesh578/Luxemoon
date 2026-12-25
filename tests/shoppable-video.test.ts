import assert from 'node:assert/strict';
import {
  getUploadLimits,
  sanitizePlainText,
  extractCloudinaryPublicId,
  deriveCloudinaryVideoPoster,
} from '../lib/upload-config';
import {
  inspectImageMagicBytes,
  inspectVideoMagicBytes,
} from '../lib/video-file-validation';

async function run() {
  // 1. Server upload limits
  const limits = getUploadLimits();
  assert.equal(limits.maxVideoBytes, limits.maxVideoMb * 1024 * 1024);
  assert.equal(limits.maxImageBytes, limits.maxImageMb * 1024 * 1024);
  assert.ok(limits.allowedVideoFormats.includes('mp4'));
  assert.ok(limits.allowedVideoFormats.includes('mov'));
  assert.ok(limits.allowedVideoFormats.includes('webm'));

  // 2. Text sanitization strips control chars and bounds length
  assert.equal(sanitizePlainText('  Hello\u0000\nWorld\u0007  ', 20), 'Hello World');
  assert.equal(sanitizePlainText('   ', 20), null);
  assert.equal(sanitizePlainText('a'.repeat(100), 12)?.length, 12);

  // 3. Cloudinary public ID extraction and traversal protection
  assert.equal(
    extractCloudinaryPublicId(
      'https://res.cloudinary.com/demo/video/upload/v1730000123/luxemoon/videos/routine_01.mp4'
    ),
    'luxemoon/videos/routine_01'
  );
  assert.equal(
    extractCloudinaryPublicId(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1730000123/luxemoon/posters/thumb.webp'
    ),
    'luxemoon/posters/thumb'
  );
  assert.equal(
    extractCloudinaryPublicId('https://res.cloudinary.com/demo/image/upload/otherbucket/secret.png'),
    null
  );
  assert.equal(
    extractCloudinaryPublicId('https://res.cloudinary.com/demo/image/upload/luxemoon/../etc/passwd.png'),
    null
  );
  assert.equal(extractCloudinaryPublicId('https://evil.example.com/clip.mp4'), null);

  // 4. Poster derivation for Cloudinary videos
  assert.equal(
    deriveCloudinaryVideoPoster('https://res.cloudinary.com/demo/video/upload/v123/luxemoon/videos/clip.mp4'),
    'https://res.cloudinary.com/demo/video/upload/so_1,f_auto,q_auto/v123/luxemoon/videos/clip.jpg'
  );
  assert.equal(deriveCloudinaryVideoPoster('https://youtube.com/watch?v=123'), null);

  // 5. Real binary magic-byte header inspection (reject disguised scripts/executables)
  const fakeMp4 = new File([new TextEncoder().encode('<script>alert(1)</script>')], 'evil.mp4', {
    type: 'video/mp4',
  });
  const fakeMp4Res = await inspectVideoMagicBytes(fakeMp4);
  assert.equal(fakeMp4Res.valid, false);

  const validMp4Header = new Uint8Array([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // 'ftyp'
    0x69, 0x73, 0x6f, 0x6d, // 'isom'
    0x00, 0x00, 0x02, 0x00,
  ]);
  const realMp4 = new File([validMp4Header], 'reel.mp4', { type: 'video/mp4' });
  const realMp4Res = await inspectVideoMagicBytes(realMp4);
  assert.equal(realMp4Res.valid, true);
  assert.equal(realMp4Res.format, 'mp4');

  const validWebmHeader = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);
  const realWebm = new File([validWebmHeader], 'reel.webm', { type: 'video/webm' });
  const realWebmRes = await inspectVideoMagicBytes(realWebm);
  assert.equal(realWebmRes.valid, true);
  assert.equal(realWebmRes.format, 'webm');

  const fakeJpg = new File([new TextEncoder().encode('<svg onload=alert(1)>')], 'bad.jpg', {
    type: 'image/jpeg',
  });
  const fakeJpgNonLogo = await inspectImageMagicBytes(fakeJpg, false);
  assert.equal(fakeJpgNonLogo.valid, false);

  const realPngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const realPng = new File([realPngHeader], 'poster.png', { type: 'image/png' });
  const realPngRes = await inspectImageMagicBytes(realPng, false);
  assert.equal(realPngRes.valid, true);

  console.log('shoppable-video and media-security unit tests passed.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
