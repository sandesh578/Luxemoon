import type { WhatsAppTemplateKey } from './whatsapp';

export interface WhatsAppTemplateMeta {
  key: WhatsAppTemplateKey;
  group: 'storefront' | 'admin';
  label: string;
  description: string;
  tokens: string[];
  rows: number;
  sampleVars: Record<string, string>;
}

export const WHATSAPP_TEMPLATE_META: WhatsAppTemplateMeta[] = [
  {
    key: 'orderSlip',
    group: 'storefront',
    label: 'Instant Checkout & Order Slip Format',
    description: 'Pre-filled message sent by customers on WhatsApp Quick Order & Order Confirmation pages.',
    tokens: [
      '{{storeName}}',
      '{{orderId}}',
      '{{items}}',
      '{{couponLine}}',
      '{{deliveryLine}}',
      '{{total}}',
      '{{paymentMethod}}',
      '{{paymentRefLine}}',
      '{{nameLine}}',
      '{{phoneLine}}',
      '{{addressLine}}',
      '{{landmarkLine}}',
      '{{notesLine}}',
    ],
    rows: 10,
    sampleVars: {
      storeName: 'Luxe Moon Nepal',
      orderId: '#98F1A2B3',
      items: '1. Nano Botox 3-Step Combo x1 — NPR 5,200\n2. Soft & Silky Serum x1 — NPR 1,500',
      couponLine: '*Coupon (GLOW10):* -NPR 670',
      deliveryLine: '*Delivery (Inside Valley):* Free',
      total: 'NPR 6,030',
      paymentMethod: 'Fonepay / Mobile Banking QR',
      paymentRefLine: '*Txn Ref:* FP-8839201',
      nameLine: 'Name: Aarav Shrestha',
      phoneLine: 'Phone: 9841000000',
      addressLine: 'Address: Jhamsikhel, Lalitpur, Bagmati',
      landmarkLine: 'Landmark: Near Cafe Soma',
      notesLine: 'Note: Call before delivery',
    },
  },
  {
    key: 'productInquiry',
    group: 'storefront',
    label: 'Product Page "Ask on WhatsApp"',
    description: 'Sent when a shopper taps the WhatsApp inquiry button on a product detail page.',
    tokens: ['{{storeName}}', '{{productName}}', '{{productUrl}}'],
    rows: 3,
    sampleVars: {
      storeName: 'Luxe Moon Nepal',
      productName: 'Nano Botox 3-Step Combo Kit',
      productUrl: 'https://luxemoonbeauty.com/products/nano-botox-3-step-combo',
    },
  },
  {
    key: 'conciergeGreeting',
    group: 'storefront',
    label: 'Floating Concierge & Contact Greeting',
    description: 'Opened by the Contact page WhatsApp card and floating chat widget "Place Order / Advice" topic.',
    tokens: ['{{storeName}}', '{{context}}'],
    rows: 2,
    sampleVars: {
      storeName: 'Luxe Moon Nepal',
      context: ' (inquiring about anti hair fall shampoo)',
    },
  },
  {
    key: 'conciergeHeroOrder',
    group: 'storefront',
    label: 'Homepage Quick-Order CTA Message',
    description: 'Pre-filled message when visitors click WhatsApp quick-order banners on the homepage.',
    tokens: ['{{storeName}}'],
    rows: 2,
    sampleVars: {
      storeName: 'Luxe Moon Nepal',
    },
  },
  {
    key: 'conciergeTrackOrder',
    group: 'storefront',
    label: 'Concierge "Track My Order" Message',
    description: 'Opened when shoppers click Track My Order inside the floating WhatsApp widget.',
    tokens: ['{{storeName}}'],
    rows: 2,
    sampleVars: {
      storeName: 'Luxe Moon Nepal',
    },
  },
  {
    key: 'conciergeRoutineGuide',
    group: 'storefront',
    label: 'Concierge "3-Step Routine Guide" Message',
    description: 'Opened when shoppers ask for hair-type recommendations via the floating WhatsApp widget.',
    tokens: ['{{storeName}}'],
    rows: 2,
    sampleVars: {
      storeName: 'Luxe Moon Nepal',
    },
  },
  {
    key: 'adminConfirm',
    group: 'admin',
    label: 'Admin: Order Confirmation',
    description: 'Used by the "WA: Confirm" and main WhatsApp Customer buttons in Admin Command Center.',
    tokens: ['{{customerName}}', '{{storeName}}', '{{orderId}}', '{{total}}', '{{eta}}'],
    rows: 4,
    sampleVars: {
      customerName: 'Aarav Shrestha',
      storeName: 'Luxe Moon Nepal',
      orderId: '#98F1A2B3',
      total: 'NPR 5,200',
      eta: '1-2 business days',
    },
  },
  {
    key: 'adminShipped',
    group: 'admin',
    label: 'Admin: Dispatched & Tracking',
    description: 'Used by the "WA: Dispatched" button once courier and tracking details are assigned.',
    tokens: ['{{customerName}}', '{{storeName}}', '{{orderId}}', '{{courierLine}}', '{{trackingLine}}', '{{total}}'],
    rows: 5,
    sampleVars: {
      customerName: 'Aarav Shrestha',
      storeName: 'Luxe Moon Nepal',
      orderId: '#98F1A2B3',
      courierLine: 'Courier: Pathao Parcel',
      trackingLine: 'Tracking ID: PTH-2026-881',
      total: 'NPR 5,200',
    },
  },
  {
    key: 'adminDelivered',
    group: 'admin',
    label: 'Admin: Delivered & Usage Care',
    description: 'Used by the "WA: Delivered" button to send post-delivery usage instructions.',
    tokens: ['{{customerName}}', '{{storeName}}', '{{orderId}}'],
    rows: 4,
    sampleVars: {
      customerName: 'Aarav Shrestha',
      storeName: 'Luxe Moon Nepal',
      orderId: '#98F1A2B3',
    },
  },
  {
    key: 'adminPaymentReminder',
    group: 'admin',
    label: 'Admin: QR Payment Reminder',
    description: 'Used by "WA: QR Reminder" for unpaid Fonepay / eSewa QR orders.',
    tokens: ['{{customerName}}', '{{storeName}}', '{{orderId}}', '{{total}}'],
    rows: 3,
    sampleVars: {
      customerName: 'Aarav Shrestha',
      storeName: 'Luxe Moon Nepal',
      orderId: '#98F1A2B3',
      total: 'NPR 5,200',
    },
  },
  {
    key: 'adminReviewRequest',
    group: 'admin',
    label: 'Admin: Ask for Review',
    description: 'Used by "WA: Ask Review" to invite verified customer feedback.',
    tokens: ['{{customerName}}', '{{storeName}}', '{{orderId}}'],
    rows: 3,
    sampleVars: {
      customerName: 'Aarav Shrestha',
      storeName: 'Luxe Moon Nepal',
      orderId: '#98F1A2B3',
    },
  },
  {
    key: 'adminInquiryReply',
    group: 'admin',
    label: 'Admin: Contact Message Reply',
    description: 'Pre-filled message when clicking "Reply on WhatsApp" inside Admin Messages.',
    tokens: ['{{customerName}}', '{{subject}}', '{{storeName}}'],
    rows: 2,
    sampleVars: {
      customerName: 'Sita Gurung',
      subject: 'Product Usage Query',
      storeName: 'Luxe Moon Nepal',
    },
  },
];
