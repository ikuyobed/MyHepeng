/** Parser murni untuk respons provider kurs (tanpa I/O) agar dapat diuji. */

export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderError';
  }
}

/**
 * Number JSON -> desimal string tanpa notasi eksponen dan tanpa noise floating point,
 * maksimal 12 digit pecahan (sesuai kolom numeric(30,12)), nol di belakang dipangkas.
 */
export function numberToDecimal(n: number): string {
  if (!Number.isFinite(n) || n <= 0) throw new ProviderError(`kurs tidak valid: ${n}`);
  const clean = Number(n.toPrecision(15)); // 16234.559999999999 -> 16234.56
  const plain = String(clean);
  const decimals = plain.includes('.') ? (plain.split('.')[1] ?? '').length : 0;
  if (!/e/i.test(plain) && decimals <= 12) return plain;
  const out = clean.toFixed(12).replace(/\.?0+$/, '');
  if (out === '' || out === '0') throw new ProviderError(`kurs terlalu kecil: ${n}`);
  return out;
}

/**
 * Frankfurter: v2 `/v2/rates?base=&quotes=` (array baris {date, base, quote, rate}) atau bentuk v1 `{rates:{IDR:..}}`.
 * Bentuk v2 disimpulkan dari dokumentasi publik; gagal keras bila kurs yang diminta tidak ditemukan.
 */
export function parseFrankfurter(json: unknown, base: string, quotes: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const accept = (quote: unknown, rate: unknown): void => {
    if (typeof quote !== 'string' || !quotes.includes(quote.toUpperCase())) return;
    const n = typeof rate === 'string' ? Number(rate) : rate;
    if (typeof n !== 'number') return;
    out[quote.toUpperCase()] = numberToDecimal(n);
  };
  if (Array.isArray(json)) {
    for (const row of json as Array<Record<string, unknown>>) {
      if (typeof row.base === 'string' && row.base.toUpperCase() !== base) continue;
      accept(row.quote ?? row.target, row.rate);
    }
  } else if (json && typeof json === 'object' && 'rates' in json) {
    const rates = (json as { rates: unknown }).rates;
    if (rates && typeof rates === 'object') for (const [q, r] of Object.entries(rates)) accept(q, r);
  }
  const missing = quotes.filter((q) => !(q in out));
  if (missing.length) throw new ProviderError(`kurs tidak ditemukan untuk: ${missing.join(', ')}`);
  return out;
}
