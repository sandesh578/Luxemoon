import { Resend } from 'resend';
import { logger } from './logger';
import { prisma } from './prisma';
import { getSiteConfig } from './settings-server';

const getResendClient = () => {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return new Resend(key);
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const DEFAULT_EMAIL_TEMPLATES: Record<string, { subject: string; body: string }> = {
  CONFIRMED: {
    subject: 'Your Order #{{orderId}} is Confirmed!',
    body: '<h2>Order Confirmed!</h2><p>Hi {{customerName}}, your order #{{orderId}} has been confirmed.</p><p>We are preparing your items for shipment.</p>',
  },
  SHIPPED: {
    subject: 'Your Order #{{orderId}} has been Shipped!',
    body: '<h2>Order Shipped!</h2><p>Hi {{customerName}}, your order #{{orderId}} has been shipped.</p>{{trackingInfo}}<p>Estimated delivery: {{estimatedDelivery}}</p>',
  },
  DELIVERED: {
    subject: 'Your Order #{{orderId}} has been Delivered!',
    body: '<h2>Order Delivered!</h2><p>Hi {{customerName}}, your order #{{orderId}} has been delivered.</p><p>Thank you for shopping with Luxe Moon!</p>',
  },
  CANCELLED: {
    subject: 'Your Order #{{orderId}} has been Cancelled',
    body: '<h2>Order Cancelled</h2><p>Hi {{customerName}}, your order #{{orderId}} has been cancelled.</p><p>Reason: {{reason}}</p><p>If you have questions, please contact us.</p>',
  },
  RETURN_REQUESTED: {
    subject: 'Return Requested for Order #{{orderId}}',
    body: '<h2>Return Request Received</h2><p>Hi {{customerName}}, we received your return request for order #{{orderId}}.</p><p>Reason: {{reason}}</p>',
  },
  RETURNED: {
    subject: 'Order #{{orderId}} Returned',
    body: '<h2>Order Returned</h2><p>Hi {{customerName}}, your return for order #{{orderId}} has been completed.</p>',
  },
  REFUNDED: {
    subject: 'Order #{{orderId}} Refunded',
    body: '<h2>Refund Processed</h2><p>Hi {{customerName}}, your refund for order #{{orderId}} has been processed.</p>',
  },
};

const DEFAULT_SMS_TEMPLATES: Record<string, string> = {
  CONFIRMED: 'Luxe Moon: Your order #{{orderId}} is confirmed! We are preparing your items.',
  SHIPPED: 'Luxe Moon: Your order #{{orderId}} has been shipped.{{trackingInfoSms}}',
  DELIVERED: 'Luxe Moon: Your order #{{orderId}} has been delivered. Thank you!',
  CANCELLED: 'Luxe Moon: Your order #{{orderId}} has been cancelled. Reason: {{reason}}',
  RETURN_REQUESTED: 'Luxe Moon: Return request received for order #{{orderId}}.',
  RETURNED: 'Luxe Moon: Order #{{orderId}} return confirmed.',
  REFUNDED: 'Luxe Moon: Refund processed for order #{{orderId}}.',
};

function replacePlaceholders(template: string, vars: Record<string, string>): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), () => value);
  }
  return result;
}

interface NotificationContext {
  orderId: string;
  customerName: string;
  email?: string | null;
  phone: string;
  status: string;
  trackingNumber?: string | null;
  courierName?: string | null;
  rejectionReason?: string | null;
  isInsideValley?: boolean;
  total?: number;
}

async function recordNotificationLog(
  orderId: string,
  type: 'EMAIL' | 'SMS',
  status: 'SUCCESS' | 'FAILED',
  errorMessage?: string
) {
  try {
    await prisma.notificationLog.create({
      data: {
        orderId,
        type,
        status,
        errorMessage: errorMessage ? errorMessage.slice(0, 500) : null,
      },
    });
  } catch (err) {
    logger.warn('Failed to write NotificationLog', { orderId, type, error: String(err) });
  }
}

