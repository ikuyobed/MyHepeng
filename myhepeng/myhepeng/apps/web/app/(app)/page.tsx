'use client';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '@/components/Header';
import { Card, Empty, ErrorBox, Loading, StatusBadge } from '@/components/ui';
import { useApi } from '@/lib/api';
import { formatDateTime, toMajor } from '@/lib/format';
import { useCategories, useCurrencies, useMoney } from '@/lib/hooks';

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#ec4899', '#64748b'];

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <Card>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${tone === 'good' ? 'text-accent' : tone === 'bad' ? 'text-danger' : ''}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export default function OverviewPage() {
  const api = useApi();
  const fmt = useMoney();
  const { data: currencies } = useCurrencies();
  const { data: categories } = useCategories();
  const dash = useQuery({ queryKey: ['dashboard', 'this_month'], queryFn: () => api.dashboard({ range: 'this_month' }) });
  const stats = useQuery({ queryKey: ['statistics', 'this_month', 'day'], queryFn: () => api.statistics({ range: 'this_month', bucket: 'day' }) });

  if (dash.isLoading) return <Loading />;
  if (dash.error || !dash.data) return <ErrorBox error={dash.error} />;
  const d = dash.data;
  const base = d.base_currency;
  const minorUnit = currencies?.find((c) => c.code === base)?.minor_unit ?? 2;
  const catName = (id: string | null) => categories?.find((c) => c.id === id)?.name ?? 'Tanpa kategori';
  const walletName = (id: string) => d.wallets.find((w) => w.id === id)?.wallet_name ?? 'Wallet';

  return (
    <>
      <PageHeader title="Overview" subtitle="Ringkasan bulan ini" actions={d.rate_status && <StatusBadge status={d.rate_status} />} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Total Balance" value={fmt(d.totals.total_balance_minor, base)} hint={d.totals.balance_complete ? undefined : 'Belum lengkap: ada wallet tanpa kurs'} />
        <Stat label="Available Balance" value={fmt(d.totals.available_balance_minor, base)} />
        <Stat label="Total Income" value={fmt(d.totals.income_minor, base)} tone="good" />
        <Stat label="Total Expenses" value={fmt(d.totals.expense_minor, base)} tone="bad" />
        <Stat label="Financial Savings" value={fmt(d.totals.savings_minor, base)} hint="Pemasukan − pengeluaran bulan ini" tone={d.totals.savings_minor >= 0 ? 'good' : 'bad'} />
        <Stat
          label="Monthly Budget"
          value={d.budget ? fmt(d.budget.remaining_minor, base) : '—'}
          hint={d.budget ? `${d.budget.percent}% terpakai dari ${fmt(d.budget.amount_minor, base)}` : 'Belum ada anggaran total'}
          tone={d.budget && d.budget.level === 'exceeded' ? 'bad' : undefined}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Income vs Expenses (harian)</h2>
          {stats.data && stats.data.series.length ? (
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={stats.data.series.map((p) => ({ day: p.bucket.slice(8), Income: toMajor(p.income_minor, minorUnit), Expenses: toMajor(p.expense_minor, minorUnit) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                  <XAxis dataKey="day" stroke="rgb(var(--muted))" fontSize={11} />
                  <YAxis stroke="rgb(var(--muted))" fontSize={11} width={48} tickFormatter={(v: number) => new Intl.NumberFormat('id-ID', { notation: 'compact' }).format(v)} />
                  <Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 }} />
                  <Legend />
                  <Bar dataKey="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty>Belum ada transaksi bulan ini.</Empty>}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Expense Categories</h2>
          {d.expense_by_category.length ? (
            <div className="h-64">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={d.expense_by_category.map((x) => ({ name: catName(x.category_id), value: toMajor(x.total_minor, minorUnit) }))} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80}>
                    {d.expense_by_category.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 }} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty>Belum ada pengeluaran.</Empty>}
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Wallets</h2>
          {d.wallets.length === 0 ? <Empty>Belum ada wallet. Tambahkan di menu Wallets.</Empty> : (
            <ul className="divide-y divide-line">
              {d.wallets.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{w.wallet_name}</p>
                    <p className="text-xs text-muted">{w.currency_code} · {w.last_synced_at ? `sinkron ${formatDateTime(w.last_synced_at, d.timezone)}` : 'belum pernah sinkron'}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="font-semibold">{fmt(w.current_balance_minor, w.currency_code)}</span>
                    <StatusBadge status={w.connection_status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Recent Transactions</h2>
          {d.recent_transactions.length === 0 ? <Empty>Belum ada transaksi.</Empty> : (
            <ul className="divide-y divide-line">
              {d.recent_transactions.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.description || (t.transaction_type === 'transfer' ? 'Transfer' : catName(t.category_id))}</p>
                    <p className="truncate text-xs text-muted">{walletName(t.source_wallet_id)} · {t.transaction_type === 'transfer' ? 'Transfer' : catName(t.category_id)} · {formatDateTime(t.transaction_date, d.timezone)}</p>
                  </div>
                  <span className={`shrink-0 font-semibold ${t.transaction_type === 'income' ? 'text-accent' : t.transaction_type === 'expense' ? 'text-danger' : ''}`}>
                    {t.transaction_type === 'income' ? '+' : t.transaction_type === 'expense' ? '−' : ''}{fmt(Math.abs(t.amount_minor), t.currency_code)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </>
  );
}
