import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateStatus, resolveRate, type StoredRate } from './exchange.ts';
import { convertMinor } from './money.ts';

const now = new Date('2026-11-26T05:00:00Z');
const rate = (base: string, quote: string, r: string, fetchedAt: string, expiresAt: string): StoredRate =>
  ({ baseCurrency: base, quoteCurrency: quote, rate: r, provider: 'test', fetchedAt, expiresAt });

const fresh = (b: string, q: string, r: string) => rate(b, q, r, '2026-11-26T04:30:00Z', '2026-11-26T05:30:00Z');
const expired = (b: string, q: string, r: string) => rate(b, q, r, '2026-11-25T04:30:00Z', '2026-11-25T05:30:00Z');

test('status LIVE vs STALE', () => {
  assert.equal(rateStatus('2026-11-26T05:30:00Z', now), 'LIVE');
  assert.equal(rateStatus('2026-11-26T05:00:00Z', now), 'STALE'); // tepat kedaluwarsa = stale
  assert.equal(rateStatus('2026-11-25T00:00:00Z', now), 'STALE');
});

test('identitas, langsung, kebalikan', () => {
  const rates = [fresh('USD', 'IDR', '16000')];
  assert.equal(resolveRate(rates, 'IDR', 'IDR', now)?.rate, '1');
  const d = resolveRate(rates, 'USD', 'IDR', now);
  assert.equal(d?.path, 'direct');
  assert.equal(d?.rate, '16000');
  const i = resolveRate(rates, 'IDR', 'USD', now);
  assert.equal(i?.path, 'inverse');
  assert.equal(i?.rate, '0.0000625');
  assert.equal(convertMinor(160000000n, 2, 2, i!.rate), 10000n);
});

test('kurs silang lewat USD; STALE jika salah satu kedaluwarsa', () => {
  const rates = [fresh('USD', 'IDR', '16000'), fresh('USD', 'JPY', '160')];
  const x = resolveRate(rates, 'JPY', 'IDR', now);
  assert.equal(x?.path, 'cross');
  assert.equal(x?.rate, '100'); // 16000 / 160
  assert.equal(x?.status, 'LIVE');
  const stale = resolveRate([fresh('USD', 'IDR', '16000'), expired('USD', 'JPY', '160')], 'JPY', 'IDR', now);
  assert.equal(stale?.status, 'STALE');
  assert.equal(stale?.fetchedAt, '2026-11-25T04:30:00Z');
});

test('memakai kurs terbaru; tanpa data -> null', () => {
  const rates = [
    rate('USD', 'IDR', '15900', '2026-11-20T00:00:00Z', '2026-11-20T01:00:00Z'),
    fresh('USD', 'IDR', '16100'),
  ];
  assert.equal(resolveRate(rates, 'USD', 'IDR', now)?.rate, '16100');
  assert.equal(resolveRate([], 'USD', 'IDR', now), null);
  assert.equal(resolveRate([fresh('USD', 'IDR', '16000')], 'EUR', 'IDR', now), null);
});

import { changePercent, crossHistory } from './exchange.ts';

test('crossHistory: nilai terakhir yang diketahui dipakai, mulai setelah kedua deret ada', () => {
  const idr = [{ at: '2026-11-01T00:00:00Z', rate: '16000' }, { at: '2026-11-03T00:00:00Z', rate: '16200' }];
  const jpy = [{ at: '2026-11-02T00:00:00Z', rate: '160' }];
  assert.deepEqual(crossHistory(idr, jpy), [
    { at: '2026-11-02T00:00:00Z', rate: '100' },
    { at: '2026-11-03T00:00:00Z', rate: '101.25' },
  ]);
  assert.deepEqual(crossHistory([], jpy), []);
});

test('changePercent', () => {
  assert.equal(changePercent('16200', '16000'), 1.25);
  assert.equal(changePercent('15840', '16000'), -1);
  assert.equal(changePercent('1', '0'), null);
});
