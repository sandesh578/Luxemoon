-- Additive non-destructive homepage configuration polish
ALTER TABLE "HomepageContent"
  ADD COLUMN IF NOT EXISTS "heroAutoplayMs" INTEGER NOT NULL DEFAULT 6500,
  ADD COLUMN IF NOT EXISTS "sectionsConfig" JSONB NOT NULL DEFAULT '[]'::jsonb;
