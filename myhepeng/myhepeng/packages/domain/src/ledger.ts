import { toMinor, type MinorLike } from './money.ts';
import { addDays, addMonths, localDateString } from './time.ts';

export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment';
const TYPES: readonly string[] = ['income', 'expense', 'transfer', 'adjustment'];

export interface LedgerTx {
  id: string;
  type: TransactionType;
  sourceWalletId: string;
  destinationWalletId: string | null;
  amountMinor: bigint;
  destinationAmountMinor: bigint | null;
  baseAmountMinor: bigint;
  transactionDate: string; // ISO 8601
  categoryId: string | null;
}

/** Bentuk baris `transactions` dari API/DB (snake_case). */
export interface TransactionRowLike {
  id: string;
  transaction_type: string;
  source_wallet_id: string;
  destination_wallet_id: string | null;
  amount_minor: MinorLike;
  destination_amount_minor: MinorLike | null;
  base_amount_minor: MinorLike;
  transaction_date: string;
  category_id: string | null;
}

export function toLedgerTx(row: TransactionRowLike): LedgerTx {
  if (!TYPES.includes(row.transaction_type)) {
    throw new RangeError(`unknown transaction type: ${row.transaction_type}`);
  }
  return {
    id: row.id,
    type: row.transaction_type as TransactionType,
    sourceWalletId: row.source_wallet_id,
    destinationWalletId: row.destination_wallet_id,
    amountMinor: toMinor(row.amount_minor),
    destinationAmountMinor: row.destination_amount_minor === null ? null : toMinor(row.destination_amount_minor),
    baseAmountMinor: toMinor(row.base_amount_minor),
    transactionDate: row.transaction_date,
    categoryId: row.category_id,
  };
}

/**
 * Perubahan saldo satu wallet akibat satu transaksi. Identik dengan view SQL `wallet_balances`:
 * income +, expense −, adjustment bertanda, transfer: − di sumber, + (destination_amount) di tujuan.
 */
export function walletDelta(tx: LedgerTx, walletId: string): bigint {
  let delta = 0n;
  if (tx.sourceWalletId === walletId) {
    delta += tx.type === 'income' || tx.type === 'adjustment' ? tx.amountMinor : -tx.amountMinor;
  }
  if (tx.destinationWalletId === walletId && tx.destinationAmountMinor !== null) {
    delta += tx.destinationAmountMinor;
  }
  return delta;
}

export function computeBalance(openingMinor: bigint, txs: readonly LedgerTx[], walletId: string): bigint {
  return txs.reduce((sum, tx) => sum + walletDelta(tx, walletId), openingMinor);
}

const inRange = (iso: string, from: Date, to: Date): boolean => {
  const t = Date.parse(iso);
  return t >= from.getTime() && t < to.getTime();
};

export interface PeriodSummary {
  incomeMinor: bigint;
  expenseMinor: bigint;
  netMinor: bigint;
  count: number;
}

/** Pemasukan/pengeluaran dalam mata uang dasar. Transfer dan adjustment TIDAK dihitung. `to` eksklusif. */
export function summarizePeriod(txs: readonly LedgerTx[], from: Date, to: Date): PeriodSummary {
  let income = 0n;
  let expense = 0n;
  let count = 0;
  for (const tx of txs) {
    if ((tx.type !== 'income' && tx.type !== 'expense') || !inRange(tx.transactionDate, from, to)) continue;
    count++;
    if (tx.type === 'income') income += tx.baseAmountMinor;
    else expense += tx.baseAmountMinor;
  }
  return { incomeMinor: income, expenseMinor: expense, netMinor: income - expense, count };
}

export interface CategoryTotal {
  categoryId: string | null;
  totalMinor: bigint;
}

export function expenseByCategory(txs: readonly LedgerTx[], from: Date, to: Date): CategoryTotal[] {
  const totals = new Map<string | null, bigint>();
  for (const tx of txs) {
    if (tx.type !== 'expense' || !inRange(tx.transactionDate, from, to)) continue;
    totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0n) + tx.baseAmountMinor);
  }
  return [...totals.entries()]
    .map(([categoryId, totalMinor]) => ({ categoryId, totalMinor }))
    .sort((a, b) => (a.totalMinor === b.totalMinor ? 0 : a.totalMinor < b.totalMinor ? 1 : -1));
}

export interface SeriesPoint {
  bucket: string; // "YYYY-MM-DD" (day) atau "YYYY-MM" (month), zona waktu pengguna
  incomeMinor: bigint;
  expenseMinor: bigint;
}

/** Deret waktu pemasukan/pengeluaran; bucket kosong tetap muncul (nol) agar grafik kontinu. `to` eksklusif. */
export function timeSeries(
  txs: readonly LedgerTx[],
  from: Date,
  to: Date,
  bucket: 'day' | 'month',
  timeZone: string,
): SeriesPoint[] {
  if (to.getTime() <= from.getTime()) return [];
  const startYmd = localDateString(from, timeZone);
  const endYmd = localDateString(new Date(to.getTime() - 1), timeZone);
  const keys: string[] = [];
  if (bucket === 'day') {
    for (let d = startYmd; d <= endYmd && keys.length < 3700; d = addDays(d, 1)) keys.push(d);
  } else {
    let cur = `${startYmd.slice(0, 7)}-01`;
    while (cur.slice(0, 7) <= endYmd.slice(0, 7) && keys.length < 1200) {
      keys.push(cur.slice(0, 7));
      cur = addMonths(cur, 1);
    }
  }
  const points = new Map<string, SeriesPoint>(
    keys.map((k) => [k, { bucket: k, incomeMinor: 0n, expenseMinor: 0n }]),
  );
  for (const tx of txs) {
    if ((tx.type !== 'income' && tx.type !== 'expense') || !inRange(tx.transactionDate, from, to)) continue;
    const ymd = localDateString(new Date(tx.transactionDate), timeZone);
    const point = points.get(bucket === 'day' ? ymd : ymd.slice(0, 7));
    if (!point) continue;
    if (tx.type === 'income') point.incomeMinor += tx.baseAmountMinor;
    else point.expenseMinor += tx.baseAmountMinor;
  }
  return keys.map((k) => points.get(k)!);
}
