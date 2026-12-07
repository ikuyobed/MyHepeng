import { Hono } from 'hono';
import {
  expenseByCategory, formatMinorPlain, localDateString, summarizePeriod, toCsv, toLedgerTx, type TransactionRowLike,
} from '../../_shared/domain/index.ts';
import { dashboardQuery, type Transaction } from '../../_shared/shared/index.ts';
import { check, ok, parseQuery } from '../lib/http.ts';
import { getProfile, type AppEnv } from '../lib/context.ts';
import { fetchAllRows, loadCurrencies, resolvePeriod } from '../lib/util.ts';

export const exportsRoute = new Hono<AppEnv>();

const csvResponse = (c: Parameters<typeof ok>[0], name: string, body: string) =>
  c.body(body, 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` });

exportsRoute.get('/exports/transactions', async (c) => {
  const q = parseQuery(c, dashboardQuery);
  const db = c.get('db');
  const profile = await getProfile(c);
  const hasRange = Boolean(q.range || (q.from && q.to));
  const range = hasRange ? resolvePeriod(q, new Date(), profile.timezone) : null;
  const currencies = await loadCurrencies(db);
  const [wallets, categories] = await Promise.all([db.from('wallets').select('id, wallet_name'), db.from('categories').select('id, name')]);
  check(wallets.error);
  check(categories.error);
  const wName = new Map<string, string>((wallets.data ?? []).map((w: { id: string; wallet_name: string }) => [w.id, w.wallet_name]));
  const cName = new Map<string, string>((categories.data ?? []).map((x: { id: string; name: string }) => [x.id, x.name]));

  const rows = await fetchAllRows<Transaction>((a, b) => {
    let query = db.from('transactions').select('*');
    if (range) query = query.gte('transaction_date', range.from.toISOString()).lt('transaction_date', range.to.toISOString());
    return query.order('transaction_date').order('id').range(a, b);
  });
  const fmt = (v: number, cur: string) => formatMinorPlain(v, currencies.get(cur)?.minor_unit ?? 2);
  const table: Array<Array<string | number | null>> = [[
    'id', 'tanggal (zona pengguna)', 'tipe', 'wallet', 'wallet_tujuan', 'kategori', 'jumlah', 'mata_uang',
    'jumlah_tujuan', 'mata_uang_tujuan', `jumlah_${profile.base_currency}`, 'kurs', 'waktu_kurs', 'deskripsi', 'catatan', 'sumber',
  ]];
  for (const t of rows) {
    table.push([
      t.id, localDateString(new Date(t.transaction_date), profile.timezone), t.transaction_type,
      wName.get(t.source_wallet_id) ?? '', t.destination_wallet_id ? wName.get(t.destination_wallet_id) ?? '' : '',
      t.category_id ? cName.get(t.category_id) ?? '' : '', fmt(t.amount_minor, t.currency_code), t.currency_code,
      t.destination_amount_minor === null ? '' : fmt(t.destination_amount_minor, t.destination_currency_code ?? t.currency_code),
      t.destination_currency_code ?? '', fmt(t.base_amount_minor, t.base_currency_code), String(t.exchange_rate),
      t.exchange_rate_timestamp ?? '', t.description, t.notes ?? '', t.source_type,
    ]);
  }
  return csvResponse(c, `myhepeng-transactions-${localDateString(new Date(), profile.timezone)}.csv`, toCsv(table));
});

exportsRoute.get('/exports/reports', async (c) => {
  const q = parseQuery(c, dashboardQuery);
  const db = c.get('db');
  const profile = await getProfile(c);
  const { from, to } = resolvePeriod(q, new Date(), profile.timezone);
  const baseMinor = (await loadCurrencies(db)).get(profile.base_currency)?.minor_unit ?? 2;
  const txRows = await fetchAllRows<TransactionRowLike>((a, b) =>
    db.from('transactions')
      .select('id, transaction_type, source_wallet_id, destination_wallet_id, amount_minor, destination_amount_minor, base_amount_minor, transaction_date, category_id')
      .in('transaction_type', ['income', 'expense']).gte('transaction_date', from.toISOString()).lt('transaction_date', to.toISOString())
      .order('transaction_date').order('id').range(a, b));
  const txs = txRows.map(toLedgerTx);
  const s = summarizePeriod(txs, from, to);
  const cats = await db.from('categories').select('id, name');
  check(cats.error);
  const cName = new Map<string, string>((cats.data ?? []).map((x: { id: string; name: string }) => [x.id, x.name]));
  const table: Array<Array<string | number | bigint | null>> = [
    ['Laporan MyHepeng'], ['Periode (UTC)', from.toISOString(), to.toISOString()], ['Mata uang dasar', profile.base_currency], [],
    ['Ringkasan', `jumlah_${profile.base_currency}`],
    ['Total pemasukan', formatMinorPlain(s.incomeMinor, baseMinor)],
    ['Total pengeluaran', formatMinorPlain(s.expenseMinor, baseMinor)],
    ['Selisih', formatMinorPlain(s.netMinor, baseMinor)], [],
    ['Pengeluaran per kategori', `jumlah_${profile.base_currency}`],
  ];
  for (const r of expenseByCategory(txs, from, to)) {
    table.push([r.categoryId ? cName.get(r.categoryId) ?? 'Tanpa nama' : 'Tanpa kategori', formatMinorPlain(r.totalMinor, baseMinor)]);
  }
  return csvResponse(c, `myhepeng-report-${localDateString(from, profile.timezone)}.csv`, toCsv(table));
});
