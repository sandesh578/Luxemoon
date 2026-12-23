import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { InventoryClient } from './InventoryClient';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

interface SearchParams {
  tab?: string;
  q?: string;
  stockFilter?: string;
  reason?: string;
  page?: string;
}

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const tab = sp.tab === 'ledger' ? 'ledger' : sp.tab === 'alerts' ? 'alerts' : 'levels';
  const q = (sp.q || '').trim();
  const stockFilter = (sp.stockFilter || 'ALL').trim();
  const reasonFilter = (sp.reason || 'ALL').trim();
  const page = Math.max(1, Number.parseInt(sp.page || '1', 10) || 1);
  const expiringCutoff = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);

  const [lowStockCount, outOfStockCount, expiringSoonCount, pendingAlertCount] = await Promise.all([
    prisma.product.count({ where: { isArchived: false, isDeleted: false, stock: { gt: 0, lte: 10 } } }),
    prisma.product.count({ where: { isArchived: false, isDeleted: false, stock: 0 } }),
    prisma.product.count({
      where: { isArchived: false, isDeleted: false, expiryDate: { lte: expiringCutoff } },
    }),
    prisma.stockAlert.count({ where: { notifiedAt: null } }),
  ]);

  if (tab === 'alerts') {
    const alertWhere: Prisma.StockAlertWhereInput = q
      ? {
          OR: [
            { email: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
            { product: { name: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {};

    const [totalCount, alerts] = await Promise.all([
      prisma.stockAlert.count({ where: alertWhere }),
      prisma.stockAlert.findMany({
        where: alertWhere,
        orderBy: [{ notifiedAt: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          product: { select: { name: true, slug: true, stock: true } },
        },
      }),
    ]);

    return (
      <InventoryClient
        tab="alerts"
        q={q}
        stockFilter={stockFilter}
        reasonFilter={reasonFilter}
        page={page}
        totalPages={Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
        totalCount={totalCount}
        lowStockCount={lowStockCount}
        outOfStockCount={outOfStockCount}
        expiringSoonCount={expiringSoonCount}
        pendingAlertCount={pendingAlertCount}
        products={[]}
        ledgerRows={[]}
        alertRows={alerts.map((a) => ({
          id: a.id,
          productId: a.productId,
          productName: a.product.name,
          productSlug: a.product.slug,
          productStock: a.product.stock,
          email: a.email,
          phone: a.phone,
          notifiedAt: a.notifiedAt ? a.notifiedAt.toISOString() : null,
          createdAt: a.createdAt.toISOString(),
        }))}
      />
    );
  }

  if (tab === 'ledger') {
    const where: Prisma.InventoryLogWhereInput = {
      ...(reasonFilter && reasonFilter !== 'ALL' ? { reason: reasonFilter } : {}),
      ...(q
        ? {
            OR: [
              { product: { name: { contains: q, mode: 'insensitive' } } },
              { orderId: { contains: q.replace(/^#/, ''), mode: 'insensitive' } },
              { actorEmail: { contains: q, mode: 'insensitive' } },
              { note: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [totalCount, rows] = await Promise.all([
      prisma.inventoryLog.count({ where }),
      prisma.inventoryLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          product: { select: { name: true, sku: true } },
        },
      }),
    ]);

    return (
      <InventoryClient
        tab="ledger"
        q={q}
        stockFilter={stockFilter}
        reasonFilter={reasonFilter}
        page={page}
        totalPages={Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
        totalCount={totalCount}
        lowStockCount={lowStockCount}
        outOfStockCount={outOfStockCount}
        expiringSoonCount={expiringSoonCount}
        pendingAlertCount={pendingAlertCount}
        products={[]}
        ledgerRows={rows.map((r) => ({
          id: r.id,
          productId: r.productId,
          productName: r.product.name,
          sku: r.product.sku,
          orderId: r.orderId,
          delta: r.delta,
          previousStock: r.previousStock,
          newStock: r.newStock,
          reason: r.reason,
          note: r.note,
          actorEmail: r.actorEmail,
          createdAt: r.createdAt.toISOString(),
        }))}
        alertRows={[]}
      />
    );
  }

  const productWhere: Prisma.ProductWhereInput = {
    isArchived: false,
    isDeleted: false,
    ...(stockFilter === 'LOW'
      ? { stock: { gt: 0, lte: 10 } }
      : stockFilter === 'OUT'
        ? { stock: 0 }
        : stockFilter === 'HEALTHY'
          ? { stock: { gt: 10 } }
          : stockFilter === 'EXPIRING'
            ? { expiryDate: { lte: expiringCutoff } }
            : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { sku: { contains: q, mode: 'insensitive' } },
            { slug: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [totalCount, productRows] = await Promise.all([
    prisma.product.count({ where: productWhere }),
    prisma.product.findMany({
      where: productWhere,
      orderBy: [{ stock: 'asc' }, { updatedAt: 'desc' }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        stock: true,
        expiryDate: true,
        totalOrdersCount: true,
        isActive: true,
        isArchived: true,
        category: { select: { name: true } },
      },
    }),
  ]);

  return (
    <InventoryClient
      tab="levels"
      q={q}
      stockFilter={stockFilter}
      reasonFilter={reasonFilter}
      page={page}
      totalPages={Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
      totalCount={totalCount}
      lowStockCount={lowStockCount}
      outOfStockCount={outOfStockCount}
      expiringSoonCount={expiringSoonCount}
      pendingAlertCount={pendingAlertCount}
      products={productRows.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        stock: p.stock,
        expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
        totalOrdersCount: p.totalOrdersCount,
        isActive: p.isActive,
        isArchived: p.isArchived,
        categoryName: p.category?.name || null,
      }))}
      ledgerRows={[]}
      alertRows={[]}
    />
  );
}
