import { requireAdminPage } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getSiteConfig } from '@/lib/settings-server';
import { listAdminShoppableVideos } from '../actions';
import { AdminVideosClient } from './AdminVideosClient';

export const dynamic = 'force-dynamic';

export default async function AdminVideosPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string; status?: string }>;
}) {
  await requireAdminPage();

  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page || '1', 10) || 1);
  const search = (sp.q || '').trim();
  const rawStatus = (sp.status || 'ALL').toUpperCase();
  const status = (
    ['ALL', 'PUBLISHED', 'DRAFT', 'FEATURED'].includes(rawStatus) ? rawStatus : 'ALL'
  ) as 'ALL' | 'PUBLISHED' | 'DRAFT' | 'FEATURED';

  const [data, config, homepage] = await Promise.all([
    listAdminShoppableVideos({ page, pageSize: 15, search, status }),
    getSiteConfig(),
    prisma.homepageContent.findUnique({
      where: { id: 1 },
      select: { communityTitle: true, communitySubtitle: true },
    }),
  ]);

  const currencyCode = config.currencyCode === 'USD' ? 'USD' : 'NPR';

  return (
    <AdminVideosClient
      initialVideos={data.videos}
      initialTotalCount={data.totalCount}
      initialPage={data.page}
      initialTotalPages={data.totalPages}
      initialStats={data.stats}
      initialSearch={search}
      initialStatus={status}
      currencyCode={currencyCode}
      initialSectionTitle={homepage?.communityTitle || 'Real People. Real Routines. Real Results.'}
      initialSectionSubtitle={
        homepage?.communitySubtitle ||
        'Discover how our community enjoys their favourite Luxe Moon products.'
      }
    />
  );
}
