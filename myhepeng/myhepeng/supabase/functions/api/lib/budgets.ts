import type { SupabaseClient } from '@supabase/supabase-js';
import {
  budgetStatus, currentPeriod, localDateString, localDateToUtc, newlyCrossedLevels, type BudgetLevel,
} from '../../_shared/domain/index.ts';
import type { Budget, BudgetUsage } from '../../_shared/shared/index.ts';
import { fetchAllRows, safeNumber } from './util.ts';

interface ExpenseRow { base_amount_minor: number; category_id: string | null }

async function spentInWindow(db: SupabaseClient, budget: Budget, from: Date, to: Date): Promise<bigint> {
  const rows = await fetchAllRows<ExpenseRow>((a, b) => {
    let q = db.from('transactions').select('base_amount_minor, category_id')
      .eq('transaction_type', 'expense').gte('transaction_date', from.toISOString()).lt('transaction_date', to.toISOString());
    if (budget.category_id) q = q.eq('category_id', budget.category_id);
    return q.order('transaction_date').order('id').range(a, b);
  });
  return rows.reduce((s, r) => s + BigInt(r.base_amount_minor), 0n);
}

export async function computeUsage(db: SupabaseClient, budget: Budget, timeZone: string, now = new Date()): Promise<BudgetUsage> {
  const today = localDateString(now, timeZone);
  const period = currentPeriod(budget.period_type, budget.start_date, today, budget.end_date);
  if (!period) {
    return { ...budget, period_start: null, period_end_exclusive: null, spent_minor: 0, remaining_minor: budget.amount_minor, percent: 0, level: 'inactive' };
  }
  const spent = await spentInWindow(db, budget, localDateToUtc(period.start, timeZone), localDateToUtc(period.endExclusive, timeZone));
  const status = budgetStatus(spent, BigInt(budget.amount_minor));
  return {
    ...budget,
    period_start: period.start,
    period_end_exclusive: period.endExclusive,
    spent_minor: safeNumber(spent),
    remaining_minor: safeNumber(status.remainingMinor),
    percent: status.percent,
    level: status.level,
  };
}

const NOTIFY: Partial<Record<BudgetLevel, { type: string; label: string }>> = {
  warn50: { type: 'budget_50', label: 'mencapai 50%' },
  warn80: { type: 'budget_80', label: 'mencapai 80%' },
  reached100: { type: 'budget_100', label: 'tercapai 100%' },
  exceeded: { type: 'budget_exceeded', label: 'terlampaui' },
};

/**
 * Setelah pengeluaran baru dicatat: bandingkan pemakaian sebelum/sesudah dan buat notifikasi ambang yang BARU terlewati.
 * Best-effort: kegagalan tidak boleh menggagalkan pencatatan transaksi. Penulisan notifikasi memakai service role.
 */
export async function notifyBudgetThresholds(
  db: SupabaseClient,
  admin: SupabaseClient,
  userId: string,
  tx: { category_id: string | null; base_amount_minor: number; transaction_date: string },
  timeZone: string,
  now = new Date(),
): Promise<void> {
  try {
    const { data } = await db.from('budgets').select('*').eq('is_archived', false);
    for (const b of (data ?? []) as Budget[]) {
      if (b.category_id && b.category_id !== tx.category_id) continue;
      const usage = await computeUsage(db, b, timeZone, now);
      if (!usage.period_start || !usage.period_end_exclusive) continue;
      const t = Date.parse(tx.transaction_date);
      if (t < localDateToUtc(usage.period_start, timeZone).getTime() || t >= localDateToUtc(usage.period_end_exclusive, timeZone).getTime()) continue;
      const next = BigInt(usage.spent_minor);
      const prev = next - BigInt(tx.base_amount_minor);
      for (const level of newlyCrossedLevels(prev, next, BigInt(b.amount_minor))) {
        const meta = NOTIFY[level];
        if (!meta) continue;
        await admin.from('notifications').insert({
          user_id: userId,
          title: `Anggaran "${b.budget_name}" ${meta.label}`,
          message: `Pengeluaran periode ini ${usage.percent}% dari anggaran.`,
          notification_type: meta.type,
          dedupe_key: `budget:${b.id}:${usage.period_start}:${level}`,
        }); // duplikat (23505) diabaikan: sudah pernah dikirim untuk periode ini
      }
    }
  } catch (e) {
    console.error('notifyBudgetThresholds gagal:', (e as Error).message);
  }
}
