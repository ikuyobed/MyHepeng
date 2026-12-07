import { addDays, addMonths, daysBetween, parseYmd } from './time.ts';

export type PeriodType = 'weekly' | 'monthly' | 'annual';
export type BudgetLevel = 'ok' | 'warn50' | 'warn80' | 'reached100' | 'exceeded';

export interface BudgetStatus {
  percent: number; // 0..∞, 2 desimal
  remainingMinor: bigint; // bisa negatif bila terlampaui
  level: BudgetLevel;
}

export function budgetLevel(spentMinor: bigint, limitMinor: bigint): BudgetLevel {
  if (limitMinor <= 0n) throw new RangeError('budget limit must be positive');
  if (spentMinor > limitMinor) return 'exceeded';
  if (spentMinor === limitMinor) return 'reached100';
  if (spentMinor * 100n >= limitMinor * 80n) return 'warn80';
  if (spentMinor * 100n >= limitMinor * 50n) return 'warn50';
  return 'ok';
}

export function budgetStatus(spentMinor: bigint, limitMinor: bigint): BudgetStatus {
  const level = budgetLevel(spentMinor, limitMinor);
  const percent = Number((spentMinor * 10_000n) / limitMinor) / 100;
  return { percent, remainingMinor: limitMinor - spentMinor, level };
}

const ORDER: BudgetLevel[] = ['ok', 'warn50', 'warn80', 'reached100', 'exceeded'];

/** Ambang yang BARU terlewati saat pengeluaran naik dari `prev` ke `next` (untuk notifikasi 50/80/100/exceeded). */
export function newlyCrossedLevels(prevSpent: bigint, nextSpent: bigint, limit: bigint): BudgetLevel[] {
  const from = ORDER.indexOf(budgetLevel(prevSpent, limit));
  const to = ORDER.indexOf(budgetLevel(nextSpent, limit));
  return to > from ? ORDER.slice(from + 1, to + 1) : [];
}

export interface BudgetPeriod {
  start: string; // tanggal lokal "YYYY-MM-DD", inklusif
  endExclusive: string;
}

/**
 * Jendela periode anggaran yang memuat `today`. Mingguan = blok 7 hari dari start_date;
 * bulanan/tahunan = ulang tahun start_date (hari dijepit ke akhir bulan). null bila belum mulai/sudah berakhir.
 */
export function currentPeriod(
  periodType: PeriodType,
  startDate: string,
  today: string,
  endDate?: string | null,
): BudgetPeriod | null {
  if (today < startDate) return null;
  if (endDate && today > endDate) return null;
  if (periodType === 'weekly') {
    const k = Math.floor(daysBetween(startDate, today) / 7);
    const start = addDays(startDate, k * 7);
    return { start, endExclusive: addDays(start, 7) };
  }
  const step = periodType === 'monthly' ? 1 : 12;
  const a = parseYmd(startDate);
  const b = parseYmd(today);
  let k = Math.floor(((b.y - a.y) * 12 + (b.m - a.m)) / step);
  if (addMonths(startDate, k * step) > today) k -= 1;
  return { start: addMonths(startDate, k * step), endExclusive: addMonths(startDate, (k + 1) * step) };
}
