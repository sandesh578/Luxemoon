-- Luxe Moon Nepal Production Polish: expiry tracking, explicit payment verification states, and StockAlert back-in-stock signups
DO $$ BEGIN
  CREATE TYPE "PaymentVerificationStatus" AS ENUM ('UNPAID', 'PROOF_SUBMITTED', 'MANUAL_VERIFIED', 'PROVIDER_CONFIRMED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Product"
ADD COLUMN IF NOT EXISTS "expiryDate" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Product_expiryDate_idx" ON "Product"("expiryDate");

ALTER TABLE "Order"
ADD COLUMN IF NOT EXISTS "paymentVerificationStatus" "PaymentVerificationStatus" NOT NULL DEFAULT 'UNPAID',
ADD COLUMN IF NOT EXISTS "paymentVerifiedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "paymentVerifiedBy" TEXT;

UPDATE "Order"
SET "paymentVerificationStatus" = 'MANUAL_VERIFIED'
WHERE "paymentReceived" = true AND "paymentVerificationStatus" = 'UNPAID';

CREATE INDEX IF NOT EXISTS "Order_paymentVerificationStatus_createdAt_idx"
ON "Order"("paymentVerificationStatus", "createdAt");

CREATE TABLE IF NOT EXISTS "StockAlert" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "notifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockAlert_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StockAlert_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "StockAlert_productId_notifiedAt_idx" ON "StockAlert"("productId", "notifiedAt");
CREATE INDEX IF NOT EXISTS "StockAlert_createdAt_idx" ON "StockAlert"("createdAt");
