import { formatMoney, localDateToUtc, parseAmountToMinor, zonedParts } from '@myhepeng/domain';
import type { Currency } from '@myhepeng/shared';

export function money(minor: number | bigint, code: string, currencies: Currency[] | undefined, locale: 'id-ID' | 'en-US' = 'id-ID') {
  const c = currencies?.find((x) => x.code === code);
  return formatMoney(minor, { symbol: c?.symbol ?? `${code} `, minorUnit: c?.minor_unit ?? 2 }, { locale, hideZeroFraction: code === 'IDR' });
}

/** Teks input pengguna -> minor unit. 'auto' menebak pemisah; mata uang ber-desimal terbatas membuat "1.234" terbaca ribuan. */
export function parseMoneyInput(text: string, minorUnit: number): bigint | null {
  if (!text.trim()) return null;
  try {
    const v = parseAmountToMinor(text, 'auto', minorUnit);
    return v === 0n ? null : v;
  } catch {
    return null;
  }
}

/** "YYYY-MM-DDTHH:mm" (waktu dinding di zona pengguna) -> ISO UTC. */
export function localDateTimeToIso(value: string, timeZone: string): string {
  const [date = '', time = '00:00'] = value.split('T');
  const [h = 0, m = 0] = time.split(':').map(Number);
  return new Date(localDateToUtc(date, timeZone).getTime() + (h * 60 + m) * 60_000).toISOString();
}

export function nowLocalInput(timeZone: string): string {
  const p = zonedParts(new Date(), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export const formatDateTime = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export const toMajor = (minor: number, minorUnit: number) => minor / 10 ** minorUnit; // hanya untuk tampilan grafik
