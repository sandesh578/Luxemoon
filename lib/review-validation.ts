import { z } from 'zod';

function sanitizeText(input: string): string {
  return input.replace(/<[^>]*>/g, '').trim();
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return value.startsWith('/') && !value.startsWith('//');
  }
}

const SafeMediaUrlSchema = z
  .string()
  .trim()
  .refine(isSafeHttpUrl, { message: 'Media URL must use http(s) or a local root path.' });

const NameSchema = z
  .string()
  .transform(sanitizeText)
  .pipe(z.string().min(2).max(100));

const CommentSchema = z
  .string()
  .transform(sanitizeText)
  .pipe(z.string().min(10).max(2000));

const AddressSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => (typeof value === 'string' ? sanitizeText(value) : ''))
  .pipe(z.string().max(100))
  .transform((value) => (value.length > 0 ? value : null));

const VideoSchema = z
  .union([SafeMediaUrlSchema, z.literal(''), z.null(), z.undefined()])
  .transform((value) => (typeof value === 'string' && value.length > 0 ? value : null));

export const ReviewSchema = z.object({
  productId: z.string().trim().min(1),
  userName: NameSchema,
  address: AddressSchema,
  rating: z.coerce.number().int().min(1).max(5),
  comment: CommentSchema,
  images: z.array(SafeMediaUrlSchema).max(3).default([]),
  video: VideoSchema,
});

export type ReviewInput = z.infer<typeof ReviewSchema>;
