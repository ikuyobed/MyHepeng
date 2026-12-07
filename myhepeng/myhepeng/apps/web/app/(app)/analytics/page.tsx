'use client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '@/components/Header';
import { RangeFilter, type RangeState } from '@/components/RangeFilter';
import { Card, Empty, ErrorBox, Loading } from '@/components/ui';
import { useApi } from '@/lib/api';
import { toMajor } from '@/lib/format';
import { rangeToQuery } from '@/lib/range';
import { useCategories, useCurrencies, useMe } from '@/lib/hooks';

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#ec4899', '#64748b'];
const tip = { background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 };
const compact = (v: number) => new Intl.NumberFormat('id-ID', { notation: 'compact' }).format(v);

export default function AnalyticsPage() {
  const api = useApi();
  const { data: me } = useMe();
  const { data: currencies } = useCurrencies();
  const { data: categories } = useCategories();
  const [range, setRange] = useState<RangeState>({ range: 'this_month', from: '', to: '' });
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';
  const q = rangeToQuery(range, tz);
  const bucket = range.range === 'this_year' ? 'month' : 'day';
  const stats = useQuery({ queryKey: ['statistics', q, bucket], queryFn: () => api.statistics({ ...q!, bucket }), enabled: q !== null });

  const base = stats.data?.base_currency ?? 'IDR';
  const mu = currencies?.find((c) => c.code === base)?.minor_unit ?? 2;
  const m = (v: number) => toMajor(v, mu);
  const catName = (id: string | null) => categories?.find((c) => c.id === id)?.name ?? 'Tanpa kategori';
  const series = (stats.data?.series ?? []).map((p) => ({ label: bucket === 'day' ? p.bucket.slice(5) : p.bucket, Income: m(p.income_minor), Expenses: m(p.expense_minor) }));

  return (
    <>
      <PageHeader title="Analytics" subtitle={`Dalam ${base}; transfer & penyesuaian saldo tidak dihitung`} actions={<RangeFilter value={range} onChange={setRange} />} />
      {q === null && <Empty>Pilih tanggal awal dan akhir yang valid.</Empty>}
      <ErrorBox error={stats.error} />
      {stats.isLoading ? <Loading /> : stats.data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 font-semibold">Income vs Expenses</h2>
            {series.length ? <div className="h-64"><ResponsiveContainer><BarChart data={series}><CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" /><XAxis dataKey="label" stroke="rgb(var(--muted))" fontSize={11} /><YAxis stroke="rgb(var(--muted))" fontSize={11} width={48} tickFormatter={compact} /><Tooltip contentStyle={tip} /><Legend /><Bar dataKey="Income" fill="#10b981" radius={[4, 4, 0, 0]} /><Bar dataKey="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div> : <Empty>Tidak ada data.</Empty>}
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">Spending Trend</h2>
            {series.length ? <div className="h-64"><ResponsiveContainer><LineChart data={series}><CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" /><XAxis dataKey="label" stroke="rgb(var(--muted))" fontSize={11} /><YAxis stroke="rgb(var(--muted))" fontSize={11} width={48} tickFormatter={compact} /><Tooltip contentStyle={tip} /><Line type="monotone" dataKey="Expenses" stroke="#ef4444" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div> : <Empty>Tidak ada data.</Empty>}
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">Category Breakdown</h2>
            {stats.data.expense_by_category.length ? <div className="h-64"><ResponsiveContainer><PieChart><Pie data={stats.data.expense_by_category.map((x) => ({ name: catName(x.category_id), value: m(x.total_minor) }))} dataKey="value" nameKey="name" innerRadius={45} outerRadius={85}>{stats.data.expense_by_category.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip contentStyle={tip} /><Legend /></PieChart></ResponsiveContainer></div> : <Empty>Belum ada pengeluaran.</Empty>}
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">Wallet Distribution</h2>
            {stats.data.wallet_distribution.some((w) => w.balance_base_minor > 0) ? <div className="h-64"><ResponsiveContainer><PieChart><Pie data={stats.data.wallet_distribution.filter((w) => w.balance_base_minor > 0).map((w) => ({ name: w.wallet_name, value: m(w.balance_base_minor) }))} dataKey="value" nameKey="name" outerRadius={85}>{stats.data.wallet_distribution.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip contentStyle={tip} /><Legend /></PieChart></ResponsiveContainer></div> : <Empty>Belum ada saldo.</Empty>}
          </Card>
          <Card className="lg:col-span-2">
            <h2 className="mb-3 font-semibold">Currency Distribution (nilai dalam {base})</h2>
            {stats.data.currency_distribution.length ? <div className="h-52"><ResponsiveContainer><BarChart data={stats.data.currency_distribution.map((c) => ({ name: c.currency_code, Value: m(c.balance_base_minor) }))}><CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" /><XAxis dataKey="name" stroke="rgb(var(--muted))" fontSize={11} /><YAxis stroke="rgb(var(--muted))" fontSize={11} width={48} tickFormatter={compact} /><Tooltip contentStyle={tip} /><Bar dataKey="Value" fill="#3b82f6" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div> : <Empty>Belum ada data.</Empty>}
          </Card>
        </div>
      )}
    </>
  );
}
