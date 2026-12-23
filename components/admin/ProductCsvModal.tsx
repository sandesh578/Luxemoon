'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload, Download, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { importProductsCsv } from '@/app/admin/actions';

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && inQuotes && line[i + 1] === '"') {
      cur += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function ProductCsvToolbar() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      toast.error('CSV must include a header row and at least one product row.');
      return;
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const rows = lines.slice(1, 501).map((line) => {
      const cols = parseCsvLine(line);
      const record: Record<string, string> = {};
      headers.forEach((h, idx) => {
        record[h] = cols[idx] ?? '';
      });
      return {
        slug: record.slug || '',
        name: record.name || '',
        sku: record.sku || undefined,
        priceInside: Number(record.priceinside || 0),
        priceOutside: Number(record.priceoutside || record.priceinside || 0),
        originalPrice: record.originalprice ? Number(record.originalprice) : null,
        stock: Number.parseInt(record.stock || '0', 10) || 0,
        expiryDate: record.expirydate || null,
        isActive: record.isactive ? record.isactive.toLowerCase() !== 'false' : true,
        description: record.description || undefined,
      };
    });

    setImporting(true);
    try {
      const res = await importProductsCsv(rows);
      if (res.success) {
        toast.success(`CSV processed: ${res.created} created, ${res.updated} updated.`);
        setOpen(false);
        setCsvText('');
        router.refresh();
      } else {
        toast.error(res.error || 'Import failed');
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href="/api/admin/products/export"
          className="px-3.5 py-2.5 bg-white border border-stone-200 text-stone-700 text-xs font-bold rounded-xl flex items-center gap-1.5 hover:border-stone-900 transition-colors"
        >
          <Download className="w-3.5 h-3.5" /> Export CSV
        </a>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="px-3.5 py-2.5 bg-white border border-stone-200 text-stone-700 text-xs font-bold rounded-xl flex items-center gap-1.5 hover:border-amber-400 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" /> Import CSV
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 max-w-xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold text-stone-900">Import Products CSV</h3>
              <button type="button" onClick={() => setOpen(false)} className="p-1 text-stone-400 hover:text-stone-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-stone-500">
              Upserts by <code className="bg-stone-100 px-1 rounded">slug</code> (max 500 rows/batch). Columns:{' '}
              <code className="bg-stone-100 px-1 rounded">slug,name,sku,priceInside,priceOutside,originalPrice,stock,expiryDate,isActive,description</code>
            </p>
            <form onSubmit={handleImport} className="space-y-3">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFile}
                className="block w-full text-xs text-stone-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-stone-100 file:font-bold"
              />
              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={'slug,name,sku,priceInside,priceOutside,stock,expiryDate\nmy-shampoo,Silk Shampoo,LM-009,1800,1950,30,2028-06-30'}
                className="w-full p-3 border border-stone-200 rounded-xl font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={importing || !csvText.trim()}
                  className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Import Now
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
