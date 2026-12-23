export const PROVINCES = [
  'Koshi',
  'Madhesh',
  'Bagmati',
  'Gandaki',
  'Lumbini',
  'Karnali',
  'Sudurpashchim',
];

export const CATEGORIES = [
  'Shampoo',
  'Treatment',
  'Serum',
  'Kits',
  'Accessories',
  'Conditioner',
  'Hair Oil',
  'Hair Mask',
];

export const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'RETURN_REQUESTED',
  'RETURNED',
  'CANCELLED',
  'REFUNDED',
] as const;

export const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-800',
  CONFIRMED: 'bg-blue-100 text-blue-800',
  SHIPPED: 'bg-purple-100 text-purple-800',
  DELIVERED: 'bg-green-100 text-green-800',
  RETURN_REQUESTED: 'bg-orange-100 text-orange-800',
  RETURNED: 'bg-stone-200 text-stone-700',
  CANCELLED: 'bg-red-100 text-red-800',
  REFUNDED: 'bg-teal-100 text-teal-800',
};

export const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  RETURN_REQUESTED: 'Return Requested',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};
