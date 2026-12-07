import { formatMoney, localDateToUtc, parseAmountToMinor, zonedParts } from '@myhepeng/domain';
import type { Currency } from '@myhepeng/shared';

export function money(minor: number | bigint, code: string, currencies: Currency[] | undefined) {
  const c = currencies?.find((x) => x.code === code);
  return formatMoney(minor, { symbol: c?.symbol ?? `${code} `, minorUnit: c?.minor_unit ?? 2 }, { locale: 'id-ID', hideZeroFraction: code === 'IDR' });
}
export function parseMoneyInput(text: string, minorUnit: number): bigint | null {
  if (!text.trim()) return null;
  try { const v = parseAmountToMinor(text, 'auto', minorUnit); return v === 0n ? null : v; } catch { return null; }
}
/** "YYYY-MM-DD HH:mm" (waktu dinding zona pengguna) -> ISO UTC; null bila format salah. */
export function localInputToIso(value: string, timeZone: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  try { return new Date(localDateToUtc(m[1]!, timeZone).getTime() + (Number(m[2]) * 60 + Number(m[3])) * 60_000).toISOString(); } catch { return null; }
}
export function nowLocalInput(timeZone: string): string {
  const p = zonedParts(new Date(), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}
export const formatDateTime = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
