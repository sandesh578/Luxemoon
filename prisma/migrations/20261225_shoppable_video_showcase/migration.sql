-- Additive, non-destructive migration for Dedicated ShoppableVideo Showcase

ALTER TABLE "HomepageContent"
ADD COLUMN IF NOT EXISTS "communityTitle" TEXT DEFAULT 'Real People. Real Routines. Real Results.',
ADD COLUMN IF NOT EXISTS "communitySubtitle" TEXT DEFAULT 'Discover how our community enjoys their favourite Luxe Moon products.';

CREATE TABLE IF NOT EXISTS "ShoppableVideo" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "videoUrl" TEXT NOT NULL,
    "videoPublicId" TEXT,
    "posterUrl" TEXT,
    "posterPublicId" TEXT,
    "creatorName" TEXT,
    "caption" TEXT,
    "productId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "durationSeconds" DOUBLE PRECISION,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShoppableVideo_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'ShoppableVideo_productId_fkey'
    ) THEN
        ALTER TABLE "ShoppableVideo"
        ADD CONSTRAINT "ShoppableVideo_productId_fkey"
        FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "ShoppableVideo_isPublished_sortOrder_createdAt_idx" ON "ShoppableVideo"("isPublished", "sortOrder", "createdAt");
CREATE INDEX IF NOT EXISTS "ShoppableVideo_isPublished_isFeatured_sortOrder_idx" ON "ShoppableVideo"("isPublished", "isFeatured", "sortOrder");
CREATE INDEX IF NOT EXISTS "ShoppableVideo_productId_idx" ON "ShoppableVideo"("productId");
CREATE INDEX IF NOT EXISTS "ShoppableVideo_createdAt_id_idx" ON "ShoppableVideo"("createdAt", "id");
