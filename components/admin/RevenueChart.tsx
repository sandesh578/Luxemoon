'use client';

import React, { useMemo, useState } from 'react';
import { formatCurrency, type CurrencyCode } from '@/lib/currency';

export interface DailyMetric {
  date: string;
  label: string;
  revenue: number;
  orders: number;
}

export function RevenueChart({
  data,
  currencyCode = 'NPR',
}: {
  data: DailyMetric[];
  currencyCode?: CurrencyCode;
}) {
  const [range, setRange] = useState<7 | 14 | 30>(14);

  const visibleData = useMemo(() => {
    if (!data || data.length === 0) return [];
    return data.slice(-range);
  }, [data, range]);

  if (!data || data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-stone-400 bg-white rounded-2xl border border-stone-200 p-5">
        No recent order activity.
      </div>
    );
  }

  const maxRevenue = Math.max(1, ...visibleData.map((d) => d.revenue));
  const totalRevenue = visibleData.reduce((s, d) => s + d.revenue, 0);
  const totalOrders = visibleData.reduce((s, d) => s + d.orders, 0);

  return (
    <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wider">
            {range}-Day Sales Velocity
          </h2>
          <p className="text-xs text-stone-500">
            Confirmed, shipped &amp; delivered orders
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-[11px] font-bold">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRange(days)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  range === days
                    ? 'bg-stone-900 text-white shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {days}D
              </button>
            ))}
          </div>
          <div className="text-right tabular-nums">
            <div className="text-base md:text-lg font-bold text-stone-900">
              {formatCurrency(totalRevenue, currencyCode)}
            </div>
            <div className="text-[11px] text-stone-500">
              {totalOrders} orders in {range}d
            </div>
          </div>
        </div>
      </div>

      <div
        className="grid gap-1 items-end h-36 pt-2"
        style={{ gridTemplateColumns: `repeat(${visibleData.length}, minmax(0, 1fr))` }}
      >
        {visibleData.map((point, idx) => {
          const heightPct = Math.max(6, Math.round((point.revenue / maxRevenue) * 100));
          const showLabel =
            range <= 14 || idx === 0 || idx === visibleData.length - 1 || idx % 5 === 0;
          return (
            <div
              key={point.date}
              className="flex flex-col items-center h-full justify-end group relative"
            >
              <div className="opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none absolute -top-9 bg-stone-900 text-white text-[10px] px-2 py-1 rounded-md whitespace-nowrap z-10 shadow-md">
                {point.label}: {formatCurrency(point.revenue, currencyCode)} ({point.orders})
              </div>
              <div
                className={`w-full rounded-t-md transition-all ${
                  point.revenue > 0
                    ? 'bg-gradient-to-t from-amber-600 to-amber-400 group-hover:from-stone-900 group-hover:to-stone-700'
                    : 'bg-stone-100'
                }`}
                style={{ height: `${heightPct}%` }}
              />
              <span className="text-[9px] text-stone-400 mt-1.5 truncate w-full text-center h-3.5">
                {showLabel ? point.label : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
