import { Hono } from 'hono';
import {
  convertMinor, expenseByCategory, resolveRate, summarizePeriod, timeSeries, toLedgerTx,
  type StoredRate, type TransactionRowLike,
} from '../../_shared/domain/index.ts';
import { dashboardQuery, type BudgetUsage, type DashboardData, type RateStatus, type StatisticsData, type Budget, type WalletOverview } from '../../_shared/shared/index.ts';
import { check, ok, parseQuery } from '../lib/http.ts';
import { getProfile, type AppEnv, type Ctx } from '../lib/context.ts';
import { computeUsage } from '../lib/budgets.ts';
import { fetchAllRows, loadRatesFor, minorUnitOf, resolvePeriod, safeNumber } from '../lib/util.ts';

export const dashboard = new Hono<AppEnv>();

const TX_COLUMNS = 'id, transaction_type, source_wallet_id, destination_wallet_id, amount_minor, destination_amount_minor, base_amount_minor, transaction_date, category_id';

async function loadPeriodRows(c: Ctx, from: Date, to: Date): Promise<TransactionRowLike[]> {
  const db = c.get('db');
  return fetchAllRows<TransactionRowLike>((a, b) =>
    db.from('transactions').select(TX_COLUMNS).in('transaction_type', ['income', 'expense'])
      .gte('transaction_date', from.toISOString()).lt('transaction_date', to.toISOString())
      .order('transaction_date').order('id').range(a, b));
}

/** Saldo tiap wallet aktif dalam mata uang dasar; null bila kurs tidak tersedia. */
async function walletBaseBalances(c: Ctx, wallets: WalletOverview[], base: string) {
  const db = c.get('db');
  let rates: StoredRate[] = [];
  if (wallets.some((w) => w.currency_code !== base)) rates = (await loadRatesFor()).rates;
  const now = new Date();
  const baseMinor = await minorUnitOf(db, base);
  let worst: RateStatus | null = null;
  const rows = await Promise.all(wallets.map(async (w) => {
    if (w.currency_code === base) return { ...w, balance_base_minor: w.current_balance_minor };
    const r = resolveRate(rates, w.currency_code, base, now);
    if (!r) return { ...w, balance_base_minor: null };
    if (r.status === 'STALE') worst = 'STALE';
    else worst ??= 'LIVE';
    const converted = convertMinor(BigInt(w.current_balance_minor), await minorUnitOf(db, w.currency_code), baseMinor, r.rate);
    return { ...w, balance_base_minor: safeNumber(converted) };
  }));
  return { rows, rateStatus: worst as RateStatus | null };
}

dashboard.get('/dashboard', async (c) => {
  const q = parseQuery(c, dashboardQuery);
  const db = c.get('db');
  const profile = await getProfile(c);
  const now = new Date();
  const { from, to } = resolvePeriod(q, now, profile.timezone);

  const walletsRes = await db.from('wallet_overview').select('*').eq('is_active', true).order('wallet_name');
  check(walletsRes.error);
  const { rows: wallets, rateStatus } = await walletBaseBalances(c, (walletsRes.data ?? []) as WalletOverview[], profile.base_currency);

  const periodTx = (await loadPeriodRows(c, from, to)).map(toLedgerTx);
  const summary = summarizePeriod(periodTx, from, to);

  const recent = await db.from('transactions').select('*').order('transaction_date', { ascending: false }).order('id', { ascending: false }).limit(10);
  check(recent.error);

  const budgets = await db.from('budgets').select('*').eq('is_archived', false).is('category_id', null).order('created_at').limit(1);
  check(budgets.error);
  const first = (budgets.data as Budget[] | null)?.[0];
  const budget: BudgetUsage | null = first ? await computeUsage(db, first, profile.timezone, now) : null;

  const total = wallets.reduce((s, w) => s + BigInt(w.balance_base_minor ?? 0), 0n);
  const data: DashboardData = {
    base_currency: profile.base_currency,
    timezone: profile.timezone,
    period: { from: from.toISOString(), to: to.toISOString() },
    totals: {
      total_balance_minor: safeNumber(total),
      balance_complete: wallets.every((w) => w.balance_base_minor !== null),
      available_balance_minor: safeNumber(total),
      income_minor: safeNumber(summary.incomeMinor),
      expense_minor: safeNumber(summary.expenseMinor),
      savings_minor: safeNumber(summary.netMinor),
    },
    budget,
    wallets,
    recent_transactions: (recent.data ?? []) as DashboardData['recent_transactions'],
    expense_by_category: expenseByCategory(periodTx, from, to).map((x) => ({ category_id: x.categoryId, total_minor: safeNumber(x.totalMinor) })),
    rate_status: rateStatus,
  };
  return ok(c, data);
});

dashboard.get('/dashboard/summary', async (c) => {
  const q = parseQuery(c, dashboardQuery);
  const profile = await getProfile(c);
  const { from, to } = resolvePeriod(q, new Date(), profile.timezone);
  const s = summarizePeriod((await loadPeriodRows(c, from, to)).map(toLedgerTx), from, to);
  return ok(c, {
    base_currency: profile.base_currency,
    period: { from: from.toISOString(), to: to.toISOString() },
    income_minor: safeNumber(s.incomeMinor),
    expense_minor: safeNumber(s.expenseMinor),
    net_minor: safeNumber(s.netMinor),
    transaction_count: s.count,
  });
});

dashboard.get('/dashboard/statistics', async (c) => {
  const q = parseQuery(c, dashboardQuery);
  const db = c.get('db');
  const profile = await getProfile(c);
  const { from, to } = resolvePeriod(q, new Date(), profile.timezone);
  const txs = (await loadPeriodRows(c, from, to)).map(toLedgerTx);

  const walletsRes = await db.from('wallet_overview').select('*').eq('is_active', true);
  check(walletsRes.error);
  const { rows: wallets } = await walletBaseBalances(c, (walletsRes.data ?? []) as WalletOverview[], profile.base_currency);
  const byCurrency = new Map<string, bigint>();
  for (const w of wallets) {
    if (w.balance_base_minor === null) continue;
    byCurrency.set(w.currency_code, (byCurrency.get(w.currency_code) ?? 0n) + BigInt(w.balance_base_minor));
  }
  const data: StatisticsData = {
    base_currency: profile.base_currency,
    period: { from: from.toISOString(), to: to.toISOString() },
    bucket: q.bucket,
    series: timeSeries(txs, from, to, q.bucket, profile.timezone).map((p) => ({
      bucket: p.bucket, income_minor: safeNumber(p.incomeMinor), expense_minor: safeNumber(p.expenseMinor),
    })),
    expense_by_category: expenseByCategory(txs, from, to).map((x) => ({ category_id: x.categoryId, total_minor: safeNumber(x.totalMinor) })),
    wallet_distribution: wallets
      .filter((w) => w.balance_base_minor !== null)
      .map((w) => ({ wallet_id: w.id, wallet_name: w.wallet_name, balance_base_minor: w.balance_base_minor as number })),
    currency_distribution: [...byCurrency.entries()].map(([currency_code, v]) => ({ currency_code, balance_base_minor: safeNumber(v) })),
  };
  return ok(c, data);
});
