'use client';

import React, { useEffect, useState } from 'react';
import { Search, X, Check, Loader2 } from 'lucide-react';

export interface PickerProductOption {
  id: string;
  name: string;
  slug: string;
  sku?: string | null;
  priceInside: number;
  priceOutside: number;
  stock: number;
  images?: string[];
}

interface SingleProps {
  mode?: 'single';
  value: string;
  onSelect: (product: PickerProductOption) => void;
  excludeId?: string;
  placeholder?: string;
  initialLabel?: string;
}

interface MultiProps {
  mode: 'multi';
  values: string[];
  onChange: (ids: string[]) => void;
  excludeId?: string;
  placeholder?: string;
}

const pickerResponseCache = new Map<string, { expiresAt: number; data: PickerProductOption[] }>();
const pickerInflightCache = new Map<string, Promise<PickerProductOption[]>>();

export function ProductSearchPicker(props: SingleProps | MultiProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickerProductOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedLabels, setSelectedLabels] = useState<Record<string, string>>({});

  useEffect(() => {
    const controller = new AbortController();
    const trimmedQuery = query.trim();
    const params = new URLSearchParams({
      paginated: '1',
      includeAll: '1',
      pageSize: '12',
      ...(trimmedQuery ? { q: trimmedQuery } : {}),
    });
    const cacheKey = params.toString();

    const cached = pickerResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      setResults(
        props.excludeId
          ? cached.data.filter((p) => p.id !== props.excludeId)
          : cached.data
      );
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        let reqPromise = pickerInflightCache.get(cacheKey);
        if (!reqPromise) {
          reqPromise = fetch(`/api/products?${cacheKey}`)
            .then(async (res) => {
              if (!res.ok) return [] as PickerProductOption[];
              const json = await res.json();
              const list = Array.isArray(json.products) ? (json.products as PickerProductOption[]) : [];
              pickerResponseCache.set(cacheKey, { expiresAt: Date.now() + 10_000, data: list });
              return list;
            })
            .finally(() => {
              pickerInflightCache.delete(cacheKey);
            });
          pickerInflightCache.set(cacheKey, reqPromise);
        }

        const list = await reqPromise;
        if (controller.signal.aborted) return;
        setResults(
          props.excludeId
            ? list.filter((p) => p.id !== props.excludeId)
            : list
        );
      } catch {
        // Ignore aborted requests
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, props.excludeId]);

  if (props.mode === 'multi') {
    const toggleId = (p: PickerProductOption) => {
      setSelectedLabels((prev) => ({ ...prev, [p.id]: p.name }));
      if (props.values.includes(p.id)) {
        props.onChange(props.values.filter((id) => id !== p.id));
      } else {
        props.onChange([...props.values, p.id]);
      }
    };

    return (
      <div className="space-y-2 border border-stone-200 rounded-xl p-3 bg-stone-50/60">
        {props.values.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pb-1">
            {props.values.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-200"
              >
                <span className="truncate max-w-[180px]">{selectedLabels[id] || id.slice(-8)}</span>
                <button
                  type="button"
                  onClick={() => props.onChange(props.values.filter((v) => v !== id))}
                  aria-label="Remove selected product"
                  className="hover:text-red-700"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={props.placeholder || 'Search catalog by name, SKU, or slug...'}
            className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30"
          />
          {loading && (
            <Loader2 className="w-4 h-4 text-stone-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
          )}
        </div>
        <div className="max-h-44 overflow-y-auto divide-y divide-stone-100 bg-white border border-stone-100 rounded-lg">
          {results.length === 0 ? (
            <p className="text-xs text-stone-400 p-3 text-center">No matching products found.</p>
          ) : (
            results.map((p) => {
              const checked = props.values.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleId(p)}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-stone-50 transition ${
                    checked ? 'bg-amber-50/70 font-semibold text-stone-900' : 'text-stone-700'
                  }`}
                >
                  <span className="truncate pr-2">
                    {p.name}
                    {p.sku ? <span className="text-stone-400 font-mono ml-1.5">[{p.sku}]</span> : null}
                  </span>
                  <span className="flex items-center gap-2 shrink-0 text-[11px] text-stone-500">
                    <span>Stock: {p.stock}</span>
                    {checked && <Check className="w-3.5 h-3.5 text-amber-700" />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // Single mode
  return (
    <div className="space-y-2 border border-stone-200 rounded-xl p-3 bg-stone-50/60">
      {props.value && (
        <div className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
          <span className="truncate">
            Selected: {selectedLabels[props.value] || props.initialLabel || props.value}
          </span>
        </div>
      )}
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={props.placeholder || 'Search products by name, SKU, or slug...'}
          className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30"
        />
        {loading && (
          <Loader2 className="w-4 h-4 text-stone-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>
      <div className="max-h-44 overflow-y-auto divide-y divide-stone-100 bg-white border border-stone-100 rounded-lg">
        {results.length === 0 ? (
          <p className="text-xs text-stone-400 p-3 text-center">No matching products found.</p>
        ) : (
          results.map((p) => {
            const selected = props.value === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedLabels((prev) => ({ ...prev, [p.id]: p.name }));
                  props.onSelect(p);
                }}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-stone-50 transition ${
                  selected ? 'bg-amber-50/80 font-bold text-stone-900' : 'text-stone-700'
                }`}
              >
                <span className="truncate pr-2">
                  {p.name}
                  {p.sku ? <span className="text-stone-400 font-mono ml-1.5">[{p.sku}]</span> : null}
                </span>
                <span className="shrink-0 text-[11px] text-stone-500">
                  {p.priceInside} / Stock {p.stock}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
