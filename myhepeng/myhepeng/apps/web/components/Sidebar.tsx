'use client';
import { ArrowLeftRight, BarChart3, Coins, LayoutDashboard, PiggyBank, RefreshCw, Settings, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from './ui';

export const NAV = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { href: '/wallets', label: 'Wallets', icon: Wallet },
  { href: '/currency', label: 'Currency Exchange', icon: Coins },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/budgets', label: 'Budgets', icon: PiggyBank },
  { href: '/sync', label: 'Synchronization', icon: RefreshCw },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

const active = (path: string, href: string) => (href === '/' ? path === '/' : path.startsWith(href));

export function Sidebar() {
  const path = usePathname();
  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface p-4 md:flex">
        <div className="mb-1 px-2 text-lg"><Logo /></div>
        <p className="mb-6 px-2 text-xs text-muted">Your Money, Your Control.</p>
        <nav className="space-y-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${active(path, href) ? 'bg-accent/15 font-semibold text-accent' : 'text-muted hover:bg-bg hover:text-fg'}`}>
              <Icon size={18} />{label}
            </Link>
          ))}
        </nav>
      </aside>
      {/* ponsel: navigasi bawah */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-line bg-surface md:hidden">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={`flex min-w-[72px] flex-1 flex-col items-center gap-1 py-2 text-[10px] ${active(path, href) ? 'text-accent' : 'text-muted'}`}>
            <Icon size={20} /><span className="max-w-[64px] truncate">{label.split(' ')[0]}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
