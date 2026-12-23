const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const STATEMENTS = [
  'CREATE EXTENSION IF NOT EXISTS pg_trgm',
  'CREATE INDEX IF NOT EXISTS "Product_name_trgm_idx" ON "Product" USING gin ("name" gin_trgm_ops)',
  'CREATE INDEX IF NOT EXISTS "Product_sku_trgm_idx" ON "Product" USING gin ("sku" gin_trgm_ops)',
  'CREATE INDEX IF NOT EXISTS "Order_customerName_trgm_idx" ON "Order" USING gin ("customerName" gin_trgm_ops)',
  'CREATE INDEX IF NOT EXISTS "Order_phone_trgm_idx" ON "Order" USING gin ("phone" gin_trgm_ops)',
  'CREATE INDEX IF NOT EXISTS "Order_address_trgm_idx" ON "Order" USING gin ("address" gin_trgm_ops)',
  'CREATE INDEX IF NOT EXISTS "User_name_trgm_idx" ON "User" USING gin ("name" gin_trgm_ops)',
  'CREATE INDEX IF NOT EXISTS "User_email_trgm_idx" ON "User" USING gin ("email" gin_trgm_ops)',
  'CREATE INDEX IF NOT EXISTS "User_phone_trgm_idx" ON "User" USING gin ("phone" gin_trgm_ops)',
];

async function main() {
  for (const sql of STATEMENTS) {
    await prisma.$executeRawUnsafe(sql);
  }
  console.log('pg_trgm extension and GIN trigram search indexes applied successfully.');
}

main()
  .catch((err) => {
    console.warn('pg_trgm GIN index setup warning:', err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
