-- Add customizable WhatsApp message templates JSON column to SiteConfig
ALTER TABLE "SiteConfig"
ADD COLUMN IF NOT EXISTS "whatsappTemplates" JSONB DEFAULT '{}'::jsonb;
