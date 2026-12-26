'use client';

import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, Mail, Phone, User } from 'lucide-react';
import { useState } from 'react';
import { AuthBrandPanel } from '@/components/AuthBrandPanel';
import { emitSessionChanged, writeCachedSession } from '@/lib/session-client';

export default function SignupPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    let redirecting = false;

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, password }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Unable to create account');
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
      setSuccess('Account created. Redirecting...');
      setTimeout(() => {
        window.location.href = '/account';
      }, 700);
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
            headlineLine1="Join Luxe Moon"
            headlineLine2="Haircare Nepal."
            description="Create your Luxe Moon account for effortless reorders, saved Nepal delivery addresses, and direct Cash on Delivery or QR checkout."
            imageSrc="/products/serum.jpg"
            imageAlt="Luxe Moon Nano Botox Soft and Silky Hair Serum"
            imageCaption="3-Step Biotin + Keratin Care System"
            highlights={[
              'Faster checkout with saved Valley & outside-Valley addresses',
              'Real-time order tracking & saved routine wishlist',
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
                <h2 className="mt-4 text-2xl font-serif font-medium text-[#2E1F15]">Create Account</h2>
                <p className="mt-1 text-sm text-[#5C3A21]/75">
                  Save your delivery profile, wishlist, and order history.
                </p>
              </div>

                {error && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
                {success && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div>}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <Field icon={<User className="h-4 w-4 text-stone-400" />} label="Name">
                    <input className="w-full bg-transparent text-sm outline-none" value={name} onChange={(e) => setName(e.target.value)} required />
                  </Field>

                  <Field icon={<Mail className="h-4 w-4 text-stone-400" />} label="Email">
                    <input className="w-full bg-transparent text-sm outline-none" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </Field>

                  <Field icon={<Phone className="h-4 w-4 text-stone-400" />} label="Phone">
                    <input className="w-full bg-transparent text-sm outline-none" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98XXXXXXXX" />
                  </Field>

                  <Field icon={<LockKeyhole className="h-4 w-4 text-stone-400" />} label="Password" right={
                    <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="text-stone-400 hover:text-stone-700">
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }>
                    <input className="w-full bg-transparent text-sm outline-none" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
                  </Field>

                  <Field icon={<LockKeyhole className="h-4 w-4 text-stone-400" />} label="Confirm Password" right={
                    <button type="button" onClick={() => setShowConfirmPassword((v) => !v)} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} className="text-stone-400 hover:text-stone-700">
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }>
                    <input className="w-full bg-transparent text-sm outline-none" type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} required />
                  </Field>

                  <button type="submit" disabled={loading} className="w-full rounded-full bg-[#2E1F15] px-4 py-3.5 text-sm font-semibold text-[#FDFCFB] transition hover:bg-[#4A3222] disabled:opacity-60 flex items-center justify-center gap-2 shadow-sm active:scale-[0.98]">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Sign up <ArrowRight className="h-4 w-4" />
                  </button>

                  <p className="text-center text-sm text-[#5C3A21]/80">
                    Already have an account?{' '}
                    <Link href="/login" className="font-semibold text-[#2E1F15] hover:text-[#A8611E]">Login</Link>
                  </p>
                </form>
              </div>
            </section>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  icon,
  right,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-[#2E1F15]">{label}</span>
      <div className="w-full px-4 py-3 rounded-xl border border-stone-200/90 bg-white focus-within:border-[#C68A3C] focus-within:ring-2 focus-within:ring-[#C68A3C]/25 flex items-center gap-3">
        {icon}
        {children}
        {right}
      </div>
    </label>
  );
}


