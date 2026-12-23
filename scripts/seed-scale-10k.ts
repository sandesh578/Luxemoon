import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const TARGET_COUNT = 10000;
const BATCH_SIZE = 1000;
const PREFIX = 'SCALE10K_';

async function cleanup() {
  console.log('Cleaning up SCALE10K synthetic dataset...');
  const started = Date.now();
  await prisma.inventoryLog.deleteMany({
    where: { note: { startsWith: PREFIX } },
  });
  await prisma.adminAuditLog.deleteMany({
    where: { entityId: { startsWith: PREFIX } },
  });
  // OrderItems cascade on Order delete
  await prisma.order.deleteMany({
    where: { customerName: { startsWith: PREFIX } },
  });
  await prisma.product.deleteMany({
    where: { slug: { startsWith: 'scale10k-' } },
  });
  await prisma.user.deleteMany({
    where: { email: { startsWith: 'scale10k.' } },
  });
  console.log(`Cleanup completed in ${Date.now() - started}ms.`);
}

async function seed10k() {
  await cleanup();
  const started = Date.now();

  const existingCat = await prisma.category.findFirst({
    where: { isActive: true, isArchived: false },
    select: { id: true },
  });
  const baseProd = await prisma.product.findFirst({
    where: { isActive: true, isArchived: false },
    select: { id: true },
  });

  console.log(`Seeding ${TARGET_COUNT.toLocaleString()} records per major resource...`);

  // 1. 10,000 Products
  const productIds: string[] = [];
  for (let offset = 0; offset < TARGET_COUNT; offset += BATCH_SIZE) {
    const batch = Array.from({ length: BATCH_SIZE }, (_, idx) => {
      const n = offset + idx + 1;
      const id = `scale10k_prod_${n}`;
      productIds.push(id);
      return {
        id,
        slug: `scale10k-hair-ritual-${n}`,
        name: `${PREFIX}Keratin Treatment Formula #${n}`,
        description: `Scale benchmark product #${n} for 10K catalog validation.`,
        priceInside: 1200 + (n % 3000),
        priceOutside: 1350 + (n % 3000),
        stock: n % 150,
        sku: `${PREFIX}SKU-${String(n).padStart(5, '0')}`,
        categoryId: existingCat?.id ?? null,
        images: ['/products/shampoo.jpg'],
        features: ['Scale Verified', 'Dermatologist Tested'],
        isActive: true,
        isArchived: false,
        isDraft: false,
        isDeleted: false,
        isFeatured: n % 20 === 0,
        isNew: n % 15 === 0,
        isBestSeller: n % 10 === 0,
      };
    });
    await prisma.product.createMany({ data: batch, skipDuplicates: true });
  }
  console.log(`✓ 10,000 Products seeded (${Date.now() - started}ms elapsed)`);

  // 2. 10,000 Users
  const userIds: string[] = [];
  const dummyHash = '$2a$10$scale10kplaceholderhash00000000000000000000000000000';
  for (let offset = 0; offset < TARGET_COUNT; offset += BATCH_SIZE) {
    const batch = Array.from({ length: BATCH_SIZE }, (_, idx) => {
      const n = offset + idx + 1;
      const id = `scale10k_user_${n}`;
      userIds.push(id);
      return {
        id,
        name: `${PREFIX}Customer ${n}`,
        email: `scale10k.user${n}@luxemoon.test`,
        phone: `9800${String(n).padStart(6, '0').slice(-6)}`,
        password: dummyHash,
        isActive: n % 50 !== 0,
      };
    });
    await prisma.user.createMany({ data: batch, skipDuplicates: true });
  }
  console.log(`✓ 10,000 Users seeded (${Date.now() - started}ms elapsed)`);

  // 3. 10,000 Orders + 10,000 OrderItems + 10,000 InventoryLogs + 10,000 AdminAuditLogs
  const statuses = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const;
  const sources = ['WEB', 'WHATSAPP', 'ADMIN_MANUAL'] as const;
  const fallbackProdId = baseProd?.id || productIds[0];

  for (let offset = 0; offset < TARGET_COUNT; offset += BATCH_SIZE) {
    const orderBatch = [];
    const itemBatch = [];
    const invBatch = [];
    const auditBatch = [];

    for (let idx = 0; idx < BATCH_SIZE; idx++) {
      const n = offset + idx + 1;
      const orderId = `scale10k_ord_${n}`;
      const prodId = productIds[n - 1] || fallbackProdId;
      const userId = userIds[n - 1];
      const total = 1500 + (n % 4000);
      const createdAt = new Date(Date.now() - (n % 14) * 86400_000);

      orderBatch.push({
        id: orderId,
        customerName: `${PREFIX}Order_${n}`,
        phone: `9841${String(n).padStart(6, '0').slice(-6)}`,
        province: 'Bagmati',
        district: n % 2 === 0 ? 'Kathmandu' : 'Pokhara',
        address: 'Scale Benchmark Street, Nepal',
        isInsideValley: n % 2 === 0,
        subtotal: total,
        deliveryFee: 0,
        taxAmount: 0,
        total,
        status: statuses[n % statuses.length],
        orderSource: sources[n % sources.length],
        paymentMethod: 'COD' as const,
        paymentReceived: n % 3 === 0,
        ipAddress: `198.51.${n % 250}.${(n * 7) % 250}`,
        userId,
        createdAt,
      });

      itemBatch.push({
        orderId,
        productId: prodId,
        quantity: 1 + (n % 3),
        price: total,
      });

      invBatch.push({
        productId: prodId,
        orderId,
        delta: -1,
        previousStock: 100,
        newStock: 99,
        reason: 'ORDER_PLACED',
        note: `${PREFIX}MOVEMENT_${n}`,
        actorEmail: 'scale10k.bench@luxemoon.test',
        createdAt,
      });

      auditBatch.push({
        adminEmail: 'admin@luxemoonnepal.com',
        action: n % 2 === 0 ? 'ORDER_STATUS_UPDATED' : 'PRODUCT_STOCK_ADJUSTED',
        entityType: n % 2 === 0 ? 'Order' : 'Product',
        entityId: `${PREFIX}${n}`,
        details: { n },
        createdAt,
      });
    }

    await prisma.order.createMany({ data: orderBatch, skipDuplicates: true });
    await prisma.orderItem.createMany({ data: itemBatch });
    await prisma.inventoryLog.createMany({ data: invBatch });
    await prisma.adminAuditLog.createMany({ data: auditBatch });
  }

  const counts = {
    products: await prisma.product.count(),
    users: await prisma.user.count(),
    orders: await prisma.order.count(),
    inventoryLogs: await prisma.inventoryLog.count(),
    adminAuditLogs: await prisma.adminAuditLog.count(),
  };

  console.log('✓ 10K Scale Dataset Ready:', counts, `in ${Date.now() - started}ms`);
}

const isClean = process.argv.includes('--clean');
(isClean ? cleanup() : seed10k())
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
