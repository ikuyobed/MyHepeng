import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBalance, expenseByCategory, summarizePeriod, timeSeries, toLedgerTx, walletDelta,
  type LedgerTx, type TransactionRowLike,
} from './ledger.ts';

const row = (o: Partial<TransactionRowLike> & Pick<TransactionRowLike, 'id' | 'transaction_type'>): TransactionRowLike => ({
  source_wallet_id: 'bca',
  destination_wallet_id: null,
  amount_minor: 0,
  destination_amount_minor: null,
  base_amount_minor: 0,
  transaction_date: '2026-11-10T03:00:00Z',
  category_id: null,
  ...o,
});

const txs: LedgerTx[] = [
  row({ id: '1', transaction_type: 'income', amount_minor: 1_000_000_00, base_amount_minor: 1_000_000_00, category_id: 'salary' }),
  row({ id: '2', transaction_type: 'expense', amount_minor: 250_000_00, base_amount_minor: 250_000_00, category_id: 'food' }),
  row({ id: '3', transaction_type: 'expense', amount_minor: 50_000_00, base_amount_minor: 50_000_00, category_id: 'food', transaction_date: '2026-11-11T03:00:00Z' }),
  row({ id: '4', transaction_type: 'expense', amount_minor: 100_000_00, base_amount_minor: 100_000_00, category_id: 'bills' }),
  // transfer BCA → GoPay (Rp 300.000) — bukan pemasukan/pengeluaran
  row({ id: '5', transaction_type: 'transfer', destination_wallet_id: 'gopay', amount_minor: 300_000_00, destination_amount_minor: 300_000_00, base_amount_minor: 300_000_00 }),
  // adjustment −Rp 1.000 (selisih hasil rekonsiliasi) — bukan pengeluaran
  row({ id: '6', transaction_type: 'adjustment', amount_minor: -1_000_00, base_amount_minor: -1_000_00 }),
  // pemasukan di luar rentang
  row({ id: '7', transaction_type: 'income', amount_minor: 9_999_00, base_amount_minor: 9_999_00, transaction_date: '2026-10-01T03:00:00Z' }),
].map(toLedgerTx);

test('saldo wallet: saldo awal + transaksi, transfer memengaruhi dua wallet', () => {
  // BCA: 500.000 + 1.000.000 − 250.000 − 50.000 − 100.000 − 300.000 − 1.000 + 9.999 = 808.999
  assert.equal(computeBalance(500_000_00n, txs, 'bca'), 808_999_00n);
  assert.equal(computeBalance(0n, txs, 'gopay'), 300_000_00n);
  assert.equal(computeBalance(123n, [], 'bca'), 123n);
});

test('transfer lintas mata uang memakai destination_amount', () => {
  const t = toLedgerTx(row({
    id: 'x', transaction_type: 'transfer', source_wallet_id: 'usd', destination_wallet_id: 'idr',
    amount_minor: 100_00, destination_amount_minor: 1_600_000_00, base_amount_minor: 1_600_000_00,
  }));
  assert.equal(walletDelta(t, 'usd'), -100_00n);
  assert.equal(walletDelta(t, 'idr'), 1_600_000_00n);
  assert.equal(walletDelta(t, 'other'), 0n);
});

test('ringkasan periode mengabaikan transfer & adjustment, `to` eksklusif', () => {
  const s = summarizePeriod(txs, new Date('2026-11-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z'));
  assert.equal(s.incomeMinor, 1_000_000_00n);
  assert.equal(s.expenseMinor, 400_000_00n);
  assert.equal(s.netMinor, 600_000_00n);
  assert.equal(s.count, 4);
  const edge = summarizePeriod(txs, new Date('2026-11-10T03:00:00Z'), new Date('2026-11-11T03:00:00Z'));
  assert.equal(edge.count, 3); // baris tepat di batas `to` tidak ikut
});

test('pengeluaran per kategori, urut terbesar', () => {
  const r = expenseByCategory(txs, new Date('2026-11-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z'));
  assert.deepEqual(r.map((x) => [x.categoryId, x.totalMinor]), [['food', 300_000_00n], ['bills', 100_000_00n]]);
});

test('deret waktu harian mengisi hari kosong (zona Jakarta)', () => {
  const from = new Date('2026-11-09T17:00:00Z'); // 10 Nov 00:00 WIB
  const to = new Date('2026-11-12T17:00:00Z'); // 13 Nov 00:00 WIB
  const s = timeSeries(txs, from, to, 'day', 'Asia/Jakarta');
  assert.deepEqual(s.map((p) => p.bucket), ['2026-11-10', '2026-11-11', '2026-11-12']);
  assert.equal(s[0]!.incomeMinor, 1_000_000_00n);
  assert.equal(s[0]!.expenseMinor, 350_000_00n);
  assert.equal(s[1]!.expenseMinor, 50_000_00n);
  assert.equal(s[2]!.expenseMinor, 0n);
  const m = timeSeries(txs, new Date('2026-09-30T17:00:00Z'), new Date('2026-11-30T17:00:00Z'), 'month', 'Asia/Jakarta');
  assert.deepEqual(m.map((p) => p.bucket), ['2026-10', '2026-11']);
  assert.equal(m[0]!.incomeMinor, 9_999_00n);
  assert.deepEqual(timeSeries(txs, to, from, 'day', 'Asia/Jakarta'), []);
});

test('toLedgerTx menolak tipe tidak dikenal', () => {
  assert.throws(() => toLedgerTx(row({ id: 'z', transaction_type: 'refund' })), RangeError);
});
