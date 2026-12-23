import { formatCurrency, type CurrencyCode } from './currency';
import { toWhatsAppPhone } from './nepal-validation';

export interface WhatsAppOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface WhatsAppOrderSlipInput {
  orderId?: string | null;
  customerName?: string;
  phone?: string;
  province?: string;
  district?: string;
  address?: string;
  landmark?: string;
  notes?: string;
  isInsideValley: boolean;
  paymentMethod?: string;
  paymentReference?: string | null;
  couponCode?: string | null;
  couponDiscount?: number | null;
  deliveryCharge?: number;
  total: number;
  currencyCode?: CurrencyCode;
  storeName?: string | null;
  templates?: unknown;
  items: WhatsAppOrderItem[];
}

export type WhatsAppTemplateKey =
  | 'orderSlip'
  | 'productInquiry'
  | 'conciergeGreeting'
  | 'conciergeHeroOrder'
  | 'conciergeTrackOrder'
  | 'conciergeRoutineGuide'
  | 'adminConfirm'
  | 'adminShipped'
  | 'adminDelivered'
  | 'adminPaymentReminder'
  | 'adminReviewRequest'
  | 'adminInquiryReply';

export type WhatsAppTemplatesConfig = Record<WhatsAppTemplateKey, string>;

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplatesConfig = {
  orderSlip: `*{{storeName}} — New Order {{orderId}}*

*Items:*
{{items}}

{{couponLine}}
{{deliveryLine}}
*Total Payable:* {{total}}
*Payment:* {{paymentMethod}}
{{paymentRefLine}}

*Delivery Details:*
{{nameLine}}
{{phoneLine}}
{{addressLine}}
{{landmarkLine}}
{{notesLine}}

Please confirm my order. Thank you!`,
  productInquiry: `Hi {{storeName}}! I have a question about {{productName}}:
{{productUrl}}`,
  conciergeGreeting: `Namaste {{storeName}}!{{context}} I would like help placing an order.`,
  conciergeHeroOrder: `Namaste {{storeName}}! I would like to order the Nano Botox 4-in-1 haircare routine.`,
  conciergeTrackOrder: `Namaste {{storeName}}, I want to check the delivery status of my order.`,
  conciergeRoutineGuide: `Namaste {{storeName}}! Which Nano Botox products suit my hair type?`,
  adminConfirm: `Namaste {{customerName}} ji,
Your *{{storeName}}* order *{{orderId}}* ({{total}}) is confirmed!
We are packing your Nano Botox haircare items now. Estimated delivery: {{eta}}.
Thank you for choosing {{storeName}}!`,
  adminShipped: `Namaste {{customerName}} ji,
Great news! Your *{{storeName}}* order *{{orderId}}* has been dispatched.
{{courierLine}}
{{trackingLine}}
Total Payable: {{total}}. Please keep your phone reachable for delivery.`,
  adminDelivered: `Namaste {{customerName}} ji,
Your *{{storeName}}* order *{{orderId}}* has been marked as delivered.
For best glass-glow results, apply the Nano Botox Shampoo, Mask (5-10 mins), and Serum on damp ends.
Let us know if you need any haircare tips!`,
  adminPaymentReminder: `Namaste {{customerName}} ji,
Quick reminder regarding your *{{storeName}}* order *{{orderId}}* ({{total}}).
If you paid via Fonepay/eSewa QR, please share the payment screenshot or transaction code here so we can dispatch immediately.`,
  adminReviewRequest: `Namaste {{customerName}} ji,
Hope you are loving your Luxe Moon Nano Botox routine from order *{{orderId}}*!
We would love to hear your honest review on our website whenever you have a moment. Thank you!`,
  adminInquiryReply: `Namaste {{customerName}} ji, regarding your inquiry ({{subject}}) at {{storeName}}:`,
};

const VALID_TEMPLATE_KEYS = new Set<string>(Object.keys(DEFAULT_WHATSAPP_TEMPLATES));

/**
 * Safely merge stored JSON templates with defaults, guaranteeing every key is a non-empty string.
 */
export function resolveWhatsAppTemplates(raw: unknown): WhatsAppTemplatesConfig {
  const result: WhatsAppTemplatesConfig = { ...DEFAULT_WHATSAPP_TEMPLATES };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }

  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_TEMPLATE_KEYS.has(key)) continue;
    if (typeof val === 'string' && val.trim().length > 0) {
      result[key as WhatsAppTemplateKey] = val.trim().slice(0, 2000);
    }
  }
  return result;
}

/**
 * Sanitize an incoming admin templates payload (keeping only valid keys and trimming text).
 */
export function sanitizeWhatsAppTemplatesInput(raw: unknown): Partial<WhatsAppTemplatesConfig> {
  const cleaned: Partial<WhatsAppTemplatesConfig> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return cleaned;
  }

  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_TEMPLATE_KEYS.has(key) || typeof val !== 'string') continue;
    const trimmed = val.trim().slice(0, 2000);
    if (trimmed.length > 0) {
      cleaned[key as WhatsAppTemplateKey] = trimmed;
    }
  }
  return cleaned;
}

/**
 * Render a WhatsApp template string cleanly while collapsing empty optional token lines.
 */
