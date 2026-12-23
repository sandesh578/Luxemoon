import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import Link from 'next/link';
import { Search, ChevronLeft, ChevronRight, Users, Eye, Download, MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { getSiteConfig } from '@/lib/settings-server';
import { formatCurrency, normalizeCurrencyCode } from '@/lib/currency';
import { decimalToNumber } from '@/lib/decimal';
import { formatNepalDate } from '@/lib/nepal-time';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; page?: string; status?: string; sort?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const search = (params.search || '').trim();
  const status = (params.status || 'ALL').toUpperCase();
  const sort = params.sort || 'newest';
  const rawPage = Number.parseInt(params.page || '1', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = 25;

  const where: Prisma.UserWhereInput = {
    ...(status === 'ACTIVE' ? { isActive: true } : status === 'INACTIVE' ? { isActive: false } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.UserOrderByWithRelationInput =
    sort === 'oldest'
      ? { createdAt: 'asc' }
      : sort === 'name'
        ? { name: 'asc' }
        : { createdAt: 'desc' };

  const [config, users, total] = await Promise.all([
    getSiteConfig(),
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
        createdAt: true,
      },
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  const userIds = users.map((u) => u.id);
  const orderAggregates =
    userIds.length > 0
      ? await prisma.order.groupBy({
          by: ['userId'],
          where: { userId: { in: userIds } },
          _count: { id: true },
          _sum: { total: true },
          _max: { createdAt: true },
        })
      : [];

  const statsByUserId = new Map(
    orderAggregates
      .filter((g) => g.userId)
      .map((g) => [
        g.userId as string,
        {
          orderCount: g._count.id,
          totalSpend: decimalToNumber(g._sum.total),
          lastOrder: g._max.createdAt,
        },
      ])
  );

  const currencyCode = normalizeCurrencyCode(config.currencyCode);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const buildUrl = (nextPage: number) => {
    const sp = new URLSearchParams();
    if (search) sp.set('search', search);
    if (status !== 'ALL') sp.set('status', status);
    if (sort !== 'newest') sp.set('sort', sort);
    sp.set('page', String(nextPage));
    return `/admin/users?${sp.toString()}`;
  };

  const exportUrl = `/api/admin/users/export?${new URLSearchParams({
    ...(search ? { q: search } : {}),
    ...(status !== 'ALL' ? { status } : {}),
  }).toString()}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
            Customer Accounts
          </span>
          <h1 className="text-3xl font-serif font-bold text-stone-900 flex items-center gap-2.5">
            <Users className="w-7 h-7 text-amber-700" /> Users
          </h1>
          <p className="text-sm text-stone-500 mt-0.5">
            {total.toLocaleString()} registered customers
          </p>
        </div>

        <a
          href={exportUrl}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-stone-900 text-white rounded-xl text-xs font-bold hover:bg-stone-800 transition"
        >
          <Download className="w-4 h-4" /> Export CSV
        </a>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
        <form className="p-4 border-b border-stone-200 bg-[#FBF8F4] flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <input
              name="search"
              defaultValue={search}
              placeholder="Search by name, email, or phone..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-amber-500 bg-white"
            />
          </div>
          <select
            name="status"
            defaultValue={status}
            className="px-3 py-2 text-sm border border-stone-200 rounded-xl bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Deactivated</option>
          </select>
          <select
            name="sort"
            defaultValue={sort}
            className="px-3 py-2 text-sm border border-stone-200 rounded-xl bg-white"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="name">Name (A-Z)</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 bg-stone-900 text-white text-xs font-bold rounded-xl hover:bg-stone-800"
          >
            Apply
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[850px]">
            <thead className="bg-[#FBF8F4] border-b border-stone-200 text-xs uppercase tracking-wider text-stone-600">
              <tr>
                <th className="p-4 text-left font-bold">Name</th>
                <th className="p-4 text-left font-bold">Email</th>
                <th className="p-4 text-left font-bold">Phone</th>
                <th className="p-4 text-left font-bold">Status</th>
                <th className="p-4 text-left font-bold">Orders</th>
                <th className="p-4 text-left font-bold">Total Spend</th>
                <th className="p-4 text-left font-bold">Last Order</th>
                <th className="p-4 text-left font-bold">Joined</th>
                <th className="p-4 text-left font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {users.map((user) => {
                const stats = statsByUserId.get(user.id) || {
                  orderCount: 0,
                  totalSpend: 0,
                  lastOrder: null,
                };
                return (
                  <tr key={user.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="p-4 font-bold text-stone-900">{user.name}</td>
                    <td className="p-4 text-stone-600">{user.email}</td>
                    <td className="p-4 text-stone-600 font-mono text-xs">{user.phone || '—'}</td>
                    <td className="p-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          user.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {user.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center px-2.5 py-0.5 bg-stone-100 text-stone-800 rounded-full text-xs font-bold tabular-nums">
                          {stats.orderCount}
                        </span>
                        {stats.orderCount >= 2 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                            Repeat
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4 font-bold text-stone-900 tabular-nums">
                      {formatCurrency(stats.totalSpend, currencyCode)}
                    </td>
                    <td className="p-4 text-stone-500 text-xs">
                      {stats.lastOrder ? formatNepalDate(stats.lastOrder) : '—'}
                    </td>
                    <td className="p-4 text-stone-500 text-xs">{formatNepalDate(user.createdAt)}</td>
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <Link
                          href={`/admin/users/${user.id}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:text-amber-900"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </Link>
                        {user.phone && (
                          <a
                            href={buildWhatsAppUrl(
                              user.phone,
                              `Namaste ${user.name} ji from ${config.storeName || 'Luxe Moon Nepal'}!`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#128C7E] hover:underline"
                            title="Chat on WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-10 text-center text-stone-400">
                    No users found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-stone-200 bg-[#FBF8F4]">
            <span className="text-xs text-stone-600 font-medium">
              Page {page} of {totalPages} ({total.toLocaleString()} users)
            </span>
            <div className="flex gap-1.5">
              {page > 1 && (
                <Link
                  href={buildUrl(page - 1)}
                  className="p-2 bg-white border border-stone-200 rounded-lg hover:border-amber-400 transition"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={buildUrl(page + 1)}
                  className="p-2 bg-white border border-stone-200 rounded-lg hover:border-amber-400 transition"
                >
                  <ChevronRight className="w-4 h-4" />
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
