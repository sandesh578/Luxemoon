-- Enterprise Upgrade: Variants, Tax, Returns/Refunds, Wishlist, Inventory Ledger & Scale Indexes

DO $$ BEGIN
  ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'RETURN_REQUESTED';
  ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'RETURNED';
  ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'REFUNDED';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Product"
ADD COLUMN IF NOT EXISTS "variants" JSONB DEFAULT '[]';

ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "passwordUpdatedAt" TIMESTAMP(3);

ALTER TABLE "Order"
ADD COLUMN IF NOT EXISTS "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "deliveryFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "returnReason" TEXT,
ADD COLUMN IF NOT EXISTS "refundAmount" DECIMAL(14,2),
ADD COLUMN IF NOT EXISTS "refundedAt" TIMESTAMP(3);

ALTER TABLE "OrderItem"
ADD COLUMN IF NOT EXISTS "variantLabel" TEXT;

ALTER TABLE "SiteConfig"
ADD COLUMN IF NOT EXISTS "taxRatePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "taxIncludedInPrice" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "HomepageContent"
ADD COLUMN IF NOT EXISTS "noticeBarStill" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "WishlistItem" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WishlistItem_userId_productId_key" ON "WishlistItem"("userId", "productId");
CREATE INDEX IF NOT EXISTS "WishlistItem_userId_createdAt_idx" ON "WishlistItem"("userId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "InventoryLog" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "orderId" TEXT,
  "delta" INTEGER NOT NULL,
  "previousStock" INTEGER NOT NULL,
  "newStock" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "note" TEXT,
  "actorEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InventoryLog_productId_createdAt_idx" ON "InventoryLog"("productId", "createdAt");
CREATE INDEX IF NOT EXISTS "InventoryLog_orderId_idx" ON "InventoryLog"("orderId");
CREATE INDEX IF NOT EXISTS "InventoryLog_reason_createdAt_idx" ON "InventoryLog"("reason", "createdAt");
CREATE INDEX IF NOT EXISTS "InventoryLog_createdAt_idx" ON "InventoryLog"("createdAt");

DO $$ BEGIN
  ALTER TABLE "InventoryLog" ADD CONSTRAINT "InventoryLog_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "InventoryLog" ADD CONSTRAINT "InventoryLog_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "Category_isActive_isArchived_deletedAt_idx" ON "Category"("isActive", "isArchived", "deletedAt");
CREATE INDEX IF NOT EXISTS "Product_stock_idx" ON "Product"("stock");
CREATE INDEX IF NOT EXISTS "Product_updatedAt_idx" ON "Product"("updatedAt");
CREATE INDEX IF NOT EXISTS "Coupon_isActive_expiresAt_createdAt_idx" ON "Coupon"("isActive", "expiresAt", "createdAt");
CREATE INDEX IF NOT EXISTS "AdminAuditLog_action_createdAt_idx" ON "AdminAuditLog"("action", "createdAt");
CREATE INDEX IF NOT EXISTS "AdminAuditLog_adminEmail_createdAt_idx" ON "AdminAuditLog"("adminEmail", "createdAt");
