import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { numberToDecimal, parseFrankfurter, ProviderError, resolveRate, type ResolvedRate, type StoredRate } from '../domain/index.ts';
import { env } from './env.ts';

/** Klien service-role: HANYA untuk tugas server (kurs, webhook, sync). Jangan dipakai untuk data pengguna. */
export const adminClient = (): SupabaseClient =>
  createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

export const PIVOT = 'USD';

/* ----------------------------------------------------------------- adapter provider */

export interface RateProvider {
  readonly name: string;
  /** Kurs 1 `base` = x `quote`, sebagai string desimal (max 12 digit pecahan). */
  fetchRates(base: string, quotes: string[]): Promise<Record<string, string>>;
}

/**
 * Frankfurter (api.frankfurter.dev, tanpa API key). Kurs referensi harian/berkala, BUKAN kuotasi pasar real-time.
 * Format respons v2 disimpulkan dari dokumentasi publik dan BELUM diuji terhadap API langsung dari lingkungan
 * pembuatan; parser sengaja defensif dan gagal keras (-> kurs STALE) bila bentuknya tidak dikenali.
 */
export class FrankfurterProvider implements RateProvider {
  readonly name = 'frankfurter';
  constructor(private readonly baseUrl: string = env.rateBaseUrl, private readonly fetchImpl: typeof fetch = fetch) {}

  async fetchRates(base: string, quotes: string[]): Promise<Record<string, string>> {
    const url = `${this.baseUrl.replace(/\/$/, '')}/v2/rates?base=${encodeURIComponent(base)}&quotes=${quotes.map(encodeURIComponent).join(',')}`;
    const res = await this.fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new ProviderError(`provider HTTP ${res.status}`);
    return parseFrankfurter(await res.json(), base, quotes);
  }
}

/* ----------------------------------------------------------------- penyimpanan & cache */

interface RateRow { base_currency: string; quote_currency: string; exchange_rate: number | string; provider: string; fetched_at: string; expires_at: string }

const toStored = (r: RateRow): StoredRate => ({
  baseCurrency: r.base_currency,
  quoteCurrency: r.quote_currency,
  rate: typeof r.exchange_rate === 'number' ? numberToDecimal(r.exchange_rate) : r.exchange_rate,
  provider: r.provider,
  fetchedAt: r.fetched_at,
  expiresAt: r.expires_at,
});

export async function loadRates(admin: SupabaseClient, now = new Date()): Promise<StoredRate[]> {
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const { data, error } = await admin.from('exchange_rates').select('*').gte('fetched_at', since)
    .order('fetched_at', { ascending: false }).limit(1000);
  if (error) throw error;
  return (data as RateRow[]).map(toStored);
}

/**
 * Ambil kurs terbaru dari provider (pivot USD -> semua mata uang aktif) dan simpan.
 * Bila kurs tidak berubah dari baris terakhir, baris itu hanya diperpanjang (fetched_at/expires_at) agar histori tidak membengkak.
 */
export async function refreshRates(admin: SupabaseClient, provider: RateProvider, now = new Date()): Promise<number> {
  const { data: cur, error: curErr } = await admin.from('currencies').select('code').eq('is_active', true);
  if (curErr) throw curErr;
  const quotes = (cur as Array<{ code: string }>).map((c) => c.code).filter((c) => c !== PIVOT);
  if (!quotes.length) return 0;
  const rates = await provider.fetchRates(PIVOT, quotes);
  const expiresAt = new Date(now.getTime() + env.rateTtlSeconds * 1000).toISOString();
  let written = 0;
  for (const quote of quotes) {
    const rate = rates[quote]!;
    const { data: last } = await admin.from('exchange_rates').select('id, exchange_rate')
      .eq('base_currency', PIVOT).eq('quote_currency', quote).eq('provider', provider.name)
      .order('fetched_at', { ascending: false }).limit(1);
    const prev = (last as Array<{ id: string; exchange_rate: number | string }> | null)?.[0];
    const same = prev !== undefined && numberToDecimal(Number(prev.exchange_rate)) === rate;
    const { error } = same
      ? await admin.from('exchange_rates').update({ fetched_at: now.toISOString(), expires_at: expiresAt }).eq('id', prev.id)
      : await admin.from('exchange_rates').insert({ base_currency: PIVOT, quote_currency: quote, exchange_rate: rate, provider: provider.name, fetched_at: now.toISOString(), expires_at: expiresAt });
    if (error) throw error;
    written++;
  }
  return written;
}

export interface RatesSnapshot { rates: StoredRate[]; refreshError: string | null }

/** Muat kurs; bila ada pasangan pivot yang hilang/kedaluwarsa coba segarkan. Gagal -> pakai data lama (hasilnya STALE). */
export async function ensureFreshRates(admin: SupabaseClient, provider: RateProvider = new FrankfurterProvider(), now = new Date()): Promise<RatesSnapshot> {
  let rates = await loadRates(admin, now);
  const { data: cur } = await admin.from('currencies').select('code').eq('is_active', true);
  const wanted = ((cur as Array<{ code: string }> | null) ?? []).map((c) => c.code).filter((c) => c !== PIVOT);
  const needsRefresh = wanted.some((q) => resolveRate(rates, PIVOT, q, now)?.status !== 'LIVE');
  if (!needsRefresh) return { rates, refreshError: null };
  try {
    await refreshRates(admin, provider, now);
    rates = await loadRates(admin, now);
    return { rates, refreshError: null };
  } catch (e) {
    console.error('refreshRates gagal:', (e as Error).message);
    return { rates, refreshError: (e as Error).message };
  }
}

export type { ResolvedRate };
