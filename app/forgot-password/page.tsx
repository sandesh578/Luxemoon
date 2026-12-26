'use client';

import Link from 'next/link';
import { ArrowRight, Loader2, Mail, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Unable to send reset link');
        return;
      }
      setSuccess('If this email exists, a reset link has been sent.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[#FAF8F5] flex items-center justify-center px-4 py-12 sm:py-16 animate-in fade-in duration-300">
      <div className="max-w-md w-full">
        <div className="bg-white rounded-[28px] shadow-[var(--lm-shadow-soft)] p-7 sm:p-10 border border-stone-200/85 relative overflow-hidden">
          <div className="relative z-10">
            <div className="mb-8 text-center">
              <Link href="/" className="inline-flex flex-col items-center mb-6 group">
                <span className="font-serif text-2xl tracking-wide text-[#2E1F15] group-hover:text-[#A8611E] transition-colors">
                  LUXE MOON NEPAL
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#A8611E] mt-0.5">
                  Rooted in Korea
                </span>
              </Link>
              <h2 className="text-2xl font-serif font-medium text-[#2E1F15]">Account Recovery</h2>
              <p className="mt-2 text-sm text-[#5C3A21]/80 leading-relaxed">
                Enter your registered email and we&apos;ll send a link to reset your password.
              </p>
            </div>

            {error && (
              <div className="mb-6 rounded-2xl border border-rose-100 bg-rose-50/50 px-5 py-4 text-xs font-bold text-rose-600 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
                <div className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                {error}
              </div>
            )}
            
            {success && (
              <div className="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50/50 px-5 py-4 text-xs font-bold text-emerald-700 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {success}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#2E1F15] uppercase tracking-[0.14em] ml-0.5">Email Address</label>
                <div className="w-full px-4 py-3.5 rounded-xl border border-stone-200/90 bg-[#FBF7F1]/40 focus-within:ring-2 focus-within:ring-[#C68A3C]/25 focus-within:bg-white focus-within:border-[#C68A3C] transition-all flex items-center gap-3 group">
                  <Mail className="h-4 w-4 text-stone-400 group-focus-within:text-[#A8611E] transition-colors" />
                  <input
                    className="w-full bg-transparent text-sm font-medium outline-none text-[#2E1F15] placeholder:text-stone-400"
                    type="email"
                    autoComplete="email"
                    placeholder="e.g. your@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-full bg-[#2E1F15] px-6 py-3.5 text-sm font-semibold text-[#FDFCFB] transition-all hover:bg-[#4A3222] shadow-sm active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-3"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {loading ? 'Sending Link...' : 'Send Reset Link'}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>

              <div className="pt-2 text-center">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 text-xs font-bold text-[#5C3A21]/75 hover:text-[#2E1F15] transition-colors"
                >
                  <ArrowRight className="h-3 w-3 rotate-180" />
                  Back to Login
                </Link>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

