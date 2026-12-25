'use client';

import { useSearchParams } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '@/components/Providers';

export function SortDropdown() {
    const searchParams = useSearchParams();
    const { t } = useI18n();
    const currentSort = searchParams.get('sort') || '';

    const handleSortChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const params = new URLSearchParams(searchParams.toString());
        params.delete('page');
        if (e.target.value) {
            params.set('sort', e.target.value);
        } else {
            params.delete('sort');
        }
        const qs = params.toString();
        window.history.pushState(null, '', qs ? `/shop?${qs}` : '/shop');
    };

    return (
        <div className="relative inline-block">
            <select
                aria-label="Sort products"
                value={currentSort}
                onChange={handleSortChange}
                className="appearance-none h-10 bg-white border border-stone-200 text-stone-700 pl-3.5 pr-9 rounded-xl text-xs font-bold shadow-xs hover:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 cursor-pointer transition-colors"
            >
                <option value="">{t('sort.default')}</option>
                <option value="bestselling">{t('sort.bestSelling')}</option>
                <option value="newest">{t('sort.newestArrivals')}</option>
                <option value="price_asc">{t('sort.priceLowToHigh')}</option>
                <option value="price_desc">{t('sort.priceHighToLow')}</option>
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 pointer-events-none" />
        </div>
    );
}