export async function sendOrderStatusNotification(
  ctx: NotificationContext
): Promise<{ emailSent: boolean; smsSent: boolean; reason?: string }> {
  const config = await getSiteConfig();

  const safeTrackingNumber = ctx.trackingNumber ? escapeHtml(ctx.trackingNumber) : '';
  const safeCourier = escapeHtml(ctx.courierName || 'Courier');

  const trackingInfo = safeTrackingNumber
    ? `<p><strong>Tracking:</strong> ${safeCourier} - ${safeTrackingNumber}</p>`
    : '';
  const trackingInfoSms = ctx.trackingNumber ? ` Tracking: ${ctx.trackingNumber}` : '';

  const estimatedDelivery = ctx.isInsideValley
    ? config.estimatedDeliveryInside
    : config.estimatedDeliveryOutside;

  const htmlVars: Record<string, string> = {
    orderId: escapeHtml(ctx.orderId.slice(-8).toUpperCase()),
    customerName: escapeHtml(ctx.customerName),
    trackingNumber: safeTrackingNumber,
    trackingInfo,
    estimatedDelivery: escapeHtml(estimatedDelivery),
    total: typeof ctx.total === 'number' ? `${escapeHtml(config.currencyCode)} ${ctx.total.toLocaleString('en-US')}` : '',
    reason: escapeHtml(ctx.rejectionReason || 'No reason provided'),
  };

  const plainVars: Record<string, string> = {
    orderId: ctx.orderId.slice(-8).toUpperCase(),
    customerName: ctx.customerName,
    trackingNumber: ctx.trackingNumber || '',
    trackingInfoSms,
    estimatedDelivery,
    total: typeof ctx.total === 'number' ? `${config.currencyCode} ${ctx.total.toLocaleString('en-US')}` : '',
    reason: ctx.rejectionReason || 'No reason provided',
  };

  let dbTemplate: { subject: string; bodyHtml: string; smsBody: string } | null = null;
  try {
    const found = await prisma.notificationTemplate.findUnique({
      where: { type: `ORDER_${ctx.status}` },
    });
    if (found) dbTemplate = found;
  } catch {
    // Fallback to defaults
  }

  let emailSent = false;
  let smsSent = false;
  let reason: string | undefined;

  if (config.emailNotificationsEnabled) {
    let targetEmail = ctx.email?.trim() || null;
    if (!targetEmail) {
      try {
        const orderRow = await prisma.order.findUnique({
          where: { id: ctx.orderId },
          select: { email: true, user: { select: { email: true } } },
        });
        targetEmail = orderRow?.email || orderRow?.user?.email || null;
      } catch {
        targetEmail = null;
      }
    }

    if (targetEmail) {
      const subject = dbTemplate
        ? replacePlaceholders(dbTemplate.subject, plainVars)
        : replacePlaceholders(DEFAULT_EMAIL_TEMPLATES[ctx.status]?.subject || 'Order Update', plainVars);
      const body = dbTemplate
        ? replacePlaceholders(dbTemplate.bodyHtml, htmlVars)
        : replacePlaceholders(
            DEFAULT_EMAIL_TEMPLATES[ctx.status]?.body || '<p>Your order status has been updated.</p>',
            htmlVars
          );
      emailSent = await sendEmail(ctx.orderId, targetEmail, subject, body, config.contactEmail);
    } else {
      reason = 'No customer email on order';
    }
  }

  if (config.smsNotificationsEnabled) {
    const smsBody = dbTemplate
      ? replacePlaceholders(dbTemplate.smsBody, plainVars)
      : replacePlaceholders(
          DEFAULT_SMS_TEMPLATES[ctx.status] || 'Luxe Moon: Your order status has been updated.',
          plainVars
        );
    smsSent = await sendSMS(ctx.phone, smsBody, ctx.orderId);
  }

  return { emailSent, smsSent, reason };
}

