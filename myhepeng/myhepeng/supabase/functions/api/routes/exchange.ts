import { Hono } from 'hono';
import {
  changePercent, convertMinor, crossHistory, invertRate, resolveRate, type RatePoint, type StoredRate,
} from '../../_shared/domain/index.ts';
import { convertSchema, ratesHistoryQuery, ratesQuery, type ConvertResult, type RateInfo } from '../../_shared/shared/index.ts';
import { PIVOT } from '../../_shared/server/rates.ts';
import { ApiError, check, ok, parseBody, parseQuery } from '../lib/http.ts';
import type { AppEnv } from '../lib/context.ts';
import { loadCurrencies, loadRatesFor, minorUnitOf, rateToDecimal, safeNumber } from '../lib/util.ts';

export const exchange = new Hono<AppEnv>();

/** Perubahan dari kurs tersimpan sebelumnya (bukan "24 jam"); hanya untuk pasangan yang tersimpan langsung/terbalik. */
function changeFor(rates: StoredRate[], base: string, quote: string): number | null {
  const series = (b: string, q: string) => rates.filter((r) => r.baseCurrency === b && r.quoteCurrency === q)
    .sort((x, y) => Date.parse(y.fetchedAt) - Date.parse(x.fetchedAt));
  const direct = series(base, quote);
  if (direct.length >= 2) return changePercent(direct[0]!.rate, direct[1]!.rate);
  const inverse = series(quote, base);
  if (inverse.length >= 2) return changePercent(invertRate(inverse[0]!.rate), invertRate(inverse[1]!.rate));
  return null;
}

exchange.get('/exchange-rates', async (c) => {
  const q = parseQuery(c, ratesQuery);
  const db = c.get('db');
  const currencies = await loadCurrencies(db);
  const quotes = q.quotes ?? [...currencies.values()].filter((x) => x.is_active && x.code !== q.base).map((x) => x.code);
  const { rates, refreshError } = await loadRatesFor();
  const now = new Date();
  const out: RateInfo[] = [];
  for (const quote of quotes) {
    const r = resolveRate(rates, q.base, quote, now, PIVOT);
    if (!r) continue;
    out.push({
      base: q.base, quote, rate: r.rate, provider: r.provider, fetched_at: r.fetchedAt, expires_at: r.expiresAt,
      status: r.status, path: r.path, change_percent: changeFor(rates, q.base, quote),
    });
  }
  return ok(c, out, { refresh_error: refreshError, note: 'Kurs referensi dari provider; bukan kuotasi pasar real-time.' });
});

exchange.get('/exchange-rates/history', async (c) => {
  const q = parseQuery(c, ratesHistoryQuery);
  const db = c.get('db');
  const since = new Date(Date.now() - q.days * 86_400_000).toISOString();
  const series = async (base: string, quote: string): Promise<RatePoint[]> => {
    const { data, error } = await db.from('exchange_rates').select('fetched_at, exchange_rate')
      .eq('base_currency', base).eq('quote_currency', quote).gte('fetched_at', since)
      .order('fetched_at', { ascending: true }).limit(2000);
    check(error);
    return (data as Array<{ fetched_at: string; exchange_rate: number | string }>).map((r) => ({ at: r.fetched_at, rate: rateToDecimal(r.exchange_rate) }));
  };
  let points: RatePoint[];
  if (q.base === PIVOT) points = await series(PIVOT, q.quote);
  else if (q.quote === PIVOT) points = (await series(PIVOT, q.base)).map((p) => ({ at: p.at, rate: invertRate(p.rate) }));
  else points = crossHistory(await series(PIVOT, q.quote), await series(PIVOT, q.base));
  return ok(c, points.map((p) => ({ fetched_at: p.at, rate: p.rate, provider: 'frankfurter' })), {
    note: 'Riwayat dicatat sejak aplikasi mulai mengambil kurs; titik baru dibuat saat kurs berubah.',
  });
});

exchange.post('/exchange-rates/convert', async (c) => {
  const body = await parseBody(c, convertSchema);
  const db = c.get('db');
  const currencies = await loadCurrencies(db);
  for (const code of [body.from, body.to]) {
    if (!currencies.get(code)?.is_active) throw new ApiError(422, 'UNKNOWN_CURRENCY', `Mata uang ${code} tidak tersedia`);
  }
  const { rates } = await loadRatesFor();
  const r = resolveRate(rates, body.from, body.to, new Date(), PIVOT);
  if (!r) throw new ApiError(503, 'RATE_UNAVAILABLE', `Kurs ${body.from}→${body.to} belum tersedia`);
  const converted = convertMinor(BigInt(body.amount_minor), await minorUnitOf(db, body.from), await minorUnitOf(db, body.to), r.rate);
  const result: ConvertResult = {
    amount_minor: body.amount_minor, from: body.from, to: body.to, converted_minor: safeNumber(converted),
    rate: r.rate, status: r.status, fetched_at: r.fetchedAt, provider: r.provider,
  };
  return ok(c, result);
});