export function renderWhatsAppTemplate(
  template: string,
  variables: Record<string, string | undefined | null>
): string {
  const replaced = template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_match, token: string) => {
    return variables[token] ?? '';
  });

  // Remove lines that became blank purely because an optional *Line token expanded empty,
  // while preserving intentional single spacer lines between sections.
  return replaced
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const PAYMENT_LABELS: Record<string, string> = {
  COD: 'Cash on Delivery (COD)',
  QR_FONEPAY: 'Fonepay / Mobile Banking QR',
  QR_ESEWA: 'eSewa / Khalti QR',
  BANK_TRANSFER: 'Bank Transfer',
};

/**
 * Build a WhatsApp `wa.me` deep link with an encoded pre-filled message.
 */
export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const targetDigits = toWhatsAppPhone(phone);
  return `https://wa.me/${targetDigits}?text=${encodeURIComponent(message)}`;
}

/**
 * Format a clean, structured order slip message for store WhatsApp order confirmation.
 */
export function buildWhatsAppOrderMessage(input: WhatsAppOrderSlipInput): string {
  const currency = input.currencyCode ?? 'NPR';
  const fmt = (amount: number) => formatCurrency(amount, currency);
  const shortId = input.orderId ? `#${input.orderId.slice(-8).toUpperCase()}` : 'Instant Inquiry';
  const storeName = input.storeName?.trim() || 'LuxeMoon Nepal';
  const templates = resolveWhatsAppTemplates(input.templates);

  const itemsText = input.items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.name} x${item.quantity} — ${fmt(item.unitPrice * item.quantity)}`
    )
    .join('\n');

  const couponLine =
    input.couponCode && input.couponDiscount && input.couponDiscount > 0
      ? `*Coupon (${input.couponCode}):* -${fmt(input.couponDiscount)}`
      : '';

  const deliveryLine =
    typeof input.deliveryCharge === 'number'
      ? `*Delivery (${input.isInsideValley ? 'Inside Valley' : 'Outside Valley'}):* ${
          input.deliveryCharge === 0 ? 'Free' : fmt(input.deliveryCharge)
        }`
      : '';

  const paymentLabel = PAYMENT_LABELS[input.paymentMethod || 'COD'] || 'Cash on Delivery (COD)';
  const paymentRefLine = input.paymentReference ? `*Txn Ref:* ${input.paymentReference}` : '';

  const locationParts = [input.address, input.district, input.province].filter(Boolean);
  const addressText = locationParts.join(', ');

  return renderWhatsAppTemplate(templates.orderSlip, {
    storeName,
    orderId: shortId,
    items: itemsText,
    couponLine,
    deliveryLine,
    total: fmt(input.total),
    paymentMethod: paymentLabel,
    paymentRef: input.paymentReference || '',
    paymentRefLine,
    customerName: input.customerName || '',
    nameLine: input.customerName ? `Name: ${input.customerName}` : '',
    phone: input.phone || '',
    phoneLine: input.phone ? `Phone: ${input.phone}` : '',
    address: addressText,
    addressLine: addressText ? `Address: ${addressText}` : '',
    landmark: input.landmark || '',
    landmarkLine: input.landmark ? `Landmark: ${input.landmark}` : '',
    notes: input.notes || '',
    notesLine: input.notes ? `Note: ${input.notes}` : '',
  });
}

export type AdminWhatsAppTemplateKey =
  | 'CONFIRM'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'PAYMENT_REMINDER'
  | 'REVIEW_REQUEST';

const ADMIN_KEY_MAP: Record<AdminWhatsAppTemplateKey, WhatsAppTemplateKey> = {
  CONFIRM: 'adminConfirm',
  SHIPPED: 'adminShipped',
  DELIVERED: 'adminDelivered',
  PAYMENT_REMINDER: 'adminPaymentReminder',
  REVIEW_REQUEST: 'adminReviewRequest',
};

/**
 * Generate a 1-click customer outreach WhatsApp message from the Admin Command Center.
 */
export function buildAdminCustomerWhatsAppMessage(
  template: AdminWhatsAppTemplateKey,
  order: {
    id: string;
    customerName: string;
    total: number;
    trackingNumber?: string | null;
    courierName?: string | null;
    isInsideValley: boolean;
  },
  currencyCode: CurrencyCode = 'NPR',
  options?: {
    storeName?: string | null;
    templates?: unknown;
  }
): string {
  const shortId = `#${order.id.slice(-8).toUpperCase()}`;
  const formattedTotal = formatCurrency(order.total, currencyCode);
  const eta = order.isInsideValley ? '1-2 business days' : '3-5 business days';
  const storeName = options?.storeName?.trim() || 'LuxeMoon Nepal';
  const templates = resolveWhatsAppTemplates(options?.templates);
  const templateText = templates[ADMIN_KEY_MAP[template]];

  return renderWhatsAppTemplate(templateText, {
    customerName: order.customerName,
    storeName,
    orderId: shortId,
    total: formattedTotal,
    eta,
    courier: order.courierName || '',
    courierLine: order.courierName ? `Courier: ${order.courierName}` : '',
    trackingNumber: order.trackingNumber || '',
    trackingLine: order.trackingNumber ? `Tracking ID: ${order.trackingNumber}` : '',
  });
}
