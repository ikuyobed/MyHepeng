import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';

/** Perubahan dari web/perangkat lain -> invalidasi cache. Cadangan: segarkan saat aplikasi kembali aktif. */
export function useRealtimeSync() {
  const qc = useQueryClient();
  useEffect(() => {
    const refresh = () => { for (const k of ['transactions', 'wallets', 'dashboard', 'statistics', 'budgets']) qc.invalidateQueries({ queryKey: [k] }); };
    const channel = supabase.channel('myhepeng-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, refresh)
      .subscribe();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => { sub.remove(); supabase.removeChannel(channel); };
  }, [qc]);
}
