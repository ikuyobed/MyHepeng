import { addDays, localDateToUtc } from '@myhepeng/domain';
import type { RangeState } from '@/components/RangeFilter';

/** RangeState -> parameter query API (preset atau from/to ISO; tanggal sampai bersifat inklusif). */
export function rangeToQuery(r: RangeState, timeZone: string): { range?: string; from?: string; to?: string } | null {
  if (r.range !== 'custom') return { range: r.range };
  if (!r.from || !r.to || r.from > r.to) return null;
  return { from: localDateToUtc(r.from, timeZone).toISOString(), to: localDateToUtc(addDays(r.to, 1), timeZone).toISOString() };
}
