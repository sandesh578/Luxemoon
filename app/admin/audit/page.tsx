import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { ShieldCheck, Download, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { formatNepalDateTime } from '@/lib/nepal-time';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

interface SearchParams {
  page?: string;
  q?: string;
  entityType?: string;
  sort?: string;
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page || '1', 10) || 1);
  const q = (sp.q || '').trim();
  const entityType = (sp.entityType || 'ALL').trim();
  const sort = sp.sort === 'oldest' ? 'oldest' : 'newest';

  const where: Prisma.AdminAuditLogWhereInput = {
    ...(entityType && entityType !== 'ALL' ? { entityType } : {}),
    ...(q
      ? {
          OR: [
            { adminEmail: { contains: q, mode: 'insensitive' } },
            { action: { contains: q, mode: 'insensitive' } },
            { entityId: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [totalCount, logs, entityGroups] = await Promise.all([
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findMany({
      where,
      orderBy: { createdAt: sort === 'oldest' ? 'asc' : 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.adminAuditLog.groupBy({
      by: ['entityType'],
      _count: { _all: true },
      orderBy: { entityType: 'asc' },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const buildUrl = (overrides: Record<string, string | number>) => {
    const params = new URLSearchParams();
    const nextQ = String(overrides.q ?? q);
    const nextEntity = String(overrides.entityType ?? entityType);
    const nextSort = String(overrides.sort ?? sort);
    const nextPage = String(overrides.page ?? page);
    if (nextQ) params.set('q', nextQ);
    if (nextEntity && nextEntity !== 'ALL') params.set('entityType', nextEntity);
    if (nextSort !== 'newest') params.set('sort', nextSort);
    if (nextPage !== '1') params.set('page', nextPage);
    const str = params.toString();
    return str ? `/admin/audit?${str}` : '/admin/audit';
  };

  const exportUrl = `/api/admin/audit/export?${new URLSearchParams({
    ...(q ? { q } : {}),
    ...(entityType !== 'ALL' ? { entityType } : {}),
  }).toString()}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
            Security &amp; Governance
          </span>
          <h1 className="text-3xl font-serif font-bold text-stone-900 flex items-center gap-2">
            <ShieldCheck className="w-7 h-7 text-amber-700" /> Admin Audit Log
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            {totalCount.toLocaleString()} traceable administrative operations recorded.
          </p>
        </div>

        <a
          href={exportUrl}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-stone-900 text-white rounded-xl text-xs font-bold hover:bg-stone-800 transition shrink-0"
        >
          <Download className="w-4 h-4" /> Export CSV
        </a>
      </div>

      {/* Filters */}
      <form
        action="/admin/audit"
        method="GET"
        className="bg-white p-4 rounded-2xl border border-stone-200 shadow-sm flex flex-col md:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Search by action, admin email, or entity ID..."
            className="w-full pl-9 pr-3 py-2 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30"
          />
        </div>
        <select
          name="entityType"
          defaultValue={entityType}
          className="px-3 py-2 border border-stone-200 rounded-xl text-sm bg-white"
        >
          <option value="ALL">All Entities</option>
          {entityGroups.map((g) => (
            <option key={g.entityType} value={g.entityType}>
              {g.entityType} ({g._count._all})
            </option>
          ))}
        </select>
        <select
          name="sort"
          defaultValue={sort}
          className="px-3 py-2 border border-stone-200 rounded-xl text-sm bg-white"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
        </select>
        <button
          type="submit"
          className="px-5 py-2 bg-amber-700 text-white font-bold text-sm rounded-xl hover:bg-amber-800 transition"
        >
          Apply
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-stone-500">
            No matching audit events found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-bold">Timestamp</th>
                  <th className="px-4 py-3 font-bold">Admin</th>
                  <th className="px-4 py-3 font-bold">Action</th>
                  <th className="px-4 py-3 font-bold">Entity</th>
                  <th className="px-4 py-3 font-bold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-stone-50/60">
                    <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                      {formatNepalDateTime(log.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-stone-800">{log.adminEmail}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[10px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-stone-700">
                      {log.entityType}
                      {log.entityId ? ` #${log.entityId.slice(-8)}` : ''}
                    </td>
                    <td className="px-4 py-3 text-stone-600 max-w-md truncate">
                      {log.details ? JSON.stringify(log.details) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 bg-stone-50 border-t border-stone-200 flex items-center justify-between text-xs text-stone-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalCount.toLocaleString()} total)
          </span>
          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link
                href={buildUrl({ page: page - 1 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-bold hover:bg-stone-100"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </Link>
            ) : null}
            {page < totalPages ? (
              <Link
                href={buildUrl({ page: page + 1 })}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-bold hover:bg-stone-100"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
