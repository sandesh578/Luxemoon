import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth';
import { logger } from '@/lib/logger';
import { assertSameOrigin } from '@/lib/security';
import { deleteCloudinaryAssetIfUnused } from '@/lib/media-cleanup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DeleteUploadSchema = z.object({
  publicId: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .refine((val) => val.startsWith('luxemoon/') && !val.includes('..'), {
      message: 'publicId must belong to the luxemoon upload namespace.',
    }),
  resourceType: z.enum(['image', 'video']).optional(),
  assetUrl: z.string().trim().max(1000).optional(),
  excludeShoppableVideoId: z.string().trim().max(100).optional(),
});

export async function POST(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    await verifyAdmin();

    const body = await req.json().catch(() => ({}));
    const parsed = DeleteUploadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Missing or invalid public_id' },
        { status: 400 }
      );
    }

    const result = await deleteCloudinaryAssetIfUnused({
      publicId: parsed.data.publicId,
      url: parsed.data.assetUrl,
      resourceType: parsed.data.resourceType,
      excludeShoppableVideoId: parsed.data.excludeShoppableVideoId,
    });

    if (result.skipped) {
      return NextResponse.json({
        success: true,
        deleted: false,
        skipped: true,
        reason: result.reason,
        references: result.references ?? 0,
      });
    }

    if (result.deleted) {
      return NextResponse.json({ success: true, deleted: true });
    }

    return NextResponse.json({ error: 'Failed to delete asset from Cloudinary' }, { status: 500 });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    logger.error('Delete request failed', error);
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 });
  }
}
