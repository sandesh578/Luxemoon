import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth';
import { getCloudinary } from '@/lib/cloudinary';
import { logger } from '@/lib/logger';
import { assertSameOrigin } from '@/lib/security';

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

    const cloudinary = getCloudinary();
    if (!cloudinary) {
      return NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 500 });
    }

    const requestedType = parsed.data.resourceType || 'image';
    let result = await cloudinary.uploader.destroy(parsed.data.publicId, {
      invalidate: true,
      resource_type: requestedType,
    });

    // If caller didn't pass resourceType and image returned not_found, retry as video
    if (!parsed.data.resourceType && result.result === 'not_found') {
      const videoResult = await cloudinary.uploader.destroy(parsed.data.publicId, {
        invalidate: true,
        resource_type: 'video',
      });
      if (videoResult.result === 'ok') {
        result = videoResult;
      }
    }

    if (result.result === 'ok' || result.result === 'not_found') {
      return NextResponse.json({ success: true, result });
    }

    logger.error('Cloudinary delete error', result);
    return NextResponse.json({ error: 'Failed to delete from Cloudinary' }, { status: 500 });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    logger.error('Delete request failed', error);
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 });
  }
}
