'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, Loader2, LockKeyhole, Mail, ShieldCheck, ArrowLeft } from 'lucide-react';

type LoginFeedback = {
  tone: 'error' | 'warning' | 'success';
  message: string;
};

function getLoginFeedback(status: number, error?: string): LoginFeedback {
  if (status === 401) {
    return {
      tone: 'error',
      message: 'Incorrect admin email or password. Check your credentials and try again.',
    };
  }

  if (status === 429) {
    return {
      tone: 'warning',
      message: error || 'Too many failed attempts. Wait a minute before trying again.',
    };
  }

  if (status >= 500) {
    return {
      tone: 'error',
      message: 'Admin login is temporarily unavailable. Please try again shortly.',
    };
  }

  return {
    tone: 'error',
    message: error || 'Login failed. Please try again.',
  };
}

export default function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [feedback, setFeedback] = useState<LoginFeedback | null>(null);
  const [loading, setLoading] = useState(false);

  const feedbackClasses = useMemo(() => {
    if (!feedback) {
      return '';
    }

    if (feedback.tone === 'warning') {
      return 'border-amber-200 bg-amber-50 text-amber-900';
    }

    if (feedback.tone === 'success') {
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    }

    return 'border-rose-200 bg-rose-50 text-rose-900';
  }, [feedback]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setLoading(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
        headers: { 'Content-Type': 'application/json' },
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        setFeedback({
          tone: 'success',
          message: 'Login successful. Redirecting to the admin dashboard...',
        });
        window.location.href = '/admin';
        return;
      }

      setFeedback(getLoginFeedback(res.status, data.error));
    } catch {
      setFeedback({
        tone: 'error',
        message: 'Network error while contacting the login service. Please try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_right,_rgba(198,138,60,0.16),_transparent_36%),linear-gradient(160deg,#1B120C_0%,#2E1F15_52%,#140D09_100%)] px-3 py-6 text-stone-100 sm:px-6 sm:py-10">
      <div className="relative mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-5xl items-center justify-center sm:min-h-[calc(100vh-5rem)]">
        <div className="grid w-full overflow-hidden rounded-[26px] border border-[#C68A3C]/20 bg-[#241810]/70 shadow-[0_32px_90px_rgba(0,0,0,0.45)] lg:grid-cols-[1.02fr_0.98fr] sm:rounded-[30px]">
          <section className="hidden flex-col justify-between bg-[linear-gradient(180deg,rgba(198,138,60,0.08),rgba(0,0,0,0.18))] p-10 lg:flex border-r border-white/10">
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#C68A3C]/35 bg-[#C68A3C]/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.26em] text-[#E6AD6E]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Luxe Moon Nepal • Admin Portal
              </div>
              <div className="space-y-3.5">
                <p className="font-serif text-4xl xl:text-[42px] leading-[1.14] text-[#FDFCFB]">
                  Store Operations &amp; Catalog Management.
                </p>
                <p className="max-w-md text-sm leading-7 text-stone-300/90">
                  Authorized workspace for managing orders, inventory, pricing, promotions, and storefront content across Nepal.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-white/10 bg-black/25 p-5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#E6AD6E]">
                  Command Center
                </p>
                <p className="text-sm leading-relaxed text-stone-200/90">
                  Process COD &amp; QR orders, adjust stock levels, curate homepage banners and community reels, and keep customer records organized.
                </p>
              </div>
              <Link
                href="/"
                className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-stone-300 hover:text-[#E6AD6E] transition-colors pt-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Storefront
              </Link>
            </div>
          </section>

          <section className="bg-[#FAF8F5] p-6 sm:p-10">
            <div className="mx-auto flex h-full w-full max-w-md flex-col justify-center">
              <div className="mb-7">
                <div className="mb-5 flex items-center justify-between lg:hidden">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#C68A3C]/30 bg-[#FBF7F1] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-[#8A4D16]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#C68A3C]" />
                    Luxe Moon Admin
                  </span>
                  <Link href="/" className="text-xs font-semibold text-[#5C3A21] hover:text-[#A8611E]">
                    Storefront
                  </Link>
                </div>
                <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#A8611E]">
                  Authorized Access
                </p>
                <h1 className="mt-2 font-serif text-3xl text-[#2E1F15] sm:text-[34px]">
                  Admin Sign In
                </h1>
                <p className="mt-2 text-sm leading-6 text-[#5C3A21]/80">
                  Sign in with your administrator credentials to open the Luxe Moon Nepal dashboard.
                </p>
              </div>

              {feedback && (
                <div className={`mb-5 rounded-2xl border px-4 py-3 text-sm leading-6 ${feedbackClasses}`}>
                  {feedback.message}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-[#2E1F15]">Admin email</span>
                  <div className="flex items-center gap-3 rounded-xl border border-stone-200/90 bg-white px-4 py-3 shadow-xs transition focus-within:border-[#C68A3C] focus-within:ring-2 focus-within:ring-[#C68A3C]/30">
                    <Mail className="h-4 w-4 text-stone-400" />
                    <input
                      className="w-full bg-transparent text-sm text-[#2E1F15] outline-none placeholder:text-stone-400"
                      placeholder="admin@example.com"
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-[#2E1F15]">Password</span>
                  <div className="flex items-center gap-3 rounded-xl border border-stone-200/90 bg-white px-4 py-3 shadow-xs transition focus-within:border-[#C68A3C] focus-within:ring-2 focus-within:ring-[#C68A3C]/30">
                    <LockKeyhole className="h-4 w-4 text-stone-400" />
                    <input
                      className="w-full bg-transparent text-sm text-[#2E1F15] outline-none placeholder:text-stone-400"
                      placeholder="Enter your password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="text-stone-400 hover:text-[#2E1F15] transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#2E1F15] px-4 py-3.5 text-sm font-semibold uppercase tracking-[0.18em] text-[#FDFCFB] transition hover:bg-[#4A3222] disabled:cursor-not-allowed disabled:opacity-60 shadow-sm active:scale-[0.98]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Signing in
                    </>
                  ) : (
                    'Enter Admin'
                  )}
                </button>
              </form>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
