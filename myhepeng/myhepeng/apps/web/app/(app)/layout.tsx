'use client';
import type { ReactNode } from 'react';
import { Sidebar } from '@/components/Sidebar';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';

export default function AppLayout({ children }: { children: ReactNode }) {
  useRealtimeSync();
  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="mx-auto max-w-6xl space-y-6 p-4 pb-24 md:ml-60 md:p-8 md:pb-8">{children}</main>
    </div>
  );
}
