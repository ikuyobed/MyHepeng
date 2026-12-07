import { useQuery } from '@tanstack/react-query';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Badge, Card, ErrorText, Loading, T, connLabel, connTone } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useCategories, useMoney } from '@/lib/hooks';
import { useTheme } from '@/lib/theme';

export default function Home() {
  const { colors } = useTheme();
  const fmt = useMoney();
  const { data: categories } = useCategories();
  const dash = useQuery({ queryKey: ['dashboard', 'this_month'], queryFn: () => api.dashboard({ range: 'this_month' }) });
  if (dash.isLoading) return <Loading />;
  if (!dash.data) return <View style={{ padding: 16 }}><ErrorText error={dash.error} /></View>;
  const d = dash.data;
  const base = d.base_currency;
  const catName = (id: string | null) => categories?.find((c) => c.id === id)?.name ?? 'Tanpa kategori';
  const stat = (label: string, value: string, color?: string) => (
    <Card style={{ flexBasis: '47%', flexGrow: 1 }}><T muted size={12}>{label}</T><T bold size={17} color={color}>{value}</T></Card>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 }} refreshControl={<RefreshControl refreshing={dash.isRefetching} onRefresh={() => dash.refetch()} tintColor={colors.accent} />}>
      <Card>
        <T muted size={12}>Total Balance {d.rate_status === 'STALE' ? '· kurs STALE' : ''}</T>
        <T bold size={28}>{fmt(d.totals.total_balance_minor, base)}</T>
        {!d.totals.balance_complete && <T size={12} color={colors.warn}>Belum lengkap: ada wallet tanpa kurs</T>}
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {stat('Total Income', fmt(d.totals.income_minor, base), colors.accent)}
        {stat('Total Expenses', fmt(d.totals.expense_minor, base), colors.danger)}
        {stat('Financial Savings', fmt(d.totals.savings_minor, base), d.totals.savings_minor >= 0 ? colors.accent : colors.danger)}
        {stat('Monthly Budget', d.budget ? `${fmt(d.budget.remaining_minor, base)} sisa` : '—')}
      </View>
      <T bold size={16}>Wallets</T>
      {d.wallets.length === 0 ? <T muted>Belum ada wallet. Tambahkan di tab Wallets.</T> : d.wallets.map((w) => (
        <Card key={w.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T bold>{w.wallet_name}</T><Badge label={connLabel(w.connection_status)} tone={connTone(w.connection_status)} />
          </View>
          <T bold size={18}>{fmt(w.current_balance_minor, w.currency_code)}</T>
          <T muted size={12}>{w.last_synced_at ? `Sinkron ${formatDateTime(w.last_synced_at, d.timezone)}` : 'Belum pernah sinkron otomatis'}</T>
        </Card>
      ))}
      <T bold size={16}>Recent Transactions</T>
      {d.recent_transactions.length === 0 ? <T muted>Belum ada transaksi.</T> : d.recent_transactions.map((t) => (
        <Card key={t.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T bold>{t.description || (t.transaction_type === 'transfer' ? 'Transfer' : catName(t.category_id))}</T>
            <T muted size={12}>{catName(t.category_id)} · {formatDateTime(t.transaction_date, d.timezone)}</T>
          </View>
          <T bold color={t.transaction_type === 'income' ? colors.accent : t.transaction_type === 'expense' ? colors.danger : undefined}>
            {t.transaction_type === 'income' ? '+' : t.transaction_type === 'expense' ? '−' : ''}{fmt(Math.abs(t.amount_minor), t.currency_code)}
          </T>
        </Card>
      ))}
    </ScrollView>
  );
}
