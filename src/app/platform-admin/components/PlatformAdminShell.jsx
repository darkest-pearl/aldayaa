'use client';
import {Copy} from '../../../components/Language';

import Link from 'next/link';
import { logout } from '../../../components/logout';
import { can } from '../../../lib/permissions';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import ConfirmDialog from '../../admin/components/ConfirmDialog.jsx';

const platformNavLinks = [
  { href: '/platform-admin/billing', label: 'Sandbox Billing', permission:'billing' },
  { href: '/platform-admin', label: 'Platform Dashboard' },
  { href: '/platform-admin/leads', permission:'sales', label: 'Gateway Leads' },
  { href: '/platform-admin/customers', label: 'Customers', permission:'customers' },
  { href: '/platform-admin/agents', label: 'Agent operations', permission:'control' },
  { href: '/platform-admin/assistant', label: 'AI operations', permission:'control' },
  { href: '/platform-admin/operations', label: 'Administration', permission:'policy' },
  { href: '/platform-admin/demo-restaurant', label: 'Demo Restaurant', permission:'demo' },
  { href: '/platform-admin/gateway-website', label: 'Gateway Website' },
  { href: '/platform-admin/quotations', permission:'quotes', label: 'Quotations' },
  { href: '/platform-admin/packages', permission:'catalog', label: 'Packages' },
  { href: '/platform-admin/client-restaurants', label: 'Client Restaurants' },
  { href: '/platform-admin/settings', label: 'Platform Settings' },
];

export default function PlatformAdminShell({ admin, children }) {
  const links = platformNavLinks.filter(link => can(admin.groups,link.permission || 'control'));
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => logout('/api/admin/logout', '/admin/login');

  const isActive = (href) => {
    if (href === '/platform-admin') return pathname === href;
    return pathname.startsWith(href);
  };

  return (
    <div className="min-h-screen bg-[#eef2f0] text-neutral-950">
      <header className="sticky top-0 z-30 border-b border-emerald-950/10 bg-[#10241f]/95 text-white backdrop-blur">
        <div className="mx-auto flex flex-wrap max-w-[1600px] items-center justify-between px-4 py-3">
          <div className="flex shrink-0 items-center gap-3">
            <button
              className="rounded-md border border-white/20 p-2 xl:hidden"
              onClick={() => setMobileOpen((value) => !value)}
              aria-expanded={mobileOpen} aria-label="Toggle platform navigation"
              type="button"
            >
              <span className="block h-0.5 w-5 bg-white" />
              <span className="mt-1 block h-0.5 w-5 bg-white" />
              <span className="mt-1 block h-0.5 w-4 bg-white" />
            </button>
            <Link href="/platform-admin" className="leading-tight">
              <span className="block text-lg font-semibold">Platform Admin</span>
              <span className="block text-xs text-white/60">RestaurantOps Gateway</span>
            </Link>
          </div>

          <nav className="order-last mt-2 hidden w-full flex-wrap items-center gap-1 border-t border-white/15 pt-2 text-sm font-medium xl:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href} aria-current={isActive(link.href)?'page':undefined}
                className={`rounded-md px-2.5 py-1.5 transition ${
                  isActive(link.href) ? 'bg-white text-[#10241f]' : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Copy>{link.label}</Copy>
              </Link>
            ))}
          </nav>

          <div className="hidden max-w-xl flex-wrap items-center justify-end gap-2 [overflow-wrap:anywhere] xl:flex">
            <div className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs">
              <span className="font-semibold uppercase">{admin.groups.join(' + ')}</span>
              <span className="ml-2 text-white/70">{admin?.email}</span>
            </div>
            <ConfirmDialog
              confirmLabel="Logout on all devices"
              title="Sign out of this admin account on all devices?"
              onConfirm={handleLogout}
              trigger={<button className="text-sm font-semibold text-red-200 hover:text-red-100">Logout</button>}
            />
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-white/10 bg-[#10241f] px-4 py-3 xl:hidden">
            <div className="flex [overflow-wrap:anywhere] max-h-[70vh] flex-col gap-2 overflow-y-auto text-sm">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href} aria-current={isActive(link.href)?'page':undefined}
                  className={`rounded-md px-3 py-2 font-medium ${
                    isActive(link.href) ? 'bg-white text-[#10241f]' : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                  onClick={() => setMobileOpen(false)}
                >
                  <Copy>{link.label}</Copy>
                </Link>
              ))}
              <div className="mt-2 rounded-md bg-white/10 px-3 py-2 text-xs text-white/75">
                <div>{admin?.email}</div>
                <div className="mt-1 font-semibold uppercase text-white">{admin.groups.join(' + ')}</div>
              </div>
              <ConfirmDialog
                confirmLabel="Logout on all devices"
                title="Sign out of this admin account on all devices?"
                onConfirm={handleLogout}
                trigger={<button className="text-left text-sm font-semibold text-red-200">Logout</button>}
              />
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:py-10">{children}</main>
    </div>
  );
}
