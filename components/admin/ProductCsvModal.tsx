'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload, Download, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { importProductsCsv } from '@/app/admin/actions';

function parseCsvRecords(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"' && inQuotes && clean[i + 1] === '"') {
      cur += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      row.push(cur.trim());
      cur = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cur.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  row.push(cur.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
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
    const parsedLines = parseCsvRecords(csvText);
    if (parsedLines.length < 2) {
      toast.error('CSV must include a header row and at least one product row.');
      return;
    }
    if (parsedLines.length - 1 > 500) {
      toast.error('CSV import supports at most 500 rows per batch. Please split the file.');
      return;
    }

    const headers = parsedLines[0].map((h) => h.toLowerCase());
    const unescapeFormulaPrefix = (val: string) =>
      val.startsWith("'") && /^'[=+\-@\t\r]/.test(val) ? val.slice(1) : val;

    const rows: Array<{
      slug: string;
      name: string;
      sku?: string;
      priceInside: number;
      priceOutside: number;
      originalPrice?: number | null;
      stock: number;
      expiryDate?: string | null;
      isActive: boolean;
      description?: string;
    }> = [];

    for (let idx = 1; idx < parsedLines.length; idx++) {
      const cols = parsedLines[idx];
      const record: Record<string, string> = {};
      headers.forEach((h, cIdx) => {
        record[h] = unescapeFormulaPrefix(cols[cIdx] ?? '');
      });

      const priceInside = Number(record.priceinside);
      const priceOutside = record.priceoutside ? Number(record.priceoutside) : priceInside;
      const stockNum = record.stock === '' || record.stock === undefined ? 0 : Number(record.stock);
      if (!Number.isFinite(priceInside) || priceInside < 0 || !Number.isFinite(priceOutside) || priceOutside < 0) {
        toast.error(`Row ${idx + 1}: Invalid priceInside/priceOutside value.`);
        return;
      }
      if (!Number.isInteger(stockNum) || stockNum < 0) {
        toast.error(`Row ${idx + 1}: Stock must be a non-negative integer.`);
        return;
      }
      const hasOrigPriceCol = Object.prototype.hasOwnProperty.call(record, 'originalprice');
      const origPrice = hasOrigPriceCol
        ? record.originalprice
          ? Number(record.originalprice)
          : null
        : undefined;
      if (origPrice !== undefined && origPrice !== null && (!Number.isFinite(origPrice) || origPrice < 0)) {
        toast.error(`Row ${idx + 1}: Invalid originalPrice value.`);
        return;
      }
      const hasExpiryCol = Object.prototype.hasOwnProperty.call(record, 'expirydate');
      const expiryVal = hasExpiryCol ? record.expirydate || null : undefined;

      rows.push({
        slug: record.slug || '',
        name: record.name || '',
        sku: record.sku || undefined,
        priceInside,
        priceOutside,
        originalPrice: origPrice,
        stock: stockNum,
        expiryDate: expiryVal,
        isActive: record.isactive ? record.isactive.toLowerCase() !== 'false' : true,
        description: record.description || undefined,
      });
    }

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
