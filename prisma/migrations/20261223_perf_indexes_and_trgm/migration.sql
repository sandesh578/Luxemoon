-- Composite storefront & cursor pagination indexes + optional pg_trgm search GIN indexes
CREATE INDEX IF NOT EXISTS "Product_isActive_isArchived_isDraft_isDeleted_createdAt_idx"
  ON "Product"("isActive", "isArchived", "isDraft", "isDeleted", "createdAt");

CREATE INDEX IF NOT EXISTS "Product_isActive_isArchived_isDraft_isDeleted_isFeatured_crea_idx"
  ON "Product"("isActive", "isArchived", "isDraft", "isDeleted", "isFeatured", "createdAt");

CREATE INDEX IF NOT EXISTS "Product_isActive_isArchived_isDraft_isDeleted_isBestSeller__idx"
  ON "Product"("isActive", "isArchived", "isDraft", "isDeleted", "isBestSeller", "totalOrdersCount", "createdAt");

CREATE INDEX IF NOT EXISTS "Product_categoryId_isActive_isArchived_isDraft_isDeleted_st_idx"
  ON "Product"("categoryId", "isActive", "isArchived", "isDraft", "isDeleted", "stock");

CREATE INDEX IF NOT EXISTS "Product_isDeleted_createdAt_id_idx"
  ON "Product"("isDeleted", "createdAt", "id");

CREATE INDEX IF NOT EXISTS "Order_createdAt_id_idx"
  ON "Order"("createdAt", "id");

CREATE INDEX IF NOT EXISTS "Order_total_id_idx"
  ON "Order"("total", "id");

CREATE INDEX IF NOT EXISTS "Order_couponId_phone_idx"
  ON "Order"("couponId", "phone");

CREATE INDEX IF NOT EXISTS "Order_couponId_userId_idx"
  ON "Order"("couponId", "userId");

CREATE INDEX IF NOT EXISTS "User_createdAt_id_idx"
  ON "User"("createdAt", "id");

CREATE INDEX IF NOT EXISTS "InventoryLog_createdAt_id_idx"
  ON "InventoryLog"("createdAt", "id");

CREATE INDEX IF NOT EXISTS "AdminAuditLog_createdAt_id_idx"
  ON "AdminAuditLog"("createdAt", "id");

CREATE INDEX IF NOT EXISTS "ContactMessage_ipAddress_createdAt_idx"
  ON "ContactMessage"("ipAddress", "createdAt");

CREATE INDEX IF NOT EXISTS "LoginAttempt_ip_success_createdAt_idx"
  ON "LoginAttempt"("ip", "success", "createdAt");

-- Fast substring / ILIKE '%q%' search indexes for 10K-100K+ rows
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "Product_name_trgm_idx" ON "Product" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Product_sku_trgm_idx" ON "Product" USING gin ("sku" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Order_customerName_trgm_idx" ON "Order" USING gin ("customerName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Order_phone_trgm_idx" ON "Order" USING gin ("phone" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Order_address_trgm_idx" ON "Order" USING gin ("address" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "User_name_trgm_idx" ON "User" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "User_email_trgm_idx" ON "User" USING gin ("email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "User_phone_trgm_idx" ON "User" USING gin ("phone" gin_trgm_ops);
