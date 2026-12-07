import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, addMonths, daysBetween, localDateString, localDateToUtc, parseYmd,
  startOfMonthUtc, startOfNextMonthUtc, startOfWeekUtc, tzOffsetMinutes,
} from './time.ts';

test('tzOffsetMinutes', () => {
  assert.equal(tzOffsetMinutes(new Date('2026-11-26T00:00:00Z'), 'Asia/Jakarta'), 420);
  assert.equal(tzOffsetMinutes(new Date('2026-07-01T12:00:00Z'), 'America/New_York'), -240); // DST
  assert.equal(tzOffsetMinutes(new Date('2026-01-15T12:00:00Z'), 'America/New_York'), -300);
});

test('localDateString & localDateToUtc (Jakarta)', () => {
  assert.equal(localDateString(new Date('2026-11-25T18:00:00Z'), 'Asia/Jakarta'), '2026-11-26');
  assert.equal(localDateToUtc('2026-11-26', 'Asia/Jakarta').toISOString(), '2026-11-25T17:00:00.000Z');
  assert.equal(localDateToUtc('2026-07-01', 'America/New_York').toISOString(), '2026-07-01T04:00:00.000Z');
});

test('awal bulan / minggu', () => {
  const now = new Date('2026-11-26T05:00:00Z'); // Kamis, 26 Nov 2026 12:00 WIB
  assert.equal(startOfMonthUtc(now, 'Asia/Jakarta').toISOString(), '2026-10-31T17:00:00.000Z');
  assert.equal(startOfNextMonthUtc(now, 'Asia/Jakarta').toISOString(), '2026-11-30T17:00:00.000Z');
  assert.equal(startOfWeekUtc(now, 'Asia/Jakarta').toISOString(), '2026-11-22T17:00:00.000Z'); // Senin 23 Nov
  // batas bulan menurut zona waktu: 31 Okt 20:00 UTC sudah 1 Nov di Jakarta
  assert.equal(startOfMonthUtc(new Date('2026-10-31T20:00:00Z'), 'Asia/Jakarta').toISOString(), '2026-10-31T17:00:00.000Z');
});

test('aritmetika tanggal kalender', () => {
  assert.equal(addDays('2026-02-27', 3), '2026-03-02');
  assert.equal(daysBetween('2026-01-01', '2026-12-31'), 364);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-01-31', 2), '2026-03-31');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(addMonths('2026-01-15', -1), '2025-12-15');
  assert.throws(() => parseYmd('2026-02-30'), RangeError);
});

import { rangeFor } from './time.ts';

test('rangeFor: filter cepat di zona Jakarta', () => {
  const now = new Date('2026-11-26T05:00:00Z'); // Kamis 26 Nov 2026
  const iso = (r: { from: Date; to: Date }) => [r.from.toISOString(), r.to.toISOString()];
  assert.deepEqual(iso(rangeFor('today', now, 'Asia/Jakarta')), ['2026-11-25T17:00:00.000Z', '2026-11-26T17:00:00.000Z']);
  assert.deepEqual(iso(rangeFor('this_week', now, 'Asia/Jakarta')), ['2026-11-22T17:00:00.000Z', '2026-11-29T17:00:00.000Z']);
  assert.deepEqual(iso(rangeFor('this_month', now, 'Asia/Jakarta')), ['2026-10-31T17:00:00.000Z', '2026-11-30T17:00:00.000Z']);
  assert.deepEqual(iso(rangeFor('last_month', now, 'Asia/Jakarta')), ['2026-09-30T17:00:00.000Z', '2026-10-31T17:00:00.000Z']);
  assert.deepEqual(iso(rangeFor('this_year', now, 'Asia/Jakarta')), ['2025-12-31T17:00:00.000Z', '2026-12-31T17:00:00.000Z']);
});
