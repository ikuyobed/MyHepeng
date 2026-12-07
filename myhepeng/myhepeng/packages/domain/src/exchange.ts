import { divideDecimals, invertRate } from './money.ts';

export type RateStatus = 'LIVE' | 'STALE';

export interface StoredRate {
  baseCurrency: string;
  quoteCurrency: string;
  rate: string; // desimal (string), 1 base = rate quote
  provider: string;
  fetchedAt: string; // ISO
  expiresAt: string; // ISO
}

export interface ResolvedRate {
  rate: string;
  provider: string;
  fetchedAt: string; // waktu pengambilan data terlama yang dipakai
  expiresAt: string;
  status: RateStatus;
  path: 'identity' | 'direct' | 'inverse' | 'cross';
}

/** LIVE hanya bila belum melewati expires_at. Kurs lama TIDAK boleh disajikan sebagai live. */
export const rateStatus = (expiresAt: string, now: Date): RateStatus =>
  Date.parse(expiresAt) > now.getTime() ? 'LIVE' : 'STALE';

export function latestRate(rates: readonly StoredRate[], base: string, quote: string): StoredRate | null {
  let best: StoredRate | null = null;
  for (const r of rates) {
    if (r.baseCurrency !== base || r.quoteCurrency !== quote) continue;
    if (!best || Date.parse(r.fetchedAt) > Date.parse(best.fetchedAt)) best = r;
  }
  return best;
}

const older = (a: string, b: string): string => (Date.parse(a) <= Date.parse(b) ? a : b);

/**
 * Cari kurs base→quote dari kurs tersimpan: langsung, kebalikan, atau silang lewat `pivot` (default USD).
 * Status = STALE bila ada satu saja kurs yang dipakai sudah kedaluwarsa.
 */
export function resolveRate(
  rates: readonly StoredRate[],
  base: string,
  quote: string,
  now: Date,
  pivot = 'USD',
): ResolvedRate | null {
  if (base === quote) {
    const t = now.toISOString();
    return { rate: '1', provider: 'identity', fetchedAt: t, expiresAt: t, status: 'LIVE', path: 'identity' };
  }
  const direct = latestRate(rates, base, quote);
  const inverse = latestRate(rates, quote, base);
  const pick = direct && inverse
    ? Date.parse(inverse.fetchedAt) > Date.parse(direct.fetchedAt) ? 'inverse' : 'direct'
    : direct ? 'direct' : inverse ? 'inverse' : null;
  if (pick === 'direct' && direct) {
    return { rate: direct.rate, provider: direct.provider, fetchedAt: direct.fetchedAt, expiresAt: direct.expiresAt, status: rateStatus(direct.expiresAt, now), path: 'direct' };
  }
  if (pick === 'inverse' && inverse) {
    return { rate: invertRate(inverse.rate), provider: inverse.provider, fetchedAt: inverse.fetchedAt, expiresAt: inverse.expiresAt, status: rateStatus(inverse.expiresAt, now), path: 'inverse' };
  }
  // silang: base→quote = (pivot→quote) / (pivot→base)
  const toQuote = latestRate(rates, pivot, quote);
  const toBase = latestRate(rates, pivot, base);
  if (!toQuote || !toBase) return null;
  const expiresAt = older(toQuote.expiresAt, toBase.expiresAt);
  return {
    rate: divideDecimals(toQuote.rate, toBase.rate),
    provider: toQuote.provider === toBase.provider ? toQuote.provider : `${toBase.provider}+${toQuote.provider}`,
    fetchedAt: older(toQuote.fetchedAt, toBase.fetchedAt),
    expiresAt,
    status: rateStatus(expiresAt, now),
    path: 'cross',
  };
}

export interface RatePoint {
  at: string; // ISO
  rate: string;
}

/**
 * Deret kurs silang base→quote dari dua deret terhadap pivot (pivot→quote dan pivot→base), keduanya urut naik.
 * Titik dibuat di setiap waktu pengamatan setelah kedua deret punya nilai (nilai terakhir yang diketahui dipakai).
 */
export function crossHistory(toQuote: readonly RatePoint[], toBase: readonly RatePoint[]): RatePoint[] {
  const times = [...new Set([...toQuote, ...toBase].map((p) => p.at))].sort((a, b) => Date.parse(a) - Date.parse(b));
  const out: RatePoint[] = [];
  let qi = -1;
  let bi = -1;
  for (const t of times) {
    const ms = Date.parse(t);
    while (qi + 1 < toQuote.length && Date.parse(toQuote[qi + 1]!.at) <= ms) qi++;
    while (bi + 1 < toBase.length && Date.parse(toBase[bi + 1]!.at) <= ms) bi++;
    if (qi < 0 || bi < 0) continue;
    out.push({ at: t, rate: divideDecimals(toQuote[qi]!.rate, toBase[bi]!.rate) });
  }
  return out;
}

/** Perubahan persen (untuk tampilan saja, bukan perhitungan uang) dari kurs sebelumnya ke kurs sekarang. */
export function changePercent(current: string, previous: string): number | null {
  const c = Number(current);
  const p = Number(previous);
  if (!Number.isFinite(c) || !Number.isFinite(p) || p === 0) return null;
  return Math.round(((c - p) / p) * 10_000) / 100;
}
