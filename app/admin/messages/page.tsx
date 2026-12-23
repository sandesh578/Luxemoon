import { prisma } from '@/lib/prisma';
import AdminMessagesClient from './AdminMessagesClient';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AdminMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; subject?: string; status?: string; page?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const search = (params.search || '').trim();
  const subject = params.subject || 'ALL';
  const status = (params.status || 'ALL') as 'ALL' | 'UNRESOLVED' | 'RESOLVED';
  const rawPage = Number.parseInt(params.page || '1', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = 20;

  const where: any = {};
  if (subject && subject !== 'ALL') where.subject = subject;
  if (status === 'UNRESOLVED') where.isResolved = false;
  if (status === 'RESOLVED') where.isResolved = true;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search } },
      { email: { contains: search, mode: 'insensitive' } },
      { message: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [messages, totalFiltered, unresolvedCount] = await Promise.all([
    prisma.contactMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.contactMessage.count({ where }),
    prisma.contactMessage.count({ where: { isResolved: false } }),
  ]);

  const formattedMessages = messages.map((msg) => ({
    ...msg,
    createdAt: msg.createdAt.toISOString(),
  }));

  return (
    <AdminMessagesClient
      initialMessages={formattedMessages}
      totalFiltered={totalFiltered}
      unresolvedCount={unresolvedCount}
      page={page}
      pageSize={pageSize}
      currentSearch={search}
      currentSubject={subject}
      currentStatus={status}
    />
  );
}
