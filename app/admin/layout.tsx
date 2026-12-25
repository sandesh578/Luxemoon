'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LogOut,
  LayoutDashboard,
  ShoppingBag,
  Settings,
  UserX,
  Users,
  MessageSquare,
  Grid,
  Home,
  Menu,
  X,
  Shield,
  ShoppingCart,
  Mail,
  ClipboardList,
  ExternalLink,
  Boxes,
  Video,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {
      // Redirect anyway
    }
    toast.success('Signed out of Admin Console');
    router.push('/admin/login');
    router.refresh();
  };

  const NavLinks = () => (
    <>
      <NavItem href="/admin" icon={<LayoutDashboard />} label="Orders" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/products" icon={<ShoppingBag />} label="Products" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/inventory" icon={<Boxes />} label="Inventory" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/categories" icon={<Grid />} label="Categories" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/coupons" icon={<ShoppingCart />} label="Promo Codes" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/reviews" icon={<MessageSquare />} label="Reviews" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/messages" icon={<Mail />} label="Messages" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/transformations" icon={<Shield />} label="Results" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/customers" icon={<UserX />} label="Blacklist" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/users" icon={<Users />} label="Users" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/videos" icon={<Video />} label="Video Showcase" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/homepage" icon={<Home />} label="Homepage" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/audit" icon={<ClipboardList />} label="Audit Log" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
      <NavItem href="/admin/settings" icon={<Settings />} label="Settings" onClick={() => setMobileMenuOpen(false)} pathname={pathname} />
    </>
  );

  return (
    <div className="min-h-screen bg-[#F8F5F0] flex flex-col md:flex-row w-full">
      {/* Mobile Top Bar */}
      <div className="md:hidden bg-[#1C1917] text-white p-4 flex items-center justify-between sticky top-0 z-[60] w-full border-b border-stone-800">
        <div className="font-serif text-lg font-bold tracking-widest text-[#F6EFE7]">LUXE MOON NEPAL</div>
        <button
          type="button"
          aria-label={mobileMenuOpen ? 'Close admin menu' : 'Open admin menu'}
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 -mr-2 text-stone-400 hover:text-white"
        >
          {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="absolute top-0 left-0 bottom-0 w-[280px] bg-[#1C1917] text-stone-400 p-6 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-8 pb-4 border-b border-stone-800">
              <div>
                <div className="font-serif text-white text-xl font-bold tracking-widest">LUXE MOON</div>
                <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400">Nepal Console</div>
              </div>
              <button
                type="button"
                aria-label="Close navigation drawer"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 -mr-2 text-stone-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="space-y-1.5 flex-1 pr-2 overflow-y-auto no-scrollbar">
              <NavLinks />
            </nav>
            <div className="mt-4 border-t border-stone-800 pt-4 space-y-1">
              <Link
                href="/"
                target="_blank"
                className="flex items-center gap-3 text-stone-400 hover:text-amber-300 transition-colors p-3 rounded-xl hover:bg-white/5"
              >
                <ExternalLink className="w-4 h-4" />
                <span className="font-semibold text-sm">View Live Store</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 text-stone-400 hover:text-rose-300 transition-colors p-3 rounded-xl hover:bg-white/5 text-left"
              >
                <LogOut className="w-4 h-4" />
                <span className="font-bold text-sm">Sign Out Admin</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="w-64 bg-[#1C1917] text-stone-400 p-5 hidden md:flex flex-col flex-shrink-0 h-screen sticky top-0 overflow-y-auto border-r border-stone-800">
        <div className="mb-8 px-2">
          <div className="font-serif text-white text-xl font-bold tracking-widest">LUXE MOON</div>
          <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400 mt-0.5">Nepal Console</div>
        </div>
        <nav className="space-y-1 flex-1">
          <NavLinks />
        </nav>
        <div className="mt-4 pt-4 border-t border-stone-800 space-y-1">
          <Link
            href="/"
            target="_blank"
            className="flex items-center gap-3 text-stone-400 hover:text-amber-300 transition-colors px-3 py-2.5 rounded-xl hover:bg-white/5 text-sm font-medium"
          >
            <ExternalLink className="w-4 h-4" />
            <span>View Live Store</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 text-stone-400 hover:text-rose-300 transition-colors px-3 py-2.5 rounded-xl hover:bg-white/5 text-sm font-medium text-left"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out Admin</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-8 overflow-y-auto min-w-0 min-h-screen">
        <div className="max-w-7xl mx-auto">{children}</div>
        <Toaster position="bottom-right" richColors />
      </main>
    </div>
  );
}

function NavItem({
  href,
  icon,
  label,
  onClick,
  pathname,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  pathname: string;
}) {
  const isActive = pathname === href || (pathname.startsWith(href) && href !== '/admin');

  return (
    <Link
      href={href}
      onClick={onClick}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all font-bold text-sm ${
        isActive ? 'bg-[#F6EFE7]/10 text-[#F6EFE7]' : 'hover:bg-white/5 hover:text-white'
      }`}
    >
      {React.isValidElement(icon)
        ? React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: 'w-4 h-4' })
        : icon}
      <span>{label}</span>
    </Link>
  );
}
