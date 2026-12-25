'use client';

import React, { useState } from 'react';
import { Phone, Mail, MapPin, MessageCircle, Send, CheckCircle2, AlertCircle, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { useConfig, useI18n } from '@/components/Providers';
import { buildWhatsAppUrl, renderWhatsAppTemplate, resolveWhatsAppTemplates } from '@/lib/whatsapp';

interface ContactConfig {
    contactPhone: string;
    contactEmail: string;
    contactAddress: string;
    whatsappNumber?: string | null;
}

type ContactSubject = 'Order Issue' | 'Product Query' | 'Collaboration' | 'Other';

interface FormData {
    name: string;
    email: string;
    phone: string;
    subject: ContactSubject;
    message: string;
}

const VALID_SUBJECTS = new Set<ContactSubject>(['Order Issue', 'Product Query', 'Collaboration', 'Other']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^(?:\+?\d{1,4}[- \s]?)?(\d{7,15})$/;

function validateContactField(field: keyof FormData, value: string): string | undefined {
    const trimmed = value.trim();
    if (field === 'name') {
        if (trimmed.length < 2) return 'Name must be at least 2 characters';
        if (trimmed.length > 100) return 'Name is too long';
    } else if (field === 'email') {
        if (trimmed.length > 0 && !EMAIL_RE.test(trimmed)) return 'Invalid email address';
    } else if (field === 'phone') {
        if (!PHONE_RE.test(trimmed)) return 'Must be a valid phone number';
    } else if (field === 'subject') {
        if (!VALID_SUBJECTS.has(trimmed as ContactSubject)) return 'Please select a valid subject';
    } else if (field === 'message') {
        if (trimmed.length < 10) return 'Message must be at least 10 characters';
        if (trimmed.length > 2000) return 'Message is too long';
    }
    return undefined;
}

export default function ContactClient({ config }: { config: ContactConfig }) {
    const { t } = useI18n();
    const globalConfig = useConfig();
    const [formData, setFormData] = useState<FormData>({
        name: '',
        email: '',
        phone: '',
        subject: 'Product Query',
        message: ''
    });

    const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);

    const livePhone = globalConfig.contactPhone || config.contactPhone;
    const liveEmail = globalConfig.contactEmail || config.contactEmail;
    const liveAddress = globalConfig.contactAddress || config.contactAddress;
    const liveWhatsApp = globalConfig.whatsappNumber || config.whatsappNumber;

    const templates = resolveWhatsAppTemplates(globalConfig.whatsappTemplates);
    const contactGreeting = renderWhatsAppTemplate(templates.conciergeGreeting, {
        storeName: globalConfig.storeName || 'Luxe Moon Nepal',
        context: '',
    });
    const cleanWhatsAppUrl = buildWhatsAppUrl(
        liveWhatsApp || '+977 9800000000',
        contactGreeting
    );

    const validateField = (field: keyof FormData, value: string) => {
        const msg = validateContactField(field, value);
        setErrors(prev => ({ ...prev, [field]: msg }));
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
        if (errors[name as keyof FormData]) {
            validateField(name as keyof FormData, value);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;

        try {
            setIsSubmitting(true);
            setErrors({});
            const nextErrors: Partial<Record<keyof FormData, string>> = {};
            (Object.keys(formData) as Array<keyof FormData>).forEach((field) => {
                const msg = validateContactField(field, formData[field] || '');
                if (msg) nextErrors[field] = msg;
            });
            if (Object.keys(nextErrors).length > 0) {
                setErrors(nextErrors);
                toast.error(t('contact.toastFixErrors'));
                return;
            }

            const validatedData: FormData = {
                name: formData.name.trim(),
                email: formData.email.trim(),
                phone: formData.phone.trim(),
                subject: formData.subject,
                message: formData.message.trim(),
            };

            const res = await fetch('/api/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(validatedData)
            });

            const result = await res.json();

            if (!res.ok) {
                throw new Error(result.error || 'Failed to submit message');
            }

            setIsSuccess(true);
            toast.success(t('contact.toastSent'));

        } catch (error) {
            if (error instanceof Error) {
                toast.error(error.message);
            } else {
                toast.error(t('contact.toastSomethingWrong'));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#FAF8F5] pb-20">
            {/* Hero Header */}
            <section className="relative px-4 pt-12 pb-8 md:pt-14 md:pb-10 overflow-hidden flex flex-col items-center justify-center text-center">
                <div className="max-w-2xl mx-auto space-y-3">
                    <span className="text-[#A8611E] font-bold text-[11px] tracking-[0.25em] uppercase block">{t('contact.heroTag')}</span>
                    <h1 className="font-serif text-4xl md:text-5xl font-bold text-[#2E1F15] leading-tight">{t('contact.heroTitle')}</h1>
                    <p className="text-[#5C3A21]/80 text-sm sm:text-base md:text-lg max-w-xl mx-auto">
                        {t('contact.heroBody')}
                    </p>
                </div>
            </section>

            <div className="max-w-6xl mx-auto px-4 mt-2">
                <div className="flex flex-col lg:flex-row gap-8 xl:gap-12">

                    {/* Form Side */}
                    <div className="flex-1 lg:max-w-2xl order-2 lg:order-1">
                        <div className="bg-white rounded-[28px] shadow-[var(--lm-shadow-soft)] border border-stone-200/80 p-6 sm:p-8 md:p-10 overflow-hidden relative">

                            {/* Decorative top bar */}
                            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-200 via-[#C68A3C] to-amber-200" />

                            {isSuccess ? (
                                <div className="flex flex-col items-center justify-center text-center py-14 space-y-5">
                                    <div className="w-20 h-20 bg-amber-50 rounded-full flex items-center justify-center mb-2">
                                        <CheckCircle2 className="w-10 h-10 text-[#C68A3C]" />
                                    </div>
                                    <h3 className="font-serif text-3xl font-bold text-[#2E1F15]">{t('contact.messageReceived')}</h3>
                                    <p className="text-stone-600 text-base max-w-sm mx-auto">
                                        {t('contact.messageReceivedBody')}
                                    </p>
                                    <button
                                        onClick={() => {
                                            setIsSuccess(false);
                                            setFormData({ name: '', email: '', phone: '', subject: 'Product Query', message: '' });
                                        }}
                                        className="mt-4 px-8 py-3 bg-[#2E1F15] text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-[#4A3222] transition-colors"
                                    >
                                        {t('contact.sendAnother')}
                                    </button>
                                </div>
                            ) : (
                                <form onSubmit={handleSubmit} className="space-y-5">
                                    <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#2E1F15] mb-6">{t('contact.sendMessage')}</h2>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                        <div className="space-y-1.5">
                                            <label className="block text-[11px] font-bold text-[#5C3A21] uppercase tracking-widest">{t('contact.fullName')} *</label>
                                            <input
                                                name="name"
                                                value={formData.name}
                                                onChange={handleChange}
                                                onBlur={(e) => validateField('name', e.target.value)}
                                                className={`w-full bg-[#FAF8F5] border border-stone-200/90 rounded-xl px-4 py-3.5 text-sm text-[#2E1F15] focus:bg-white focus:outline-none focus:border-[#C68A3C] focus:ring-2 focus:ring-[#C68A3C]/20 transition-all ${errors.name ? 'ring-2 ring-red-400 bg-red-50' : ''}`}
                                                placeholder={t('contact.placeholderName')}
                                            />
                                            {errors.name && <span className="text-red-500 text-xs font-medium flex items-center gap-1 mt-1"><AlertCircle className="w-3 h-3" />{errors.name}</span>}
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="block text-[11px] font-bold text-[#5C3A21] uppercase tracking-widest">{t('contact.emailOptional')}</label>
                                            <input
                                                name="email"
                                                value={formData.email}
                                                onChange={handleChange}
                                                onBlur={(e) => validateField('email', e.target.value)}
                                                className={`w-full bg-[#FAF8F5] border border-stone-200/90 rounded-xl px-4 py-3.5 text-sm text-[#2E1F15] focus:bg-white focus:outline-none focus:border-[#C68A3C] focus:ring-2 focus:ring-[#C68A3C]/20 transition-all ${errors.email ? 'ring-2 ring-red-400 bg-red-50' : ''}`}
                                                placeholder="hello@example.com"
                                            />
                                            {errors.email && <span className="text-red-500 text-xs font-medium flex items-center gap-1 mt-1"><AlertCircle className="w-3 h-3" />{errors.email}</span>}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                        <div className="space-y-1.5">
                                            <label className="block text-[11px] font-bold text-[#5C3A21] uppercase tracking-widest">{t('contact.phoneNumber')} *</label>
                                            <input
                                                name="phone"
                                                value={formData.phone}
                                                onChange={handleChange}
                                                onBlur={(e) => validateField('phone', e.target.value)}
                                                className={`w-full bg-[#FAF8F5] border border-stone-200/90 rounded-xl px-4 py-3.5 text-sm text-[#2E1F15] focus:bg-white focus:outline-none focus:border-[#C68A3C] focus:ring-2 focus:ring-[#C68A3C]/20 transition-all ${errors.phone ? 'ring-2 ring-red-400 bg-red-50' : ''}`}
                                                placeholder="98XXXXXXXX"
                                            />
                                            {errors.phone && <span className="text-red-500 text-xs font-medium flex items-center gap-1 mt-1"><AlertCircle className="w-3 h-3" />{errors.phone}</span>}
                                        </div>

                                        <div className="space-y-1.5">
                                            <label className="block text-[11px] font-bold text-[#5C3A21] uppercase tracking-widest">{t('contact.subject')} *</label>
                                            <div className="relative">
                                                <select
                                                    name="subject"
                                                    value={formData.subject}
                                                    onChange={handleChange}
                                                    className="appearance-none w-full bg-[#FAF8F5] border border-stone-200/90 rounded-xl pl-4 pr-10 py-3.5 text-sm text-[#2E1F15] focus:bg-white focus:outline-none focus:border-[#C68A3C] focus:ring-2 focus:ring-[#C68A3C]/20 transition-all cursor-pointer"
                                                >
                                                    <option value="Product Query">{t('contact.subjectProductQuery')}</option>
                                                    <option value="Order Issue">{t('contact.subjectOrderIssue')}</option>
                                                    <option value="Collaboration">{t('contact.subjectCollaboration')}</option>
                                                    <option value="Other">{t('contact.subjectOther')}</option>
                                                </select>
                                                <ChevronDown className="w-4 h-4 text-[#5C3A21]/70 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5 pt-1">
                                        <label className="block text-[11px] font-bold text-[#5C3A21] uppercase tracking-widest">{t('contact.yourMessage')} *</label>
                                        <textarea
                                            name="message"
                                            value={formData.message}
                                            onChange={handleChange}
                                            onBlur={(e) => validateField('message', e.target.value)}
                                            rows={5}
                                            className={`w-full bg-[#FAF8F5] border border-stone-200/90 rounded-2xl px-4 py-3.5 text-sm text-[#2E1F15] focus:bg-white focus:outline-none focus:border-[#C68A3C] focus:ring-2 focus:ring-[#C68A3C]/20 transition-all resize-none ${errors.message ? 'ring-2 ring-red-400 bg-red-50' : ''}`}
                                            placeholder={t('contact.placeholderMessage')}
                                        />
                                        {errors.message && <span className="text-red-500 text-xs font-medium flex items-center gap-1 mt-1"><AlertCircle className="w-3 h-3" />{errors.message}</span>}
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={isSubmitting}
                                        className="w-full py-4 bg-[#2E1F15] text-white text-xs sm:text-sm font-bold tracking-wider rounded-xl hover:bg-[#4A3222] disabled:opacity-70 transition-all shadow-md active:scale-[0.99] flex items-center justify-center gap-2 mt-2"
                                    >
                                        {isSubmitting ? (
                                            <>
                                                <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                                                {t('contact.sending').toUpperCase()}
                                            </>
                                        ) : (
                                            <>
                                                <Send className="w-4 h-4" /> {t('contact.sendMessageBtn').toUpperCase()}
                                            </>
                                        )}
                                    </button>
                                    <p className="text-center text-[10px] text-stone-400 uppercase tracking-wider font-bold mt-3">Rate-limited &amp; spam-protected</p>
                                </form>
                            )}
                        </div>
                    </div>

                    {/* Action Cards Side */}
                    <div className="flex-1 lg:w-96 order-1 lg:order-2 space-y-4">
                        <h3 className="font-serif text-2xl font-bold text-[#2E1F15] mb-3">{t('contact.directContact')}</h3>

                        <a href={`tel:${livePhone.replace(/[\s-]/g, '')}`} className="group flex items-center gap-4 p-5 bg-white rounded-2xl border border-stone-200/80 shadow-[var(--lm-shadow-soft)] hover:border-[#C68A3C]/40 transition-all duration-300">
                            <div className="w-12 h-12 bg-[#FAF8F5] rounded-full flex items-center justify-center group-hover:bg-[#C68A3C] group-hover:text-white transition-colors shrink-0">
                                <Phone className="w-5 h-5 text-[#2E1F15] group-hover:text-white transition-colors" />
                            </div>
                            <div>
                                <h4 className="font-bold text-[#2E1F15] text-base">{t('contact.callUs')}</h4>
                                <p className="text-sm text-stone-500 font-medium">{livePhone}</p>
                            </div>
                        </a>

                        <a href={cleanWhatsAppUrl} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-4 p-5 bg-white rounded-2xl border border-stone-200/80 shadow-[var(--lm-shadow-soft)] hover:border-[#25D366]/40 transition-all duration-300">
                            <div className="w-12 h-12 bg-[#FAF8F5] rounded-full flex items-center justify-center group-hover:bg-[#25D366] group-hover:text-white transition-colors shrink-0">
                                <MessageCircle className="w-5 h-5 text-[#2E1F15] group-hover:text-white transition-colors" />
                            </div>
                            <div>
                                <h4 className="font-bold text-[#2E1F15] text-base">{t('contact.whatsapp')}</h4>
                                <p className="text-sm text-stone-500 font-medium">{liveWhatsApp || t('contact.messageDirectly')}</p>
                            </div>
                        </a>

                        <a href={`mailto:${liveEmail}`} className="group flex items-center gap-4 p-5 bg-white rounded-2xl border border-stone-200/80 shadow-[var(--lm-shadow-soft)] hover:border-[#C68A3C]/40 transition-all duration-300">
                            <div className="w-12 h-12 bg-[#FAF8F5] rounded-full flex items-center justify-center group-hover:bg-[#C68A3C] group-hover:text-white transition-colors shrink-0">
                                <Mail className="w-5 h-5 text-[#2E1F15] group-hover:text-white transition-colors" />
                            </div>
                            <div>
                                <h4 className="font-bold text-[#2E1F15] text-base">{t('contact.emailDirectly')}</h4>
                                <p className="text-sm text-stone-500 font-medium">{liveEmail}</p>
                            </div>
                        </a>

                        <div className="flex flex-col p-5 bg-white rounded-2xl border border-stone-200/80 shadow-[var(--lm-shadow-soft)] transition-all duration-300 group">
                            <a href={`https://maps.google.com/?q=${encodeURIComponent(liveAddress)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 mb-4 cursor-pointer">
                                <div className="w-12 h-12 bg-[#FAF8F5] rounded-full flex items-center justify-center group-hover:bg-[#C68A3C] group-hover:text-white transition-colors shrink-0">
                                    <MapPin className="w-5 h-5 text-[#2E1F15] group-hover:text-white transition-colors" />
                                </div>
                                <div>
                                    <h4 className="font-bold text-[#2E1F15] text-base hover:underline decoration-[#C68A3C]">{t('contact.visitOffice')}</h4>
                                    <p className="text-sm text-stone-500 font-medium">{liveAddress}</p>
                                </div>
                            </a>
                            {liveAddress && (
                                <a
                                    href={`https://maps.google.com/?q=${encodeURIComponent(liveAddress)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full py-2.5 px-4 rounded-xl bg-[#FAF8F5] border border-stone-200 text-xs font-bold text-[#2E1F15] hover:border-[#C68A3C] text-center transition"
                                >
                                    Open in Google Maps
                                </a>
                            )}
                        </div>

                    </div>
                </div>
            </div>
        </div>
    );
}
