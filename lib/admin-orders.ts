import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { decimalToNumber } from './decimal';
import { normalizeNepalPhone } from './nepal-validation';

export interface AdminOrderFilterParams {
  page?: number;
  pageSize?: number;
  status?: string;
  source?: string;
  payment?: string;
  zone?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  sort?: string;
}

export interface AdminOrderRow {
  id: string;
  customerName: string;
  phone: string;
  total: number;
  subtotal: number;
  deliveryFee: number;
  taxAmount: number;
  status: string;
  isInsideValley: boolean;
  orderSource: string;
  paymentMethod: string;
  paymentReference: string | null;
  paymentProofUrl: string | null;
  items: Array<{
    id: string;
    quantity: number;
    price: number;
    variantLabel: string | null;
    product: { name: string };
  }>;
  updatedAt: string;
  rejectionReason: string | null;
  returnReason: string | null;
  refundAmount: number | null;
  province: string;
  district: string;
  paymentReceived: boolean;
  paymentVerificationStatus: string;
  paymentVerifiedAt: string | null;
  paymentVerifiedBy: string | null;
  createdAt: string;
  _count: { items: number };
}

const VALID_STATUSES = new Set([
  'PENDING',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'RETURN_REQUESTED',
  'RETURNED',
  'CANCELLED',
  'REFUNDED',
]);
const VALID_SOURCES = new Set(['WEB', 'WHATSAPP', 'ADMIN_MANUAL']);

export function buildAdminOrderWhere(filters: AdminOrderFilterParams): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {};

  if (filters.status && filters.status !== 'ALL' && VALID_STATUSES.has(filters.status)) {
    where.status = filters.status as Prisma.EnumOrderStatusFilter['equals'];
  }

  if (filters.source && filters.source !== 'ALL' && VALID_SOURCES.has(filters.source)) {
    where.orderSource = filters.source as Prisma.EnumOrderSourceFilter['equals'];
  }

  if (filters.payment === 'PAID') {
    where.paymentReceived = true;
  } else if (filters.payment === 'UNPAID') {
    where.paymentReceived = false;
  } else if (filters.payment === 'PROOF_SUBMITTED') {
    where.paymentVerificationStatus = 'PROOF_SUBMITTED';
    where.paymentReceived = false;
  } else if (filters.payment === 'COD') {
    where.paymentMethod = 'COD';
  } else if (filters.payment === 'QR') {
    where.paymentMethod = { in: ['QR_FONEPAY', 'QR_ESEWA', 'BANK_TRANSFER'] };
  }

  if (filters.zone === 'INSIDE') {
    where.isInsideValley = true;
  } else if (filters.zone === 'OUTSIDE') {
    where.isInsideValley = false;
  }

  if (filters.startDate || filters.endDate) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (filters.startDate) {
      const start = new Date(`${filters.startDate}T00:00:00+05:45`);
      if (!Number.isNaN(start.getTime())) createdAt.gte = start;
    }
    if (filters.endDate) {
      const end = new Date(`${filters.endDate}T23:59:59.999+05:45`);
      if (!Number.isNaN(end.getTime())) createdAt.lte = end;
    }
    if (createdAt.gte || createdAt.lte) {
      where.createdAt = createdAt;
    }
  }

  const q = filters.search?.trim();
  if (q) {
    const normalizedPhone = normalizeNepalPhone(q);
    const rawDigits = normalizedPhone || q.replace(/\D/g, '');
    const isPhoneQuery = rawDigits.length >= 6 || /^\+?[\d\s\-()]+$/.test(q);
    where.OR = [
      { customerName: { contains: q, mode: 'insensitive' } },
      { district: { contains: q, mode: 'insensitive' } },
      { id: { contains: q.replace(/^#/, ''), mode: 'insensitive' } },
      ...(isPhoneQuery && rawDigits ? [{ phone: { contains: rawDigits } }] : []),
    ];
  }

  return where;
}

export function buildAdminOrderSort(sort?: string): Prisma.OrderOrderByWithRelationInput[] {
  switch (sort) {
    case 'oldest':
      return [{ createdAt: 'asc' }];
    case 'total_desc':
      return [{ total: 'desc' }, { createdAt: 'desc' }];
    case 'total_asc':
      return [{ total: 'asc' }, { createdAt: 'desc' }];
    default:
      return [{ createdAt: 'desc' }];
  }
}

export async function queryAdminOrders(filters: AdminOrderFilterParams): Promise<{
  orders: AdminOrderRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const rawSize = Number(filters.pageSize);
  const pageSize = Number.isFinite(rawSize) ? Math.min(100, Math.max(10, Math.trunc(rawSize))) : 25;
  const rawPage = Number(filters.page);
  const requestedPage = Number.isFinite(rawPage)
    ? Math.min(10000, Math.max(1, Math.trunc(rawPage)))
    : 1;
  const where = buildAdminOrderWhere(filters);
  const orderBy = buildAdminOrderSort(filters.sort);

  const orderSelect = {
    id: true,
    customerName: true,
    phone: true,
    province: true,
    district: true,
    isInsideValley: true,
    orderSource: true,
    paymentMethod: true,
    paymentReference: true,
    paymentProofUrl: true,
    subtotal: true,
    deliveryFee: true,
    taxAmount: true,
    total: true,
    status: true,
    rejectionReason: true,
    returnReason: true,
    refundAmount: true,
    paymentReceived: true,
    paymentVerificationStatus: true,
    paymentVerifiedAt: true,
    paymentVerifiedBy: true,
    createdAt: true,
    updatedAt: true,
    items: {
      take: 3,
      select: {
        id: true,
        quantity: true,
        price: true,
        variantLabel: true,
        product: { select: { name: true } },
      },
    },
    _count: { select: { items: true } },
  } satisfies Prisma.OrderSelect;

  const [totalCount, initialRows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy,
      skip: (requestedPage - 1) * pageSize,
      take: pageSize,
      select: orderSelect,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const rows =
    safePage !== requestedPage && totalCount > 0
      ? await prisma.order.findMany({
          where,
          orderBy,
          skip: (safePage - 1) * pageSize,
          take: pageSize,
          select: orderSelect,
        })
      : initialRows;

  return {
    orders: rows.map((o) => ({
      ...o,
      subtotal: decimalToNumber(o.subtotal),
      deliveryFee: decimalToNumber(o.deliveryFee),
      taxAmount: decimalToNumber(o.taxAmount),
      total: decimalToNumber(o.total),
      refundAmount: o.refundAmount ? decimalToNumber(o.refundAmount) : null,
      paymentVerifiedAt: o.paymentVerifiedAt ? o.paymentVerifiedAt.toISOString() : null,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
      items: o.items.map((item) => ({
        ...item,
        price: decimalToNumber(item.price),
      })),
    })),
    totalCount,
    page: safePage,
    pageSize,
    totalPages,
  };
}
