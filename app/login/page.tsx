'use client';

import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, Mail } from 'lucide-react';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthBrandPanel } from '@/components/AuthBrandPanel';
import { emitSessionChanged, writeCachedSession } from '@/lib/session-client';

function LoginPageContent() {
  const searchParams = useSearchParams();
  const resetToken = useMemo(() => searchParams.get('reset') || '', [searchParams]);
  const redirectTarget = useMemo(() => {
    const raw = searchParams.get('redirect') || '';
    return raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/account';
  }, [searchParams]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const isResetMode = Boolean(resetToken);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    let redirecting = false;
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Unable to sign in');
        return;
      }

      const nextSession = {
        authenticated: true,
        user: {
          userId: data.user?.id,
          email: data.user?.email,
          name: data.user?.name,
        },
      };
      writeCachedSession(nextSession);
      emitSessionChanged(nextSession);
      redirecting = true;
      setSuccess('Login successful. Redirecting...');
      setTimeout(() => {
        window.location.href = redirectTarget;
      }, 700);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      if (!redirecting) setLoading(false);
    }
  };

  const handleReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    let redirecting = false;

    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, password: newPassword }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Unable to reset password');
        return;
      }
      redirecting = true;
      setSuccess('Password reset successful. Redirecting to login...');
      setTimeout(() => {
        window.location.href = '/login';
      }, 900);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      if (!redirecting) setLoading(false);
    }
  };

  return (
    <div className="bg-[#FAF8F5] overflow-x-hidden animate-in fade-in duration-300">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 sm:py-12 lg:py-16">
        <div className="grid gap-7 lg:grid-cols-[1.05fr_450px] items-stretch">
          <AuthBrandPanel
            headlineLine1="Your Haircare"
            headlineLine2="Ritual Awaits."
            description="Sign in to track your Luxe Moon Nepal orders, manage saved delivery addresses across all 77 districts, and reorder your Nano Botox routine in seconds."
            imageSrc="/products/combo.png"
            imageAlt="Luxe Moon Nano Botox 4-in-1 Shampoo, Mask, and Serum"
            imageCaption="Nano Botox 4-in-1 Complete 3-Step Combo"
            highlights={[
              'Live order tracking & WhatsApp delivery updates',
              'Saved Kathmandu Valley & 77-district checkout addresses',
            ]}
          />

          <section className="flex items-center justify-center">
            <div className="max-w-md w-full bg-white rounded-[28px] shadow-[var(--lm-shadow-soft)] p-7 sm:p-9 border border-stone-200/85">
              <div className="mb-7 text-center">
                <Link href="/" className="inline-flex flex-col items-center group">
                  <span className="font-serif text-2xl tracking-wide text-[#2E1F15] group-hover:text-[#A8611E] transition-colors">
                    LUXE MOON NEPAL
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#A8611E] mt-0.5">
                    Rooted in Korea
                  </span>
                </Link>
                <h2 className="mt-4 text-2xl font-serif font-medium text-[#2E1F15]">
                  {isResetMode ? 'Set New Password' : 'Welcome Back'}
                </h2>
                <p className="mt-1 text-sm text-[#5C3A21]/75">
                  {isResetMode
                    ? 'Create a secure password to continue.'
                    : 'Sign in to access your orders, wishlist, and saved addresses.'}
                </p>
              </div>

                {error && (
                  <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 animate-in fade-in duration-200">
                    {error}
                  </div>
                )}
                {success && (
                  <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 animate-in fade-in duration-200">
                    {success}
                  </div>
                )}

                {!isResetMode ? (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-[#2E1F15]">Email</span>
                      <div className="w-full px-4 py-3 rounded-xl border border-stone-200/90 bg-white focus-within:border-[#C68A3C] focus-within:ring-2 focus-within:ring-[#C68A3C]/25 flex items-center gap-3">
                        <Mail className="h-4 w-4 text-stone-400" />
                        <input
                          className="w-full bg-transparent text-sm outline-none"
                          type="email"
                          autoComplete="email"
                          placeholder="you@example.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-[#2E1F15]">Password</span>
                      <div className="w-full px-4 py-3 rounded-xl border border-stone-200/90 bg-white focus-within:border-[#C68A3C] focus-within:ring-2 focus-within:ring-[#C68A3C]/25 flex items-center gap-3">
                        <LockKeyhole className="h-4 w-4 text-stone-400" />
                        <input
                          className="w-full bg-transparent text-sm outline-none"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="text-stone-400 hover:text-stone-700"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>

                    <div className="flex items-center justify-between text-sm">
                      <Link href="/forgot-password" className="text-stone-500 hover:text-stone-800">
                        Forgot Password?
                      </Link>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-full bg-[#2E1F15] px-4 py-3.5 text-sm font-semibold text-[#FDFCFB] transition hover:bg-[#4A3222] disabled:opacity-60 flex items-center justify-center gap-2 shadow-sm active:scale-[0.98]"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Login <ArrowRight className="h-4 w-4" />
                    </button>

                    <p className="pt-1 text-center text-sm text-[#5C3A21]/80">
                      Don&apos;t have an account?{' '}
                      <Link href="/signup" className="font-semibold text-[#2E1F15] hover:text-[#A8611E]">
                        Sign up
                      </Link>
                    </p>
                  </form>
                ) : (
                  <form onSubmit={handleReset} className="space-y-4">
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-[#2E1F15]">New Password</span>
                      <div className="w-full px-4 py-3 rounded-xl border border-stone-200/90 bg-white focus-within:border-[#C68A3C] focus-within:ring-2 focus-within:ring-[#C68A3C]/25 flex items-center gap-3">
                        <LockKeyhole className="h-4 w-4 text-stone-400" />
                        <input
                          className="w-full bg-transparent text-sm outline-none"
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="At least 8 characters"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          required
                          minLength={8}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          className="text-stone-400 hover:text-stone-700"
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        >
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-[#2E1F15]">Confirm Password</span>
                      <div className="w-full px-4 py-3 rounded-xl border border-stone-200/90 bg-white focus-within:border-[#C68A3C] focus-within:ring-2 focus-within:ring-[#C68A3C]/25 flex items-center gap-3">
                        <LockKeyhole className="h-4 w-4 text-stone-400" />
                        <input
                          className="w-full bg-transparent text-sm outline-none"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Re-enter password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          required
                          minLength={8}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          className="text-stone-400 hover:text-stone-700"
                          aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                        >
                          {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-full bg-[#2E1F15] px-4 py-3.5 text-sm font-semibold text-[#FDFCFB] transition hover:bg-[#4A3222] disabled:opacity-60 flex items-center justify-center gap-2 shadow-sm active:scale-[0.98]"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Reset Password <ArrowRight className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </div>
            </section>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="bg-[#FAF8F5] min-h-[70vh] flex items-center justify-center px-4 py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[#C68A3C]" />
        </div>
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}


