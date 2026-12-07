'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

/** Perubahan dari platform lain (mis. Android) -> invalidasi cache agar tampilan segar. RLS berlaku pada Realtime. */
export function useRealtimeSync() {
  const qc = useQueryClient();
  useEffect(() => {
    const supabase = supabaseBrowser();
    const refresh = () => {
      for (const key of ['transactions', 'wallets', 'dashboard', 'statistics', 'budgets']) qc.invalidateQueries({ queryKey: [key] });
    };
    const channel = supabase.channel('myhepeng-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'budgets' }, refresh)
      .subscribe();
    const onVisible = () => document.visibilityState === 'visible' && refresh(); // cadangan bila koneksi realtime terputus
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [qc]);
}
