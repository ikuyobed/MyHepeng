import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProviderError, numberToDecimal, parseFrankfurter } from './rate-provider.ts';

test('numberToDecimal: tanpa notasi eksponen', () => {
  assert.equal(numberToDecimal(16234.56), '16234.56');
  assert.equal(numberToDecimal(100), '100');
  assert.equal(numberToDecimal(0.0000625), '0.0000625');
  assert.equal(numberToDecimal(1e-7), '0.0000001');
  assert.equal(numberToDecimal(0.857142857142857), '0.857142857143'); // dibulatkan ke 12 digit
  assert.equal(numberToDecimal(16234.559999999999), '16234.56');
  assert.throws(() => numberToDecimal(1e-13), ProviderError);
  assert.throws(() => numberToDecimal(0), ProviderError);
  assert.throws(() => numberToDecimal(NaN), ProviderError);
});

test('parseFrankfurter: array v2 (quote/target) dan objek v1', () => {
  const v2 = [
    { date: '2026-11-26', base: 'USD', quote: 'IDR', rate: 16234.5 },
    { date: '2026-11-26', base: 'USD', quote: 'EUR', rate: 0.857 },
  ];
  assert.deepEqual(parseFrankfurter(v2, 'USD', ['IDR', 'EUR']), { IDR: '16234.5', EUR: '0.857' });
  assert.deepEqual(parseFrankfurter([{ base: 'USD', target: 'idr', rate: '16000' }], 'USD', ['IDR']), { IDR: '16000' });
  assert.deepEqual(parseFrankfurter({ amount: 1, base: 'USD', rates: { IDR: 16000, JPY: 155.2 } }, 'USD', ['IDR', 'JPY']), { IDR: '16000', JPY: '155.2' });
});

test('parseFrankfurter: gagal keras bila kurs hilang / bentuk tak dikenal / base salah', () => {
  assert.throws(() => parseFrankfurter([{ base: 'USD', quote: 'IDR', rate: 1 }], 'USD', ['IDR', 'EUR']), /EUR/);
  assert.throws(() => parseFrankfurter({ foo: 1 }, 'USD', ['IDR']), ProviderError);
  assert.throws(() => parseFrankfurter(null, 'USD', ['IDR']), ProviderError);
  assert.throws(() => parseFrankfurter([{ base: 'EUR', quote: 'IDR', rate: 17000 }], 'USD', ['IDR']), ProviderError);
});
