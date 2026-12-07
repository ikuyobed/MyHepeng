import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Chip, ErrorText, Input, T } from '@/components/ui';
import { api } from '@/lib/api';
import { localInputToIso, nowLocalInput, parseMoneyInput } from '@/lib/format';
import { useCategories, useCurrencies, useMe, useMoney, useWallets } from '@/lib/hooks';

type Kind = 'expense' | 'income' | 'transfer';

export default function AddTransaction() {
  const router = useRouter();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: me } = useMe();
  const { data: wallets } = useWallets();
  const { data: categories } = useCategories();
  const { data: currencies } = useCurrencies();
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';
  const [kind, setKind] = useState<Kind>('expense');
  const [walletId, setWalletId] = useState('');
  const [destId, setDestId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [destAmount, setDestAmount] = useState('');
  const [when, setWhen] = useState(() => nowLocalInput(tz));
  const [description, setDescription] = useState('');

  const src = wallets?.find((w) => w.id === (walletId || wallets[0]?.id));
  const dst = wallets?.find((w) => w.id === destId);
  const mu = (c?: string) => currencies?.find((x) => x.code === c)?.minor_unit ?? 2;
  const amountMinor = parseMoneyInput(amount, mu(src?.currency_code));
  const destMinor = parseMoneyInput(destAmount, mu(dst?.currency_code));
  const cross = kind === 'transfer' && !!src && !!dst && src.currency_code !== dst.currency_code;
  const cats = (categories ?? []).filter((c) => c.is_active && c.transaction_type === (kind === 'income' ? 'income' : 'expense'));

  const save = useMutation({
    mutationFn: async () => {
      if (!src || amountMinor === null) throw new Error('Isi wallet dan nominal yang valid');
      const iso = localInputToIso(when, tz);
      if (!iso) throw new Error('Format tanggal: YYYY-MM-DD HH:mm');
      const common = { amount_minor: Number(amountMinor), transaction_date: iso, description };
      if (kind === 'transfer') {
        if (!dst) throw new Error('Pilih wallet tujuan');
        if (cross && destMinor === null) throw new Error(`Isi jumlah diterima (${dst.currency_code})`);
        return api.transactions.transfer({ ...common, source_wallet_id: src.id, destination_wallet_id: dst.id, ...(cross ? { destination_amount_minor: Number(destMinor) } : {}) });
      }
      return api.transactions.create({ ...common, transaction_type: kind, wallet_id: src.id, category_id: categoryId || null });
    },
    onSuccess: () => { for (const k of ['transactions', 'wallets', 'dashboard', 'statistics', 'budgets']) qc.invalidateQueries({ queryKey: [k] }); router.back(); },
  });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <T bold size={20}>Transaksi baru</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['expense', 'income', 'transfer'] as const).map((k) => <Chip key={k} label={k} active={kind === k} onPress={() => setKind(k)} />)}
      </View>
      <T muted size={12}>{kind === 'transfer' ? 'Dari wallet' : 'Wallet'}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(wallets ?? []).map((w) => <Chip key={w.id} label={w.wallet_name} active={src?.id === w.id} onPress={() => setWalletId(w.id)} />)}
      </View>
      {kind === 'transfer' && (
        <>
          <T muted size={12}>Ke wallet</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(wallets ?? []).filter((w) => w.id !== src?.id).map((w) => <Chip key={w.id} label={w.wallet_name} active={destId === w.id} onPress={() => setDestId(w.id)} />)}
          </View>
        </>
      )}
      <Input label={`Nominal${src ? ` (${src.currency_code})` : ''}`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" hint={amountMinor !== null && src ? `= ${fmt(amountMinor, src.currency_code)}` : undefined} />
      {cross && dst && <Input label={`Jumlah diterima (${dst.currency_code})`} value={destAmount} onChangeText={setDestAmount} keyboardType="decimal-pad" />}
      {kind !== 'transfer' && (
        <>
          <T muted size={12}>Kategori</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Tanpa" active={!categoryId} onPress={() => setCategoryId('')} />
            {cats.map((c) => <Chip key={c.id} label={c.name} active={categoryId === c.id} onPress={() => setCategoryId(c.id)} />)}
          </View>
        </>
      )}
      <Input label={`Tanggal & waktu (${tz})`} value={when} onChangeText={setWhen} hint="Format YYYY-MM-DD HH:mm" />
      <Input label="Deskripsi" value={description} onChangeText={setDescription} maxLength={200} />
      <ErrorText error={save.error} />
      <Btn title={save.isPending ? 'Menyimpan…' : 'Simpan'} onPress={() => save.mutate()} disabled={save.isPending || !wallets?.length} />
      <Btn variant="ghost" title="Batal" onPress={() => router.back()} />
      {!wallets?.length && <T muted size={12}>Buat wallet terlebih dahulu di tab Wallets.</T>}
    </ScrollView>
  );
}
