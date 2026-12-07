import type { SupabaseClient } from '@supabase/supabase-js';
import { convertMinor, localDateToUtc, numberToDecimal, rangeFor, resolveRate, type RangePreset, type StoredRate } from '../../_shared/domain/index.ts';
import { ensureFreshRates } from '../../_shared/server/rates.ts';
import type { RateStatus } from '../../_shared/shared/index.ts';
import { ApiError, check } from './http.ts';
import { admin, type Ctx, getProfile } from './context.ts';

/** bigint -> number aman JSON. */
export function safeNumber(v: bigint): number {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new ApiError(500, 'AMOUNT_OVERFLOW', 'Nominal melebihi batas yang didukung');
  return n;
}

/* ------------------------------------------------------------- mata uang */
interface CurrencyInfo { code: string; symbol: string; minor_unit: number; is_active: boolean }
let currencyCache: { at: number; map: Map<string, CurrencyInfo> } | null = null;

export async function loadCurrencies(db: SupabaseClient): Promise<Map<string, CurrencyInfo>> {
  if (currencyCache && Date.now() - currencyCache.at < 600_000) return currencyCache.map;
  const { data, error } = await db.from('currencies').select('code, symbol, minor_unit, is_active');
  check(error);
  const map = new Map((data as CurrencyInfo[]).map((c) => [c.code, c]));
  currencyCache = { at: Date.now(), map };
  return map;
}
export async function minorUnitOf(db: SupabaseClient, code: string): Promise<number> {
  const c = (await loadCurrencies(db)).get(code);
  if (!c) throw new ApiError(422, 'UNKNOWN_CURRENCY', `Mata uang ${code} tidak dikenal`);
  return c.minor_unit;
}

/* ------------------------------------------------------------- snapshot kurs */
export interface Snapshot {
  rate: string;
  rateTimestamp: string;
  baseAmountMinor: bigint;
  status: RateStatus;
}

export async function loadRatesFor(): Promise<{ rates: StoredRate[]; refreshError: string | null }> {
  return ensureFreshRates(admin());
}

/** Hitung snapshot kurs transaksi: nominal (mata uang wallet) -> mata uang dasar pengguna. */
export async function buildSnapshot(c: Ctx, walletCurrency: string, amountMinor: bigint, now = new Date()): Promise<Snapshot> {
  const profile = await getProfile(c);
  const base = profile.base_currency;
  if (walletCurrency === base) {
    return { rate: '1', rateTimestamp: now.toISOString(), baseAmountMinor: amountMinor, status: 'LIVE' };
  }
  const { rates } = await loadRatesFor();
  const resolved = resolveRate(rates, walletCurrency, base, now);
  if (!resolved) throw new ApiError(503, 'RATE_UNAVAILABLE', `Kurs ${walletCurrency}→${base} belum tersedia. Coba lagi nanti.`);
  const db = c.get('db');
  const baseAmount = convertMinor(amountMinor, await minorUnitOf(db, walletCurrency), await minorUnitOf(db, base), resolved.rate);
  return { rate: resolved.rate, rateTimestamp: resolved.fetchedAt, baseAmountMinor: baseAmount, status: resolved.status };
}

export const rateToDecimal = (stored: number | string): string => (typeof stored === 'number' ? numberToDecimal(stored) : stored);

/* ------------------------------------------------------------- paginasi penuh */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  const size = 1000; // batas default PostgREST
  for (let from = 0; from < 500_000; from += size) {
    const res = await page(from, from + size - 1);
    check(res.error);
    const rows = res.data ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

/* ------------------------------------------------------------- periode */
export function resolvePeriod(
  q: { range?: RangePreset; from?: string; to?: string },
  now: Date,
  timeZone: string,
): { from: Date; to: Date } {
  if (q.from && q.to) {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (!(from < to)) throw new ApiError(422, 'INVALID_RANGE', '`from` harus lebih awal dari `to`');
    return { from, to };
  }
  return rangeFor(q.range ?? 'this_month', now, timeZone);
}
export { localDateToUtc };

export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (m) => `\\${m}`);
