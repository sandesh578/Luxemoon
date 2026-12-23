import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { getSiteConfig } from '@/lib/settings-server';
import { logger } from '@/lib/logger';
import { checkAndRecordRateLimit, getClientIp } from '@/lib/rate-limit';
import { assertSameOrigin, maskEmail, maskPhone } from '@/lib/security';

export const runtime = 'nodejs';

// Zod validation for the contact form
const ContactSchema = z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name is too long'),
    email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
    // Validates phone numbers (standard 7-15 digits, allowing optional + prefix)
    phone: z.string().trim().regex(/^(?:\+?\d{1,4}[- \s]?)?(\d{7,15})$/, 'Must be a valid phone number'),
    subject: z.enum(['Order Issue', 'Product Query', 'Collaboration', 'Other'], {
        errorMap: () => ({ message: 'Please select a valid subject' })
    }),
    message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000, 'Message is too long')
});

export async function POST(req: Request) {
    try {
        const originErr = assertSameOrigin(req);
        if (originErr) return originErr;

        const body = await req.json();
        const ip = getClientIp(req);

        // 1. Atomic Sliding-Window Rate Limiting: Limit 5 submissions per IP per hour
        const limit = await checkAndRecordRateLimit({
            scope: 'contact_submit',
            key: ip,
            limit: 5,
            windowMs: 60 * 60 * 1000,
            failClosed: true,
        });

        if (!limit.allowed) {
            return NextResponse.json(
                { error: 'You have reached the maximum number of submissions per hour. Please try again later.' },
                { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
            );
        }

        // 2. Validate Input
        const data = ContactSchema.parse(body);

        // 3. Store in Database
        const newMessage = await prisma.contactMessage.create({
            data: {
                name: data.name,
                email: data.email || null,
                phone: data.phone,
                subject: data.subject,
                message: data.message,
                ipAddress: ip
            }
        });

        // 4. Notifications (Mocked for now since notification logic is usually handled by a worker/provider)
        const config = await getSiteConfig();
        if (config.emailNotificationsEnabled) {
            // Send an email to admin
            logger.info('Sending new contact message notification to admin', { messageId: newMessage.id });

            // If user provided email, send confirmation to user
            if (data.email) {
                logger.info('Sending confirmation email to customer', { email: maskEmail(data.email) });
            }
        } else if (!data.email && config.smsNotificationsEnabled) {
            // Optional SMS confirmation
            logger.info('Sending SMS confirmation to customer', { phone: maskPhone(data.phone) });
        }

        return NextResponse.json({ success: true, messageId: newMessage.id });

    } catch (error) {
        logger.error('Contact submission failed', error);

        if (error instanceof z.ZodError) {
            // Extract the first error message for clean UI display
            const firstError = error.errors[0]?.message || 'Invalid form data';
            return NextResponse.json({ error: firstError, details: error.errors }, { status: 400 });
        }

        return NextResponse.json({ error: 'Failed to submit message. Please try again.' }, { status: 500 });
    }
}
