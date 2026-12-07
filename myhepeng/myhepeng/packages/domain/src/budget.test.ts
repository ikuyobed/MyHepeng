import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetLevel, budgetStatus, currentPeriod, newlyCrossedLevels } from './budget.ts';

test('level anggaran', () => {
  assert.equal(budgetLevel(0n, 1000n), 'ok');
  assert.equal(budgetLevel(499n, 1000n), 'ok');
  assert.equal(budgetLevel(500n, 1000n), 'warn50');
  assert.equal(budgetLevel(800n, 1000n), 'warn80');
  assert.equal(budgetLevel(999n, 1000n), 'warn80');
  assert.equal(budgetLevel(1000n, 1000n), 'reached100');
  assert.equal(budgetLevel(1001n, 1000n), 'exceeded');
  assert.throws(() => budgetLevel(1n, 0n), RangeError);
});

test('status: persen & sisa', () => {
  assert.deepEqual(budgetStatus(250_000n, 1_000_000n), { percent: 25, remainingMinor: 750_000n, level: 'ok' });
  assert.deepEqual(budgetStatus(1_200_000n, 1_000_000n), { percent: 120, remainingMinor: -200_000n, level: 'exceeded' });
  assert.equal(budgetStatus(333n, 1000n).percent, 33.3);
});

test('ambang yang baru terlewati (tidak berulang)', () => {
  assert.deepEqual(newlyCrossedLevels(400n, 600n, 1000n), ['warn50']);
  assert.deepEqual(newlyCrossedLevels(400n, 1100n, 1000n), ['warn50', 'warn80', 'reached100', 'exceeded']);
  assert.deepEqual(newlyCrossedLevels(600n, 700n, 1000n), []);
  assert.deepEqual(newlyCrossedLevels(900n, 100n, 1000n), []); // turun (transaksi dihapus)
});

test('periode bulanan', () => {
  assert.deepEqual(currentPeriod('monthly', '2026-01-01', '2026-11-26'), { start: '2026-11-01', endExclusive: '2026-12-01' });
  assert.deepEqual(currentPeriod('monthly', '2026-01-25', '2026-11-26'), { start: '2026-11-25', endExclusive: '2026-12-25' });
  assert.deepEqual(currentPeriod('monthly', '2026-01-25', '2026-11-24'), { start: '2026-10-25', endExclusive: '2026-11-25' });
  assert.deepEqual(currentPeriod('monthly', '2026-01-31', '2026-02-28'), { start: '2026-02-28', endExclusive: '2026-03-31' });
});

test('periode mingguan & tahunan', () => {
  assert.deepEqual(currentPeriod('weekly', '2026-11-02', '2026-11-26'), { start: '2026-11-23', endExclusive: '2026-11-30' });
  assert.deepEqual(currentPeriod('annual', '2026-03-15', '2027-03-14'), { start: '2026-03-15', endExclusive: '2027-03-15' });
  assert.deepEqual(currentPeriod('annual', '2026-03-15', '2027-03-15'), { start: '2027-03-15', endExclusive: '2028-03-15' });
});

test('di luar masa berlaku -> null', () => {
  assert.equal(currentPeriod('monthly', '2026-12-01', '2026-11-26'), null);
  assert.equal(currentPeriod('monthly', '2026-01-01', '2026-11-26', '2026-10-31'), null);
});
