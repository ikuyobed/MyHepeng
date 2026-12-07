import type { SupabaseClient } from '@supabase/supabase-js';
import type { Transaction } from '../../_shared/shared/index.ts';
import { check } from './http.ts';
import { escapeLike } from './util.ts';

export interface TxQuery {
  wallet_id?: string; category_id?: string; type?: string; from?: string; to?: string;
  q?: string; limit: number; offset: number;
}

export async function listTransactions(db: SupabaseClient, q: TxQuery): Promise<{ rows: Transaction[]; total: number }> {
  let query = db.from('transactions').select('*', { count: 'exact' });
  // wallet_id sudah divalidasi uuid oleh Zod sehingga aman diinterpolasi
  if (q.wallet_id) query = query.or(`source_wallet_id.eq.${q.wallet_id},destination_wallet_id.eq.${q.wallet_id}`);
  if (q.category_id) query = query.eq('category_id', q.category_id);
  if (q.type) query = query.eq('transaction_type', q.type);
  if (q.from) query = query.gte('transaction_date', q.from);
  if (q.to) query = query.lt('transaction_date', q.to);
  if (q.q) query = query.ilike('description', `%${escapeLike(q.q)}%`);
  const res = await query
    .order('transaction_date', { ascending: false })
    .order('id', { ascending: false })
    .range(q.offset, q.offset + q.limit - 1);
  check(res.error);
  return { rows: (res.data ?? []) as Transaction[], total: res.count ?? 0 };
}
