'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Edit, Trash2, Folder, RotateCcw, Archive, Search } from 'lucide-react';
import { toast } from 'sonner';
import { deleteCategory, updateCategory } from '../actions';
import Image from 'next/image';
import { optimizeImage } from '@/lib/image';

interface Category {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  description: string | null;
  isActive: boolean;
  isArchived: boolean;
  _count?: {
    products: number;
  };
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [query, setQuery] = useState('');

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      const res = await fetch('/api/categories?includeArchived=1');
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      setCategories(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Failed to load categories');
    } finally {
      setLoading(false);
    }
  };

  const handleArchiveToggle = async (cat: Category, archive: boolean) => {
    const res = await updateCategory(cat.id, { isArchived: archive, isActive: !archive });
    if (res.success) {
      toast.success(archive ? 'Category archived' : 'Category restored');
      fetchCategories();
    } else {
      toast.error(res.error || 'Failed to update category');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to permanently delete this archived category?')) return;

    const res = await deleteCategory(id);
    if (res.success) {
      toast.success('Category deleted');
      fetchCategories();
    } else {
      toast.error(res.error || 'Failed to delete');
    }
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories.filter((c) => {
      const matchesTab = tab === 'archived' ? c.isArchived : !c.isArchived;
      const matchesQuery =
        !q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q);
      return matchesTab && matchesQuery;
    });
  }, [categories, tab, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-serif font-bold text-stone-900">Categories</h1>
          <p className="text-stone-500 text-sm">
            Manage product categories, visibility, archiving &amp; banners.
          </p>
        </div>
        <Link
          href="/admin/categories/new"
          className="bg-stone-900 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-stone-800 transition-colors w-fit"
        >
          <Plus className="w-4 h-4" />
          Add Category
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold border ${
              tab === 'active'
                ? 'bg-stone-900 text-white border-stone-900'
                : 'bg-white text-stone-600 border-stone-200'
            }`}
          >
            Active ({categories.filter((c) => !c.isArchived).length})
          </button>
          <button
            type="button"
            onClick={() => setTab('archived')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold border ${
              tab === 'archived'
                ? 'bg-stone-900 text-white border-stone-900'
                : 'bg-white text-stone-600 border-stone-200'
            }`}
          >
            Archived ({categories.filter((c) => c.isArchived).length})
          </button>
        </div>

        <div className="relative max-w-xs w-full">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter categories..."
            className="w-full pl-9 pr-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-x-auto border border-stone-200">
        <table className="w-full text-left min-w-[650px]">
          <thead className="bg-stone-50 border-b border-stone-200">
            <tr>
              <th className="px-6 py-4 text-xs font-bold text-stone-500 uppercase">Image</th>
              <th className="px-6 py-4 text-xs font-bold text-stone-500 uppercase">Name</th>
              <th className="px-6 py-4 text-xs font-bold text-stone-500 uppercase">Slug</th>
              <th className="px-6 py-4 text-xs font-bold text-stone-500 uppercase">Products</th>
              <th className="px-6 py-4 text-xs font-bold text-stone-500 uppercase">Description</th>
              <th className="px-6 py-4 text-right text-xs font-bold text-stone-500 uppercase">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-6 py-10 text-center text-stone-400">
                  Loading categories...
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-10 text-center text-stone-400">
                  No categories found
                </td>
              </tr>
            ) : (
              visible.map((category) => (
                <tr key={category.id} className="hover:bg-stone-50/50 transition-colors">
                  <td className="px-6 py-4 text-sm text-stone-600">
                    {category.image ? (
                      <Image
                        src={optimizeImage(category.image)}
                        alt={category.name}
                        width={40}
                        height={40}
                        className="w-10 h-10 rounded object-cover border border-stone-200"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded bg-stone-100 flex items-center justify-center text-stone-400">
                        <Folder className="w-5 h-5" />
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <div className="font-bold text-stone-900">{category.name}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-stone-500">{category.slug}</td>
                  <td className="px-6 py-4 text-sm font-semibold text-stone-700">
                    {category._count?.products ?? 0}
                  </td>
                  <td className="px-6 py-4 text-sm text-stone-500 max-w-xs truncate">
                    {category.description || '-'}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-2">
                      <Link
                        href={`/admin/categories/${category.id}`}
                        title="Edit Category"
                        className="p-2 text-stone-400 hover:text-stone-900 transition-colors"
                      >
                        <Edit className="w-4 h-4" />
                      </Link>
                      {!category.isArchived ? (
                        <button
                          type="button"
                          onClick={() => handleArchiveToggle(category, true)}
                          title="Archive Category"
                          className="p-2 text-stone-400 hover:text-amber-700 transition-colors"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleArchiveToggle(category, false)}
                            title="Restore Category"
                            className="p-2 text-stone-400 hover:text-emerald-700 transition-colors"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(category.id)}
                            title="Delete Permanently"
                            className="p-2 text-stone-400 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
