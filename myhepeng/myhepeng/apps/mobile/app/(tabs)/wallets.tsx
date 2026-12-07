import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, FlatList, Modal, ScrollView, View } from 'react-native';
import { Badge, Btn, Card, Chip, ErrorText, Input, Loading, T, connLabel, connTone } from '@/components/ui';
import { api } from '@/lib/api';
import { parseMoneyInput } from '@/lib/format';
import { useCurrencies, useMoney, useWallets } from '@/lib/hooks';
import { useTheme } from '@/lib/theme';
import type { WalletOverview, WalletType } from '@myhepeng/shared';

const PROVIDERS: Array<{ id: string; label: string; type: WalletType }> = [
  { id: 'gopay', label: 'GoPay', type: 'digital_wallet' }, { id: 'dana', label: 'DANA', type: 'digital_wallet' },
  { id: 'ovo', label: 'OVO', type: 'digital_wallet' }, { id: 'shopeepay', label: 'ShopeePay', type: 'digital_wallet' },
  { id: 'bca', label: 'BCA', type: 'bank_account' }, { id: 'bri', label: 'BRI', type: 'bank_account' },
  { id: 'mandiri', label: 'Mandiri', type: 'bank_account' }, { id: 'bni', label: 'BNI', type: 'bank_account' },
  { id: 'cash', label: 'Cash', type: 'cash' }, { id: 'custom', label: 'Custom', type: 'custom' },
];

export default function Wallets() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: currencies } = useCurrencies();
  const { data: wallets, isLoading, error, refetch, isRefetching } = useWallets();
  const [adding, setAdding] = useState(false);
  const [recon, setRecon] = useState<WalletOverview | null>(null);
  const [provider, setProvider] = useState('gopay');
  const [name, setName] = useState('GoPay');
  const [currency, setCurrency] = useState('IDR');
  const [opening, setOpening] = useState('');
  const [actual, setActual] = useState('');

  const refresh = () => { for (const k of ['wallets', 'dashboard', 'transactions', 'statistics']) qc.invalidateQueries({ queryKey: [k] }); };
  const mu = (code: string) => currencies?.find((c) => c.code === code)?.minor_unit ?? 2;
  const create = useMutation({
    mutationFn: () => {
      const o = opening.trim() ? parseMoneyInput(opening, mu(currency)) : 0n;
      if (o === null) throw new Error('Saldo awal tidak valid');
      return api.wallets.create({ wallet_name: name, provider, wallet_type: PROVIDERS.find((p) => p.id === provider)!.type, currency_code: currency, opening_balance_minor: Number(o) });
    },
    onSuccess: () => { refresh(); setAdding(false); setOpening(''); },
  });
  const archive = useMutation({ mutationFn: (w: WalletOverview) => api.wallets.update(w.id, { is_active: false }), onSuccess: refresh });
  const reconcile = useMutation({
    mutationFn: () => {
      const v = parseMoneyInput(actual, mu(recon!.currency_code)) ?? (actual.trim() === '0' ? 0n : null);
      if (v === null) throw new Error('Saldo aktual tidak valid');
      return api.wallets.reconcile(recon!.id, { actual_balance_minor: Number(v) });
    },
    onSuccess: (r) => { refresh(); setRecon(null); setActual(''); Alert.alert('Rekonsiliasi', r.message); },
  });

  if (isLoading) return <Loading />;
  return (
    <View style={{ flex: 1 }}>
      <ErrorText error={error ?? archive.error} />
      <FlatList
        data={wallets ?? []}
        keyExtractor={(w) => w.id}
        refreshing={isRefetching}
        onRefresh={() => refetch()}
        contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 110 }}
        ListHeaderComponent={<Btn title="Tambah wallet" onPress={() => setAdding(true)} />}
        ListEmptyComponent={<T muted style={{ textAlign: 'center', padding: 24 }}>Belum ada wallet.</T>}
        renderItem={({ item: w }) => (
          <Card style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T bold>{w.wallet_name} <T muted size={12}>· {w.currency_code}</T></T>
              <Badge label={connLabel(w.connection_status)} tone={connTone(w.connection_status)} />
            </View>
            <T bold size={22}>{fmt(w.current_balance_minor, w.currency_code)}</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn variant="ghost" title="Rekonsiliasi" onPress={() => setRecon(w)} style={{ flex: 1, paddingVertical: 8 }} />
              <Btn variant="ghost" title="Nonaktifkan" onPress={() => Alert.alert('Nonaktifkan wallet?', 'Riwayat tetap tersimpan.', [{ text: 'Batal', style: 'cancel' }, { text: 'Nonaktifkan', onPress: () => archive.mutate(w) }])} style={{ flex: 1, paddingVertical: 8 }} />
            </View>
          </Card>
        )}
      />
      <Modal visible={adding} animationType="slide" onRequestClose={() => setAdding(false)}>
        <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
          <T bold size={20}>Wallet baru</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PROVIDERS.map((p) => <Chip key={p.id} label={p.label} active={provider === p.id} onPress={() => { setProvider(p.id); setName(p.label); }} />)}
          </View>
          <Input label="Nama wallet" value={name} onChangeText={setName} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(currencies ?? []).map((c) => <Chip key={c.code} label={c.code} active={currency === c.code} onPress={() => setCurrency(c.code)} />)}
          </View>
          <Input label="Saldo awal" value={opening} onChangeText={setOpening} keyboardType="decimal-pad" placeholder="0" hint="Saldo selanjutnya dihitung dari transaksi" />
          <ErrorText error={create.error} />
          <Btn title={create.isPending ? 'Menyimpan…' : 'Simpan'} onPress={() => create.mutate()} disabled={create.isPending || !name.trim()} />
          <Btn variant="ghost" title="Batal" onPress={() => setAdding(false)} />
        </ScrollView>
      </Modal>
      <Modal visible={!!recon} animationType="slide" onRequestClose={() => setRecon(null)}>
        <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
          <T bold size={20}>Rekonsiliasi — {recon?.wallet_name}</T>
          <T muted>Saldo di aplikasi: {recon ? fmt(recon.current_balance_minor, recon.currency_code) : ''}. Selisih dengan saldo aktual dicatat sebagai penyesuaian (bukan pemasukan/pengeluaran).</T>
          <Input label="Saldo aktual" value={actual} onChangeText={setActual} keyboardType="decimal-pad" />
          <ErrorText error={reconcile.error} />
          <Btn title={reconcile.isPending ? 'Memproses…' : 'Rekonsiliasi'} onPress={() => reconcile.mutate()} disabled={reconcile.isPending || !actual.trim()} />
          <Btn variant="ghost" title="Batal" onPress={() => setRecon(null)} />
        </ScrollView>
      </Modal>
    </View>
  );
}
