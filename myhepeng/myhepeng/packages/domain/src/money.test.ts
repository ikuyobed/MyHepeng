import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MoneyError, convertMinor, divRound, divideDecimals, formatMinorPlain, formatMoney,
  invertRate, parseDecimal, parseMajorToMinor, toMinor,
} from './money.ts';

test('divRound: half away from zero', () => {
  assert.equal(divRound(5n, 2n), 3n);
  assert.equal(divRound(-5n, 2n), -3n);
  assert.equal(divRound(4n, 3n), 1n);
  assert.equal(divRound(-4n, 3n), -1n);
  assert.equal(divRound(0n, 7n), 0n);
  assert.equal(divRound(1n, 2n), 1n);
  assert.equal(divRound(-1n, 2n), -1n);
  assert.throws(() => divRound(1n, 0n), MoneyError);
});

test('parseDecimal / parseMajorToMinor', () => {
  assert.deepEqual(parseDecimal('-12.340'), { value: -12340n, scale: 3 });
  assert.equal(parseMajorToMinor('1600000', 2), 160000000n);
  assert.equal(parseMajorToMinor('1600000.5', 2), 160000050n);
  assert.equal(parseMajorToMinor('100.00', 2), 10000n);
  assert.equal(parseMajorToMinor('500.000', 0), 500n); // nol berlebih boleh
  assert.equal(parseMajorToMinor('-0.05', 2), -5n);
  assert.throws(() => parseMajorToMinor('1.005', 2), MoneyError); // tidak membulatkan diam-diam
  assert.throws(() => parseMajorToMinor('abc', 2), MoneyError);
  assert.throws(() => parseMajorToMinor('1,5', 2), MoneyError);
});

test('toMinor guards unsafe numbers', () => {
  assert.equal(toMinor(10), 10n);
  assert.equal(toMinor('-10'), -10n);
  assert.throws(() => toMinor(1.5), MoneyError);
  assert.throws(() => toMinor(2 ** 60), MoneyError);
  assert.throws(() => toMinor('1.5'), MoneyError);
});

test('formatMinorPlain', () => {
  assert.equal(formatMinorPlain(160000000n, 2), '1600000.00');
  assert.equal(formatMinorPlain(-5n, 2), '-0.05');
  assert.equal(formatMinorPlain(500n, 0), '500');
  assert.equal(formatMinorPlain(0n, 2), '0.00');
});

test('formatMoney', () => {
  const idr = { symbol: 'Rp', minorUnit: 2 };
  const usd = { symbol: '$', minorUnit: 2 };
  assert.equal(formatMoney(160000000n, idr, { hideZeroFraction: true }), 'Rp1.600.000');
  assert.equal(formatMoney(160000050n, idr, { hideZeroFraction: true }), 'Rp1.600.000,50');
  assert.equal(formatMoney(10000n, usd, { locale: 'en-US' }), '$100.00');
  assert.equal(formatMoney(-123456789n, usd, { locale: 'en-US' }), '-$1,234,567.89');
  assert.equal(formatMoney(5n, usd, { locale: 'en-US', showPlus: true }), '+$0.05');
  assert.equal(formatMoney(999n, { symbol: '¥', minorUnit: 0 }, { locale: 'en-US' }), '¥999');
  assert.equal(formatMoney(0n, idr), 'Rp0,00');
});

test('convertMinor USD→IDR (contoh: USD 100 pada kurs 16000.5)', () => {
  // 100.00 USD * 16000.5 = 1.600.050 IDR -> 160005000 minor (IDR minor unit 2)
  assert.equal(convertMinor(10000n, 2, 2, '16000.5'), 160005000n);
  // IDR → USD via kebalikan: Rp1.600.000 @ 0.0000625 = $100.00
  assert.equal(convertMinor(160000000n, 2, 2, '0.0000625'), 10000n);
});

test('convertMinor lintas minor unit & pembulatan', () => {
  // JPY (0) → IDR (2): ¥1000 @ 105.123 = 105123.00 IDR
  assert.equal(convertMinor(1000n, 0, 2, '105.123'), 10512300n);
  // IDR (2) → JPY (0): Rp10.000,00 @ 0.00951 = 95.1 → 95
  assert.equal(convertMinor(1000000n, 2, 0, '0.00951'), 95n);
  // half away from zero, positif dan negatif
  assert.equal(convertMinor(1n, 0, 0, '0.5'), 1n);
  assert.equal(convertMinor(-1n, 0, 0, '0.5'), -1n);
  assert.equal(convertMinor(3n, 0, 0, '0.5'), 2n);
  assert.throws(() => convertMinor(1n, 2, 2, '0'), MoneyError);
  assert.throws(() => convertMinor(1n, 2, 2, '-1'), MoneyError);
});

test('divideDecimals / invertRate', () => {
  assert.equal(invertRate('16000'), '0.0000625');
  assert.equal(invertRate('4'), '0.25');
  assert.equal(divideDecimals('1', '3'), '0.333333333333');
  assert.equal(divideDecimals('2', '3'), '0.666666666667');
  assert.equal(divideDecimals('15000', '0.9'), '16666.666666666667');
  assert.throws(() => invertRate('0'), MoneyError);
});
