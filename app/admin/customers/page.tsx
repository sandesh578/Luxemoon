import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { Search, ChevronLeft, ChevronRight, UserX } from 'lucide-react';
import { addToBlacklist, removeFromBlacklist } from '../actions';
import { formatNepalDate } from '@/lib/nepal-time';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AdminCustomers({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; page?: string }>;
}) {
  await requireAdminPage();
  const params = await searchParams;
  const search = (params.search || '').trim();
  const rawPage = Number.parseInt(params.page || '1', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = 20;

  const where: any = {};
  if (search) {
    where.OR = [
      { phone: { contains: search } },
      { reason: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [blacklisted, total] = await Promise.all([
    prisma.blockedCustomer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.blockedCustomer.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <div>
        <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">
          Fraud &amp; Risk Control
        </span>
        <h1 className="text-3xl font-serif font-bold text-stone-900 flex items-center gap-2.5">
          <UserX className="w-7 h-7 text-red-600" /> Blocked Customers
        </h1>
        <p className="text-sm text-stone-500 mt-0.5">
          {total} blocked phone numbers (auto-normalized for Nepal mobile numbers)
        </p>
      </div>

      {/* Add New */}
      <form
        action={async (formData) => {
          'use server';
          const phone = formData.get('phone') as string;
          const reason = formData.get('reason') as string;
          if (phone && reason) await addToBlacklist(phone, reason);
        }}
        className="bg-white rounded-2xl shadow-sm border border-stone-200 p-6"
      >
        <h2 className="text-base font-bold text-stone-900 mb-4">Block a Customer</h2>
        <div className="flex flex-col md:flex-row gap-3">
          <input
            name="phone"
            required
            placeholder="Phone number (e.g. 98XXXXXXXX)"
            className="flex-1 p-2.5 border border-stone-200 rounded-xl text-sm focus:border-amber-500 outline-none"
          />
          <input
            name="reason"
            required
            placeholder="Reason for blocking (e.g. Repeated fake COD orders)"
            className="flex-1 p-2.5 border border-stone-200 rounded-xl text-sm focus:border-amber-500 outline-none"
          />
          <button className="px-5 py-2.5 bg-red-600 text-white text-sm font-bold rounded-xl hover:bg-red-700 transition-colors">
            Block Phone
          </button>
        </div>
      </form>

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
        <form className="p-4 border-b border-stone-200 bg-[#FBF8F4] flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <input
              name="search"
              defaultValue={search}
              placeholder="Search by phone or reason..."
              className="w-full pl-9 pr-4 py-2 text-sm border border-stone-200 rounded-xl bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-stone-900 text-white text-xs font-bold rounded-xl hover:bg-stone-800"
          >
            Search
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead className="bg-[#FBF8F4] border-b border-stone-200 text-xs uppercase tracking-wider text-stone-600">
              <tr>
                <th className="p-4 text-left font-bold">Phone</th>
                <th className="p-4 text-left font-bold">Reason</th>
                <th className="p-4 text-left font-bold">Blocked On</th>
                <th className="p-4 text-left font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {blacklisted.map((b) => (
                <tr key={b.id} className="hover:bg-stone-50/70">
                  <td className="p-4 font-mono font-bold text-stone-900">{b.phone}</td>
                  <td className="p-4 text-stone-600">{b.reason}</td>
                  <td className="p-4 text-stone-500 text-xs">
                    {formatNepalDate(b.createdAt)}
                  </td>
                  <td className="p-4">
                    <form
                      action={async () => {
                        'use server';
                        await removeFromBlacklist(b.id);
                      }}
                    >
                      <button className="text-xs text-red-600 font-bold hover:underline">
                        Unblock
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
              {blacklisted.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-10 text-center text-stone-400">
                    No blocked customers
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-stone-200 bg-[#FBF8F4]">
            <span className="text-xs text-stone-600 font-medium">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-1.5">
              {page > 1 && (
                <Link
                  href={`/admin/customers?page=${page - 1}&search=${encodeURIComponent(search)}`}
                  className="p-2 bg-white border border-stone-200 rounded-lg hover:border-amber-400"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={`/admin/customers?page=${page + 1}&search=${encodeURIComponent(search)}`}
                  className="p-2 bg-white border border-stone-200 rounded-lg hover:border-amber-400"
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
