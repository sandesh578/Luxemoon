import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserSession, verifyAdmin } from '@/lib/auth';
import { getCloudinary, getCloudinaryConfig } from '@/lib/cloudinary';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UploadSchema = z.object({
  context: z.enum(['products', 'reviews', 'logos']),
  assetType: z.enum(['image', 'video']).default('image'),
});

export async function POST(req: Request) {
  try {
    const originErr = assertSameOrigin(req);
    if (originErr) return originErr;

    const ip = getClientIp(req);
    const body = await req.json().catch(() => ({}));
    const data = UploadSchema.parse(body);

    const isAdminContext = data.context === 'products' || data.context === 'logos';
    if (isAdminContext) {
      await verifyAdmin();
      const adminLimit = await checkAndRecordRateLimit({
        scope: 'upload_admin',
        key: ip,
        limit: 40,
        windowMs: 60 * 60_000,
      });
      if (!adminLimit.allowed) throw new Error('RATE_LIMITED');
    } else {
      const userSession = await getUserSession();
      if (!userSession) {
        return NextResponse.json({ error: 'Authentication required for review uploads' }, { status: 401 });
      }
      const userLimit = await checkAndRecordRateLimit({
        scope: 'upload_review',
        key: `${userSession.userId}:${data.assetType}`,
        limit: data.assetType === 'image' ? 10 : 3,
        windowMs: 60 * 60_000,
      });
      if (!userLimit.allowed) throw new Error('RATE_LIMITED');
    }

    const folder = `luxemoon/${data.context}`;
    const resourceType = data.assetType;
    // Never allow SVG in customer uploads (prevents stored SVG script payloads)
    const allowedFormats =
      data.assetType === 'video'
        ? 'mp4,mov,webm'
        : data.context === 'logos'
          ? 'jpg,jpeg,png,webp,svg'
          : 'jpg,jpeg,png,webp';
    const maxFileSize = data.assetType === 'image' ? 10 * 1024 * 1024 : 50 * 1024 * 1024;

    const cloudinary = getCloudinary();
    const config = getCloudinaryConfig();

    if (!cloudinary || !config) {
      return NextResponse.json({ error: 'Cloudinary is not configured.' }, { status: 500 });
    }

    const { apiKey, cloudName, apiSecret } = config;
    const timestamp = Math.round(Date.now() / 1000);
    const signatureParams = {
      timestamp,
      folder,
      allowed_formats: allowedFormats,
    };

    const signature = cloudinary.utils.api_sign_request(signatureParams, apiSecret);

    return NextResponse.json({
      timestamp,
      signature,
      apiKey,
      cloudName,
      folder,
      resourceType,
      allowedFormats: allowedFormats.split(','),
      maxFileSize,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid upload request', details: error.errors },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.message === 'RATE_LIMITED') {
      return NextResponse.json(
        { error: 'Upload limit exceeded. Please try again later.' },
        { status: 429 }
      );
    }
    return NextResponse.json({ error: 'Failed to generate upload signature' }, { status: 500 });
  }
}
