'use client';
import { inputCls } from './ui';

export const RANGES = [
  ['today', 'Today'], ['this_week', 'This Week'], ['this_month', 'This Month'], ['last_month', 'Last Month'], ['this_year', 'This Year'], ['custom', 'Custom Range'],
] as const;
export type RangeValue = (typeof RANGES)[number][0];

export interface RangeState { range: RangeValue; from: string; to: string } // from/to = "YYYY-MM-DD" (hanya untuk custom)

export function RangeFilter({ value, onChange }: { value: RangeState; onChange: (v: RangeState) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className={`${inputCls} !w-auto`} value={value.range} onChange={(e) => onChange({ ...value, range: e.target.value as RangeValue })} aria-label="Rentang waktu">
        {RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {value.range === 'custom' && (
        <>
          <input type="date" className={`${inputCls} !w-auto`} value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} aria-label="Dari" />
          <input type="date" className={`${inputCls} !w-auto`} value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} aria-label="Sampai" />
        </>
      )}
    </div>
  );
}
