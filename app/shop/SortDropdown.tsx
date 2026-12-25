'use client';

import { useSearchParams } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '@/components/Providers';

export function SortDropdown({ className = '' }: { className?: string }) {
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
        <div className={`relative w-full lg:w-auto ${className}`}>
            <select
                aria-label="Sort products"
                value={currentSort}
                onChange={handleSortChange}
                className="appearance-none w-full h-11 bg-[#FAF8F5] border border-stone-200 text-[#2E1F15] pl-3.5 pr-9 rounded-xl text-xs font-semibold hover:border-[#C68A3C]/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C68A3C]/25 cursor-pointer transition-colors"
            >
                <option value="">{t('sort.default')}</option>
                <option value="bestselling">{t('sort.bestSelling')}</option>
                <option value="newest">{t('sort.newestArrivals')}</option>
                <option value="price_asc">{t('sort.priceLowToHigh')}</option>
                <option value="price_desc">{t('sort.priceHighToLow')}</option>
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C3A21]/70 pointer-events-none" />
        </div>
    );
}
