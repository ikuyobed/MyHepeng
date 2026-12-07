'use client';
import { X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const inputCls =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/60';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface p-4 shadow-sm ${className}`}>{children}</div>;
}

export function Button({ variant = 'primary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const styles = {
    primary: 'bg-accent text-accent-fg hover:opacity-90',
    ghost: 'border border-line text-fg hover:bg-bg',
    danger: 'bg-danger text-white hover:opacity-90',
  }[variant];
  return <button {...p} className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition disabled:opacity-50 ${styles} ${className}`} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const Spinner = () => <div className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-accent" role="status" aria-label="Memuat" />;
export const Loading = () => <div className="flex justify-center py-10"><Spinner /></div>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-8 text-center text-sm text-muted">{children}</p>;
export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{(error as Error).message ?? 'Terjadi kesalahan'}</p>;
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Tutup" className="rounded p-1 text-muted hover:bg-bg"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const STATUS: Record<string, { label: string; cls: string }> = {
  LIVE: { label: 'LIVE', cls: 'bg-accent/15 text-accent' },
  STALE: { label: 'STALE', cls: 'bg-warn/20 text-warn' },
  connected: { label: 'Connected', cls: 'bg-accent/15 text-accent' },
  syncing: { label: 'Syncing', cls: 'bg-accent/15 text-accent' },
  pending_authorization: { label: 'Pending Authorization', cls: 'bg-warn/20 text-warn' },
  sync_failed: { label: 'Sync Failed', cls: 'bg-danger/15 text-danger' },
  disconnected: { label: 'Disconnected', cls: 'bg-line text-muted' },
  manual_only: { label: 'Manual Only', cls: 'bg-line text-muted' },
  not_supported: { label: 'Not Supported', cls: 'bg-line text-muted' },
};
export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, cls: 'bg-line text-muted' };
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>;
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" fill="rgb(var(--accent))" />
        <path d="M8 22V10l8 8 8-8v12" stroke="rgb(var(--accent-fg))" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      MyHepeng
    </span>
  );
}
