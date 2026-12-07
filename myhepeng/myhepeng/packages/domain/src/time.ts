/** Utilitas tanggal/zona waktu tanpa dependensi (Intl). Tanggal lokal ditulis "YYYY-MM-DD". */

const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = cache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    cache.set(timeZone, f);
  }
  return f;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = formatter(timeZone).formatToParts(date);
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const hour = get('hour');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: hour === 24 ? 0 : hour,
    minute: get('minute'),
    second: get('second'),
  };
}

/** Selisih menit zona waktu terhadap UTC pada instan tertentu (Asia/Jakarta = 420). */
export function tzOffsetMinutes(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60000);
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');
export const formatYmd = (y: number, m: number, d: number): string => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

export function parseYmd(s: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) throw new RangeError(`invalid date: "${s}"`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) {
    throw new RangeError(`invalid calendar date: "${s}"`);
  }
  return { y, m, d };
}

export const toEpochDay = (s: string): number => {
  const { y, m, d } = parseYmd(s);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
export const fromEpochDay = (n: number): string => {
  const t = new Date(n * 86_400_000);
  return formatYmd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};
export const addDays = (s: string, n: number): string => fromEpochDay(toEpochDay(s) + n);
export const daysBetween = (a: string, b: string): number => toEpochDay(b) - toEpochDay(a);
export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Tambah bulan; hari dijepit ke akhir bulan target (31 Jan + 1 bln = 28/29 Feb). Selalu dihitung dari tanggal asal. */
export function addMonths(s: string, n: number): string {
  const { y, m, d } = parseYmd(s);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (((total % 12) + 12) % 12) + 1;
  return formatYmd(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function localDateString(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return formatYmd(p.year, p.month, p.day);
}

/** Awal hari (00:00 waktu lokal) untuk tanggal lokal tertentu, sebagai instan UTC. */
export function localDateToUtc(dateStr: string, timeZone: string): Date {
  const { y, m, d } = parseYmd(dateStr);
  const guess = Date.UTC(y, m - 1, d);
  const off1 = tzOffsetMinutes(new Date(guess), timeZone);
  let t = guess - off1 * 60_000;
  const off2 = tzOffsetMinutes(new Date(t), timeZone);
  if (off2 !== off1) t = guess - off2 * 60_000;
  return new Date(t);
}

export function startOfMonthUtc(now: Date, timeZone: string): Date {
  return localDateToUtc(`${localDateString(now, timeZone).slice(0, 8)}01`, timeZone);
}

export function startOfNextMonthUtc(now: Date, timeZone: string): Date {
  const first = `${localDateString(now, timeZone).slice(0, 8)}01`;
  return localDateToUtc(addMonths(first, 1), timeZone);
}

/** Awal minggu (Senin). */
export function startOfWeekUtc(now: Date, timeZone: string): Date {
  const today = localDateString(now, timeZone);
  const weekday = new Date(toEpochDay(today) * 86_400_000).getUTCDay(); // 0 = Minggu
  return localDateToUtc(addDays(today, -((weekday + 6) % 7)), timeZone);
}

export type RangePreset = 'today' | 'this_week' | 'this_month' | 'last_month' | 'this_year';
export const RANGE_PRESETS: readonly RangePreset[] = ['today', 'this_week', 'this_month', 'last_month', 'this_year'];

/** Hari dalam minggu untuk tanggal kalender (0 = Minggu). */
export const weekdayOf = (ymd: string): number => new Date(toEpochDay(ymd) * 86_400_000).getUTCDay();

/** Rentang [from, to) untuk filter cepat, dalam zona waktu pengguna. */
export function rangeFor(preset: RangePreset, now: Date, timeZone: string): { from: Date; to: Date } {
  const today = localDateString(now, timeZone);
  const local = (ymd: string): Date => localDateToUtc(ymd, timeZone);
  const firstOfMonth = `${today.slice(0, 8)}01`;
  switch (preset) {
    case 'today':
      return { from: local(today), to: local(addDays(today, 1)) };
    case 'this_week': {
      const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
      return { from: local(monday), to: local(addDays(monday, 7)) };
    }
    case 'this_month':
      return { from: local(firstOfMonth), to: local(addMonths(firstOfMonth, 1)) };
    case 'last_month':
      return { from: local(addMonths(firstOfMonth, -1)), to: local(firstOfMonth) };
    case 'this_year': {
      const y = Number(today.slice(0, 4));
      return { from: local(`${y}-01-01`), to: local(`${y + 1}-01-01`) };
    }
  }
}
