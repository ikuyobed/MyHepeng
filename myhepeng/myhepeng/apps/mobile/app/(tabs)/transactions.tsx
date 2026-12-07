import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { Btn, Card, ErrorText, Input, Loading, T } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useCategories, useMe, useMoney, useWallets } from '@/lib/hooks';
import { useTheme } from '@/lib/theme';
import { useState } from 'react';

const PAGE = 30;

export default function Transactions() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: me } = useMe();
  const { data: wallets } = useWallets(true);
  const { data: categories } = useCategories();
  const [q, setQ] = useState('');
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';

  const list = useInfiniteQuery({
    queryKey: ['transactions', 'mobile', q],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api.transactions.list({ q, limit: PAGE, offset: pageParam }),
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((n, p) => n + p.data.length, 0);
      return loaded < (last.meta?.total ?? 0) ? loaded : undefined;
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.transactions.remove(id),
    onSuccess: () => { for (const k of ['transactions', 'wallets', 'dashboard', 'statistics', 'budgets']) qc.invalidateQueries({ queryKey: [k] }); },
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const wName = (id: string) => wallets?.find((w) => w.id === id)?.wallet_name ?? 'Wallet';
  const cName = (id: string | null) => categories?.find((c) => c.id === id)?.name ?? '—';

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12 }}><Input label="Cari" value={q} onChangeText={setQ} placeholder="Deskripsi…" /></View>
      <ErrorText error={list.error ?? remove.error} />
      {list.isLoading ? <Loading /> : (
        <FlatList
          data={rows}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ padding: 12, gap: 8, paddingBottom: 110 }}
          refreshing={list.isRefetching}
          onRefresh={() => list.refetch()}
          onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
          ListEmptyComponent={<T muted style={{ textAlign: 'center', padding: 24 }}>Tidak ada transaksi.</T>}
          ListFooterComponent={list.isFetchingNextPage ? <Loading /> : list.hasNextPage ? <Btn variant="ghost" title="Muat lebih banyak" onPress={() => list.fetchNextPage()} /> : null}
          renderItem={({ item: t }) => (
            <Pressable onLongPress={() => Alert.alert('Hapus transaksi?', 'Saldo wallet akan menyesuaikan.', [{ text: 'Batal', style: 'cancel' }, { text: 'Hapus', style: 'destructive', onPress: () => remove.mutate(t.id) }])}>
              <Card style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <T bold>{t.description || (t.transaction_type === 'transfer' ? 'Transfer' : cName(t.category_id))}</T>
                  <T muted size={12}>{wName(t.source_wallet_id)} · {t.transaction_type} · {formatDateTime(t.transaction_date, tz)}</T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T bold color={t.transaction_type === 'income' ? colors.accent : t.transaction_type === 'expense' ? colors.danger : undefined}>
                    {t.transaction_type === 'income' ? '+' : t.transaction_type === 'expense' ? '−' : t.amount_minor < 0 ? '−' : ''}{fmt(Math.abs(t.amount_minor), t.currency_code)}
                  </T>
                  {t.currency_code !== t.base_currency_code && <T muted size={11}>≈ {fmt(Math.abs(t.base_amount_minor), t.base_currency_code)}</T>}
                </View>
              </Card>
            </Pressable>
          )}
        />
      )}
      <T muted size={11} style={{ textAlign: 'center', paddingBottom: 70 }}>Tekan lama untuk menghapus</T>
    </View>
  );
}
