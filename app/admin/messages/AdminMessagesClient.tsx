'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MailOpen, Mail, Trash2, CheckCircle2, Search, Filter, ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { toggleMessageResolved, deleteMessage, bulkUpdateMessages } from '../actions';
import { buildWhatsAppUrl, renderWhatsAppTemplate, resolveWhatsAppTemplates } from '@/lib/whatsapp';
import { useConfig } from '@/components/Providers';
import { formatNepalDate, formatNepalDateTime } from '@/lib/nepal-time';

type Message = {
    id: string;
    name: string;
    email: string | null;
    phone: string;
    subject: string;
    message: string;
    isResolved: boolean;
    createdAt: string;
};

interface AdminMessagesClientProps {
    initialMessages: Message[];
    totalFiltered: number;
    unresolvedCount: number;
    page: number;
    pageSize: number;
    currentSearch: string;
    currentSubject: string;
    currentStatus: 'ALL' | 'UNRESOLVED' | 'RESOLVED';
}

export default function AdminMessagesClient({
    initialMessages,
    totalFiltered,
    unresolvedCount,
    page,
    pageSize,
    currentSearch,
    currentSubject,
    currentStatus,
}: AdminMessagesClientProps) {
    const router = useRouter();
    const config = useConfig();
    const waTemplates = resolveWhatsAppTemplates(config.whatsappTemplates);
    const [messages, setMessages] = useState<Message[]>(initialMessages);
    const [searchTerm, setSearchTerm] = useState(currentSearch);
    const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    const toggleSelect = (id: string, e: React.MouseEvent | React.ChangeEvent) => {
        e.stopPropagation();
        setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const handleBulkAction = async (action: 'RESOLVE' | 'REOPEN' | 'DELETE') => {
        if (selectedIds.length === 0) return;
        const res = await bulkUpdateMessages(selectedIds, action);
        if (res.success) {
            toast.success(`${res.count ?? selectedIds.length} messages updated`);
            if (action === 'DELETE' && selectedMessage && selectedIds.includes(selectedMessage.id)) {
                setSelectedMessage(null);
            }
            setSelectedIds([]);
            router.refresh();
        } else {
            toast.error('Bulk update failed');
        }
    };

    useEffect(() => {
        setMessages(initialMessages);
    }, [initialMessages]);

    const subjects = ['ALL', 'Order Issue', 'Product Query', 'Collaboration', 'Other'];
    const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));

    const navigateParams = (next: { search?: string; subject?: string; status?: string; page?: number }) => {
        const qs = new URLSearchParams();
        const s = next.search !== undefined ? next.search : currentSearch;
        const sub = next.subject ?? currentSubject;
        const st = next.status ?? currentStatus;
        const p = next.page ?? 1;
        if (s.trim()) qs.set('search', s.trim());
        if (sub && sub !== 'ALL') qs.set('subject', sub);
        if (st && st !== 'ALL') qs.set('status', st);
        if (p > 1) qs.set('page', String(p));
        const qStr = qs.toString();
        router.push(qStr ? `/admin/messages?${qStr}` : '/admin/messages');
    };

    const filteredMessages = messages;

    const handleToggleResolved = async (id: string, currentStatus: boolean, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        try {
            const res = await toggleMessageResolved(id, !currentStatus);
            if (res.success) {
                setMessages(prev => prev.map(m => m.id === id ? { ...m, isResolved: !currentStatus } : m));
                setSelectedMessage(prev => prev?.id === id ? { ...prev, isResolved: !currentStatus } : prev);
                toast.success(`Message marked as ${!currentStatus ? 'Resolved' : 'Unresolved'}`);
                router.refresh();
            } else {
                toast.error(res.error || 'Failed to update message');
            }
        } catch {
            toast.error('An error occurred');
        }
    };

    const handleDelete = async (id: string, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        if (!confirm('Are you sure you want to delete this message?')) return;
        try {
            const res = await deleteMessage(id);
            if (res.success) {
                setMessages(prev => prev.filter(m => m.id !== id));
                if (selectedMessage?.id === id) setSelectedMessage(null);
                toast.success('Message deleted');
            } else {
                toast.error(res.error || 'Failed to delete message');
            }
        } catch {
            toast.error('An error occurred');
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-700">Customer Support</span>
                    <h1 className="font-serif text-3xl font-bold text-stone-900 tracking-tight">Messages</h1>
                    <p className="text-stone-500 text-sm mt-1">Manage customer inquiries and support requests ({unresolvedCount} open).</p>
                </div>
            </div>

            <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200 space-y-3">
                <div className="flex flex-wrap gap-2">
                    {([
                        ['ALL', 'All'],
                        ['UNRESOLVED', `Open (${unresolvedCount})`],
                        ['RESOLVED', 'Resolved'],
                    ] as const).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => navigateParams({ status: key, page: 1 })}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${currentStatus === key ? 'bg-stone-900 text-white' : 'bg-[#FBF8F4] border border-stone-200 text-stone-700 hover:border-amber-400'}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        navigateParams({ search: searchTerm, page: 1 });
                    }}
                    className="flex flex-col md:flex-row gap-3"
                >
                    <div className="relative flex-1">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
                        <input
                            type="text"
                            placeholder="Search by name, email, phone, or message..."
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm focus:border-amber-500 transition-all outline-none"
                        />
                    </div>
                    <div className="relative md:w-56 shrink-0">
                        <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
                        <select
                            value={currentSubject}
                            onChange={e => navigateParams({ subject: e.target.value, page: 1 })}
                            className="w-full pl-10 pr-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm focus:border-amber-500 transition-all outline-none appearance-none"
                        >
                            {subjects.map(s => <option key={s} value={s}>{s === 'ALL' ? 'All Subjects' : s}</option>)}
                        </select>
                    </div>
                    <button type="submit" className="px-4 py-2.5 bg-stone-900 text-white text-xs font-bold rounded-xl hover:bg-stone-800">
                        Search
                    </button>
                </form>
                {selectedIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-200">
                        <span className="text-xs font-bold text-stone-700">{selectedIds.length} selected:</span>
                        <button type="button" onClick={() => handleBulkAction('RESOLVE')} className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold">Bulk Resolve</button>
                        <button type="button" onClick={() => handleBulkAction('REOPEN')} className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold">Bulk Reopen</button>
                        <button type="button" onClick={() => handleBulkAction('DELETE')} className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold">Bulk Delete</button>
                    </div>
                )}
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[800px]">
                        <thead>
                            <tr className="bg-stone-50/50 border-b border-stone-100">
                                <th className="p-5 w-10"></th>
                                <th className="p-5 text-xs font-bold text-stone-500 uppercase tracking-widest w-16 text-center">Status</th>
                                <th className="p-5 text-xs font-bold text-stone-500 uppercase tracking-widest">Customer Details</th>
                                <th className="p-5 text-xs font-bold text-stone-500 uppercase tracking-widest">Subject</th>
                                <th className="p-5 text-xs font-bold text-stone-500 uppercase tracking-widest">Date Received</th>
                                <th className="p-5 text-xs font-bold text-stone-500 uppercase tracking-widest text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-50">
                            {filteredMessages.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="p-12 text-center text-stone-400">
                                        No messages found matching your criteria.
                                    </td>
                                </tr>
                            ) : (
                                filteredMessages.map((msg) => (
                                    <tr
                                        key={msg.id}
                                        onClick={() => setSelectedMessage(msg)}
                                        className={`hover:bg-amber-50/30 transition-colors cursor-pointer group ${!msg.isResolved ? 'bg-white' : 'bg-stone-50/30'}`}
                                    >
                                        <td className="p-5" onClick={(e) => e.stopPropagation()}>
                                            <input type="checkbox" checked={selectedIds.includes(msg.id)} onChange={(e) => toggleSelect(msg.id, e)} aria-label="Select message" className="w-4 h-4 accent-stone-900" />
                                        </td>
                                        <td className="p-5 text-center">
                                            <button
                                                onClick={(e) => handleToggleResolved(msg.id, msg.isResolved, e)}
                                                className={`p-2 rounded-xl transition-colors ${msg.isResolved ? 'bg-green-100 text-green-600' : 'bg-amber-100 text-amber-600 hover:bg-amber-200'}`}
                                                title={msg.isResolved ? "Mark as Unresolved" : "Mark as Resolved"}
                                            >
                                                {msg.isResolved ? <CheckCircle2 className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
                                            </button>
                                        </td>
                                        <td className="p-5">
                                            <div className="font-bold text-stone-900">{msg.name}</div>
                                            <div className="text-xs text-stone-500 mt-1 flex flex-col gap-0.5">
                                                <span>{msg.phone}</span>
                                                {msg.email && <span>{msg.email}</span>}
                                            </div>
                                        </td>
                                        <td className="p-5">
                                            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-stone-100 text-stone-600">
                                                {msg.subject}
                                            </span>
                                        </td>
                                        <td className="p-5">
                                            <div className="text-sm font-medium text-stone-600">
                                                {formatNepalDate(msg.createdAt)}
                                            </div>
                                            <div className="text-xs text-stone-400 mt-1">
                                                {formatNepalDateTime(msg.createdAt)}
                                            </div>
                                        </td>
                                        <td className="p-5 text-right">
                                            <div className="flex items-center justify-end gap-2 md:opacity-0 md:group-hover:opacity-100 opacity-100 transition-opacity">
                                                <button
                                                    type="button"
                                                    aria-label="Delete message"
                                                    onClick={(e) => handleDelete(msg.id, e)}
                                                    className="p-2 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                                                >
                                                    <Trash2 className="w-5 h-5" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                {totalPages > 1 && (
                    <div className="flex items-center justify-between p-4 border-t border-stone-200 bg-[#FBF8F4]">
                        <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                            Showing {filteredMessages.length} of {totalFiltered.toLocaleString()} messages
                        </span>
                        <div className="flex gap-2">
                            <button type="button" onClick={() => navigateParams({ page: Math.max(1, page - 1) })} disabled={page <= 1} className="p-2 rounded-xl bg-white border border-stone-200 disabled:opacity-30 shadow-sm">
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="flex items-center px-4 text-xs font-bold text-stone-700">Page {page} / {totalPages}</span>
                            <button type="button" onClick={() => navigateParams({ page: Math.min(totalPages, page + 1) })} disabled={page >= totalPages} className="p-2 rounded-xl bg-white border border-stone-200 disabled:opacity-30 shadow-sm">
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Message View Modal */}
            {selectedMessage && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setSelectedMessage(null)}>
                    <div className="bg-white rounded-[40px] w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-in zoom-in-95 duration-300" onClick={e => e.stopPropagation()}>
                        <div className="p-6 sm:p-8 border-b border-stone-100 flex flex-wrap items-start justify-between gap-4 bg-amber-50/50">
                            <div>
                                <h3 className="font-serif text-2xl font-bold text-stone-900 mb-2">{selectedMessage.subject}</h3>
                                <div className="flex items-center gap-4 text-sm text-stone-600">
                                    <span className="font-bold text-stone-800">{selectedMessage.name}</span>
                                    <span>•</span>
                                    <span>{formatNepalDateTime(selectedMessage.createdAt)}</span>
                                </div>
                            </div>
                            <button
                                onClick={() => handleToggleResolved(selectedMessage.id, selectedMessage.isResolved)}
                                className={`px-4 py-2 text-xs font-bold rounded-full uppercase tracking-widest flex items-center gap-2 transition-all ${selectedMessage.isResolved ? 'bg-green-100 text-green-700' : 'bg-stone-900 text-white hover:bg-stone-800'}`}
                            >
                                {selectedMessage.isResolved ? (
                                    <><CheckCircle2 className="w-4 h-4" /> Resolved</>
                                ) : (
                                    <><MailOpen className="w-4 h-4" /> Mark Resolved</>
                                )}
                            </button>
                        </div>
                        <div className="p-8 overflow-y-auto align-top">
                            <div className="bg-stone-50 p-6 rounded-3xl mb-8 flex flex-col md:flex-row gap-6 justify-between">
                                <div>
                                    <div className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-1">Phone Number</div>
                                    <div className="text-sm font-medium text-stone-900">{selectedMessage.phone}</div>
                                </div>
                                {selectedMessage.email && (
                                    <div>
                                        <div className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-1">Email Address</div>
                                        <div className="text-sm font-medium text-stone-900">{selectedMessage.email}</div>
                                    </div>
                                )}
                            </div>
                            <div>
                                <div className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-3">Message Content</div>
                                <div className="text-stone-700 whitespace-pre-wrap leading-relaxed">
                                    {selectedMessage.message}
                                </div>
                            </div>
                        </div>
                        <div className="p-5 sm:p-6 border-t border-stone-100 flex flex-wrap justify-end gap-3 bg-stone-50">
                            <button
                                onClick={() => setSelectedMessage(null)}
                                className="px-6 py-3 bg-white border border-stone-200 text-stone-600 font-bold rounded-2xl hover:bg-stone-50 transition-colors"
                            >
                                Close
                            </button>
                            <a
                                href={buildWhatsAppUrl(
                                    selectedMessage.phone,
                                    renderWhatsAppTemplate(waTemplates.adminInquiryReply, {
                                        customerName: selectedMessage.name,
                                        subject: selectedMessage.subject,
                                        storeName: config.storeName || 'Luxe Moon Nepal',
                                    })
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-6 py-3 bg-[#25D366] text-white font-bold rounded-2xl hover:bg-[#1ebe5d] transition-colors flex items-center gap-2"
                            >
                                <MessageCircle className="w-4 h-4" /> Reply on WhatsApp
                            </a>
                            <a
                                href={`tel:${selectedMessage.phone.replace(/[\s-]/g, '')}`}
                                className="px-6 py-3 bg-[#5C3A21] text-white font-bold rounded-2xl hover:bg-[#462c19] transition-colors flex items-center gap-2"
                            >
                                Call Customer
                            </a>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
