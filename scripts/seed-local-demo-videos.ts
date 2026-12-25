import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function assertLocalDevOnly() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed sample demo videos in production (NODE_ENV=production).');
  }
  const dbUrl = process.env.DATABASE_URL || '';
  const lower = dbUrl.toLowerCase();
  const isLocalHost =
    lower.includes('@localhost') ||
    lower.includes('@127.0.0.1') ||
    lower.includes('://localhost') ||
    lower.includes('://127.0.0.1');
  if (!isLocalHost) {
    throw new Error(
      'Refusing to seed sample demo videos into a non-local database. DATABASE_URL must point to localhost or 127.0.0.1.'
    );
  }
}

const DEMO_REELS = [
  {
    slug: 'anti-hair-fall-shampoo',
    title: 'Sample Reel: Anti-Hair Fall Shampoo Routine',
    description: '[Sample Demo Content — Local Preview Only] Step 1 gentle sulfate-free scalp cleansing routine.',
    videoUrl: '/demo-videos/demo-1-shampoo.mp4',
    posterUrl: '/demo-videos/demo-1-shampoo-poster.jpg',
    creatorName: '@luxemoon.demo.1',
    caption: 'Sample • Step 1 Cleanse Roots',
    sortOrder: 10,
    isFeatured: true,
  },
  {
    slug: 'shining-silk-hair-mask',
    title: 'Sample Reel: Shining Silk Hair Mask Texture',
    description: '[Sample Demo Content — Local Preview Only] Deep keratin & biotin hydration mask demo.',
    videoUrl: '/demo-videos/demo-2-mask.mp4',
    posterUrl: '/demo-videos/demo-2-mask-poster.jpg',
    creatorName: '@luxemoon.demo.2',
    caption: 'Sample • Step 2 Silk Hair Mask',
    sortOrder: 20,
    isFeatured: false,
  },
  {
    slug: 'nano-botox-3-step-combo',
    title: 'Sample Reel: Complete 3-Step Nano Botox Ritual',
    description: '[Sample Demo Content — Local Preview Only] Full Shampoo, Hair Mask, and Hair Serum unboxing & ritual.',
    videoUrl: '/demo-videos/demo-4-combo.mp4',
    posterUrl: '/demo-videos/demo-4-combo-poster.jpg',
    creatorName: '@luxemoon.demo.3',
    caption: 'Sample • Complete 4-in-1 Ritual',
    sortOrder: 30,
    isFeatured: true,
  },
  {
    slug: 'soft-silky-serum',
    title: 'Sample Reel: Soft & Silky Serum Frizz Control',
    description: '[Sample Demo Content — Local Preview Only] Lightweight finishing shine serum for humid weather.',
    videoUrl: '/demo-videos/demo-3-serum.mp4',
    posterUrl: '/demo-videos/demo-3-serum-poster.jpg',
    creatorName: '@luxemoon.demo.4',
    caption: 'Sample • Step 3 Silky Shine',
    sortOrder: 40,
    isFeatured: false,
  },
  {
    slug: 'anti-hair-fall-shampoo',
    title: 'Sample Reel: Glossy Hair Texture & Finish',
    description: '[Sample Demo Content — Local Preview Only] Smooth salon finish preview clip.',
    videoUrl: '/demo-videos/demo-5-results.mp4',
    posterUrl: '/demo-videos/demo-5-results-poster.jpg',
    creatorName: '@luxemoon.demo.5',
    caption: 'Sample • Glass-Hair Finish',
    sortOrder: 50,
    isFeatured: false,
  },
] as const;

async function main() {
  assertLocalDevOnly();

  const cleanOnly = process.argv.includes('--clean');
  if (cleanOnly) {
    const deleted = await prisma.shoppableVideo.deleteMany({
      where: { videoUrl: { startsWith: '/demo-videos/' } },
    });
    console.log(`Removed ${deleted.count} local sample ShoppableVideo records.`);
    return;
  }

  for (const reel of DEMO_REELS) {
    const absVideo = path.join(process.cwd(), 'public', reel.videoUrl);
    if (!fs.existsSync(absVideo)) {
      throw new Error(`Missing demo video file ${absVideo}. Run swift scripts/generate-local-demo-videos.swift first.`);
    }
    const product = await prisma.product.findUnique({
      where: { slug: reel.slug },
      select: { id: true, name: true },
    });
    if (!product) {
      throw new Error(`Missing seeded product with slug "${reel.slug}". Run npm run seed first.`);
    }

    const existing = await prisma.shoppableVideo.findFirst({
      where: { videoUrl: reel.videoUrl },
      select: { id: true },
    });

    if (existing) {
      await prisma.shoppableVideo.update({
        where: { id: existing.id },
        data: {
          title: reel.title,
          description: reel.description,
          posterUrl: reel.posterUrl,
          creatorName: reel.creatorName,
          caption: reel.caption,
          productId: product.id,
          sortOrder: reel.sortOrder,
          isPublished: true,
          isFeatured: reel.isFeatured,
          durationSeconds: 4,
          width: 720,
          height: 1280,
        },
      });
    } else {
      await prisma.shoppableVideo.create({
        data: {
          title: reel.title,
          description: reel.description,
          videoUrl: reel.videoUrl,
          posterUrl: reel.posterUrl,
          creatorName: reel.creatorName,
          caption: reel.caption,
          productId: product.id,
          sortOrder: reel.sortOrder,
          isPublished: true,
          isFeatured: reel.isFeatured,
          durationSeconds: 4,
          width: 720,
          height: 1280,
        },
      });
    }
  }

  console.log(`Seeded ${DEMO_REELS.length} local-only sample ShoppableVideo reels.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
