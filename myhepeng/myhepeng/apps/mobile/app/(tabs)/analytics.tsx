import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Chip, ErrorText, Loading, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useCategories, useMoney } from '@/lib/hooks';
import { useTheme } from '@/lib/theme';

const RANGES = [['today', 'Today'], ['this_week', 'Week'], ['this_month', 'Month'], ['last_month', 'Last Month'], ['this_year', 'Year']] as const;

function Bars({ rows, color, fmtValue }: { rows: Array<{ label: string; value: number }>; color: string; fmtValue: (v: number) => string }) {
  const { colors } = useTheme();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={{ gap: 8 }}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 3 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T size={13}>{r.label}</T><T size={13} bold>{fmtValue(r.value)}</T></View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line }}><View style={{ height: 8, borderRadius: 4, width: `${(r.value / max) * 100}%`, backgroundColor: color }} /></View>
        </View>
      ))}
    </View>
  );
}

export default function Analytics() {
  const { colors } = useTheme();
  const fmt = useMoney();
  const { data: categories } = useCategories();
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('this_month');
  const bucket = range === 'this_year' ? 'month' : 'day';
  const stats = useQuery({ queryKey: ['statistics', range, bucket], queryFn: () => api.statistics({ range, bucket }) });
  const summary = useQuery({ queryKey: ['dashboard', range], queryFn: () => api.dashboard({ range }) });
  const base = stats.data?.base_currency ?? 'IDR';
  const catName = (id: string | null) => categories?.find((c) => c.id === id)?.name ?? 'Tanpa kategori';

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {RANGES.map(([v, l]) => <Chip key={v} label={l} active={range === v} onPress={() => setRange(v)} />)}
      </ScrollView>
      <ErrorText error={stats.error ?? summary.error} />
      {stats.isLoading || summary.isLoading ? <Loading /> : stats.data && summary.data && (
        <>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Card style={{ flex: 1 }}><T muted size={12}>Income</T><T bold color={colors.accent}>{fmt(summary.data.totals.income_minor, base)}</T></Card>
            <Card style={{ flex: 1 }}><T muted size={12}>Expenses</T><T bold color={colors.danger}>{fmt(summary.data.totals.expense_minor, base)}</T></Card>
          </View>
          <Card style={{ gap: 10 }}>
            <T bold>Category Breakdown</T>
            {stats.data.expense_by_category.length ? <Bars color={colors.danger} fmtValue={(v) => fmt(v, base)} rows={stats.data.expense_by_category.map((x) => ({ label: catName(x.category_id), value: x.total_minor }))} /> : <T muted>Belum ada pengeluaran.</T>}
          </Card>
          <Card style={{ gap: 10 }}>
            <T bold>{bucket === 'day' ? 'Pengeluaran harian' : 'Pengeluaran bulanan'}</T>
            {stats.data.series.some((p) => p.expense_minor > 0) ? <Bars color={colors.accent} fmtValue={(v) => fmt(v, base)} rows={stats.data.series.filter((p) => p.expense_minor > 0).slice(-14).map((p) => ({ label: p.bucket, value: p.expense_minor }))} /> : <T muted>Tidak ada data.</T>}
          </Card>
          <Card style={{ gap: 10 }}>
            <T bold>Wallet Distribution</T>
            {stats.data.wallet_distribution.some((w) => w.balance_base_minor > 0) ? <Bars color="#3b82f6" fmtValue={(v) => fmt(v, base)} rows={stats.data.wallet_distribution.filter((w) => w.balance_base_minor > 0).map((w) => ({ label: w.wallet_name, value: w.balance_base_minor }))} /> : <T muted>Belum ada saldo.</T>}
          </Card>
        </>
      )}
    </ScrollView>
  );
}
