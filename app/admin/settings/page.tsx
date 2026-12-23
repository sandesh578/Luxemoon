import SettingsClient from './SettingsClient';
import { getSiteConfigForAdmin } from '@/lib/settings-server';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export default async function SettingsPage() {
  await requireAdminPage();
  const config = await getSiteConfigForAdmin();

  return (
    <SettingsClient
      initialData={{
        ...config,
        globalDiscountStart: toIsoOrNull(config.globalDiscountStart),
        globalDiscountEnd: toIsoOrNull(config.globalDiscountEnd),
      }}
    />
  );
}