export async function sendOrderNotificationEmail(order: {
  id: string;
  customerName: string;
  phone: string;
  total: number;
}): Promise<void> {
  const resend = getResendClient();

  if (!resend) {
    logger.info('Skipping order alert email (RESEND_API_KEY not configured)', { orderId: order.id });
    return;
  }

  const adminRecipient = process.env.ADMIN_EMAIL || 'admin@luxemoonbeauty.com';
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'orders@luxemoonbeauty.com';
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.luxemoonbeauty.com';
  const shortId = escapeHtml(order.id.slice(-8).toUpperCase());

  try {
    const { error } = await resend.emails.send({
      from: `Luxe Moon Orders <${fromEmail}>`,
      to: [adminRecipient],
      subject: `New Order #${shortId} from ${order.customerName}`,
      html: `
        <h1>New Order Received</h1>
        <p><strong>Customer:</strong> ${escapeHtml(order.customerName)}</p>
        <p><strong>Phone:</strong> ${escapeHtml(order.phone)}</p>
        <p><strong>Total:</strong> NPR ${order.total.toLocaleString('en-US')}</p>
        <p><a href="${escapeHtml(siteUrl)}/admin">View in Dashboard</a></p>
      `,
    });
    if (error) {
      logger.error('Email sending failed', error, { orderId: order.id });
      await recordNotificationLog(order.id, 'EMAIL', 'FAILED', error.message || JSON.stringify(error));
      return;
    }
    await recordNotificationLog(order.id, 'EMAIL', 'SUCCESS');
  } catch (error) {
    logger.error('Email sending failed', error, { orderId: order.id });
    await recordNotificationLog(order.id, 'EMAIL', 'FAILED', String(error));
  }
}

async function sendEmail(
  orderId: string,
  toEmail: string,
  subject: string,
  html: string,
  replyToEmail: string
): Promise<boolean> {
  const resend = getResendClient();
  if (!resend) {
    logger.info('Skipping customer status email (RESEND_API_KEY not configured)', { orderId });
    await recordNotificationLog(orderId, 'EMAIL', 'FAILED', 'RESEND_API_KEY not configured');
    return false;
  }

  const sender = process.env.RESEND_FROM_EMAIL || 'orders@luxemoonbeauty.com';
  try {
    const { error } = await resend.emails.send({
      from: `Luxe Moon <${sender}>`,
      reply_to: replyToEmail || undefined,
      to: [toEmail],
      subject,
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">${html}<hr style="margin-top:20px;border:none;border-top:1px solid #eee;"/><p style="font-size:12px;color:#999;">Luxe Moon</p></div>`,
    });
    if (error) {
      logger.error('Status email failed', error, { orderId });
      await recordNotificationLog(orderId, 'EMAIL', 'FAILED', error.message || JSON.stringify(error));
      return false;
    }
    await recordNotificationLog(orderId, 'EMAIL', 'SUCCESS');
    return true;
  } catch (error) {
    logger.error('Status email failed', error, { orderId });
    await recordNotificationLog(orderId, 'EMAIL', 'FAILED', String(error));
    return false;
  }
}

async function sendSMS(phone: string, message: string, orderId: string): Promise<boolean> {
  const token = process.env.SPARROW_SMS_TOKEN;
  if (!token) {
    logger.info('Skipping SMS (SPARROW_SMS_TOKEN not configured)', { orderId });
    await recordNotificationLog(orderId, 'SMS', 'FAILED', 'SPARROW_SMS_TOKEN not configured');
    return false;
  }

  try {
    const body = new URLSearchParams({
      token,
      from: process.env.SPARROW_SMS_FROM || 'LuxeMoon',
      to: phone,
      text: message,
    });

    const response = await fetch('https://api.sparrowsms.com/v2/sms/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      const text = await response.text();
      logger.error('SMS gateway HTTP error', new Error(`HTTP ${response.status}`), { orderId });
      await recordNotificationLog(orderId, 'SMS', 'FAILED', `HTTP ${response.status}: ${text}`);
      return false;
    }

    await recordNotificationLog(orderId, 'SMS', 'SUCCESS');
    return true;
  } catch (error) {
    logger.error('SMS failed', error, { orderId });
    await recordNotificationLog(orderId, 'SMS', 'FAILED', String(error));
    return false;
  }
}
