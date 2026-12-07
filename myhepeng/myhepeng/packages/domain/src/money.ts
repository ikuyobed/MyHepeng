/**
 * Aritmetika uang berbasis bigint (minor unit). Tanpa floating point.
 * Pembulatan: half away from zero — identik dengan `round()` numeric PostgreSQL
 * yang dipakai fungsi SQL `public.convert_minor`.
 */
export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

export type MinorLike = bigint | number | string;

export const pow10 = (n: number): bigint => {
  if (!Number.isInteger(n) || n < 0) throw new MoneyError(`invalid exponent: ${n}`);
  return 10n ** BigInt(n);
};

/** Bagi dengan pembulatan half away from zero. */
export function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new MoneyError('denominator must be positive');
  const q = numerator / denominator;
  const r = numerator % denominator;
  const twice = (r < 0n ? -r : r) * 2n;
  if (twice >= denominator) return numerator < 0n ? q - 1n : q + 1n;
  return q;
}

export function toMinor(value: MinorLike): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new MoneyError(`not a safe integer: ${value}`);
    return BigInt(value);
  }
  if (!/^-?\d+$/.test(value)) throw new MoneyError(`not an integer string: "${value}"`);
  return BigInt(value);
}

export interface ScaledDecimal {
  value: bigint;
  scale: number;
}

const DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d+))?$/;

/** "1234.50" -> { value: 123450n, scale: 2 } */
export function parseDecimal(input: string): ScaledDecimal {
  const m = DECIMAL_RE.exec(input.trim());
  if (!m) throw new MoneyError(`invalid decimal: "${input}"`);
  const frac = m[3] ?? '';
  const magnitude = BigInt(`${m[2]}${frac}`);
  return { value: m[1] === '-' ? -magnitude : magnitude, scale: frac.length };
}

export function formatScaled(value: bigint, scale: number, trimZeros = false): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  let out = abs.toString();
  if (scale > 0) {
    out = out.padStart(scale + 1, '0');
    const int = out.slice(0, out.length - scale);
    let frac = out.slice(out.length - scale);
    if (trimZeros) frac = frac.replace(/0+$/, '');
    out = frac ? `${int}.${frac}` : int;
  }
  return negative && abs !== 0n ? `-${out}` : out;
}

/** "1600000.50" + minorUnit 2 -> 160000050n. Menolak digit pecahan berlebih (tidak membulatkan diam-diam). */
export function parseMajorToMinor(input: string, minorUnit: number): bigint {
  const { value, scale } = parseDecimal(input);
  if (scale <= minorUnit) return value * pow10(minorUnit - scale);
  const divisor = pow10(scale - minorUnit);
  if (value % divisor !== 0n) {
    throw new MoneyError(`"${input}" has more than ${minorUnit} decimal places`);
  }
  return value / divisor;
}

/** 160000000n + 2 -> "1600000.00" (titik desimal, tanpa pemisah ribuan; untuk API/CSV). */
export function formatMinorPlain(minor: MinorLike, minorUnit: number): string {
  return formatScaled(toMinor(minor), minorUnit);
}

export interface CurrencyFormat {
  symbol: string;
  minorUnit: number;
}
export interface FormatMoneyOptions {
  locale?: 'id-ID' | 'en-US';
  /** Sembunyikan ",00" (cocok untuk Rupiah). */
  hideZeroFraction?: boolean;
  showPlus?: boolean;
}

const SEPARATORS = {
  'id-ID': { group: '.', decimal: ',' },
  'en-US': { group: ',', decimal: '.' },
} as const;

/** formatMoney(160000000, {symbol:'Rp', minorUnit:2}, {hideZeroFraction:true}) -> "Rp1.600.000" */
export function formatMoney(
  minor: MinorLike,
  currency: CurrencyFormat,
  options: FormatMoneyOptions = {},
): string {
  const { locale = 'id-ID', hideZeroFraction = false, showPlus = false } = options;
  const sep = SEPARATORS[locale];
  const value = toMinor(minor);
  const negative = value < 0n;
  const plain = formatScaled(negative ? -value : value, currency.minorUnit);
  const [int = '0', frac = ''] = plain.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, sep.group);
  const showFraction = frac !== '' && !(hideZeroFraction && /^0+$/.test(frac));
  const body = showFraction ? `${grouped}${sep.decimal}${frac}` : grouped;
  const sign = negative ? '-' : showPlus && value > 0n ? '+' : '';
  return `${sign}${currency.symbol}${body}`;
}

/**
 * Konversi antar mata uang dengan kurs desimal (string). Identik dengan SQL `convert_minor`:
 * round(amount / 10^from * rate * 10^to).
 */
export function convertMinor(
  amountMinor: bigint,
  fromMinorUnit: number,
  toMinorUnit: number,
  rate: string,
): bigint {
  const r = parseDecimal(rate);
  if (r.value <= 0n) throw new MoneyError('rate must be positive');
  const numerator = amountMinor * r.value * pow10(toMinorUnit);
  const denominator = pow10(fromMinorUnit) * pow10(r.scale);
  return divRound(numerator, denominator);
}

/** numerator / denominator sebagai desimal dengan `scale` digit (dibulatkan, nol di belakang dipangkas). */
export function divideDecimals(numerator: string, denominator: string, scale = 12): string {
  const n = parseDecimal(numerator);
  const d = parseDecimal(denominator);
  if (d.value <= 0n) throw new MoneyError('denominator must be positive');
  const num = n.value * pow10(d.scale) * pow10(scale);
  const den = d.value * pow10(n.scale);
  return formatScaled(divRound(num, den), scale, true);
}

export const invertRate = (rate: string, scale = 12): string => divideDecimals('1', rate, scale);
