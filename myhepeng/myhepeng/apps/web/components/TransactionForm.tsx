'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatMinorPlain } from '@myhepeng/domain';
import type { Transaction } from '@myhepeng/shared';
import { useMemo, useState, type FormEvent } from 'react';
import { useApi } from '@/lib/api';
import { localDateTimeToIso, nowLocalInput, parseMoneyInput } from '@/lib/format';
import { useCategories, useCurrencies, useMe, useMoney, useWallets } from '@/lib/hooks';
import { Button, ErrorBox, Field, inputCls } from './ui';

type Kind = 'expense' | 'income' | 'transfer';

/** `duplicateOf` mengisi awal formulir dari transaksi yang ada (fitur "duplicate"). */
export function TransactionForm({ onDone, duplicateOf }: { onDone: () => void; duplicateOf?: Transaction | null }) {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: me } = useMe();
  const { data: wallets } = useWallets();
  const { data: categories } = useCategories();
  const { data: currencies } = useCurrencies();
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';

  const [kind, setKind] = useState<Kind>(duplicateOf ? (duplicateOf.transaction_type === 'transfer' ? 'transfer' : duplicateOf.transaction_type === 'income' ? 'income' : 'expense') : 'expense');
  const [walletId, setWalletId] = useState(duplicateOf?.source_wallet_id ?? '');
  const [destId, setDestId] = useState(duplicateOf?.destination_wallet_id ?? '');
  const [categoryId, setCategoryId] = useState(duplicateOf?.category_id ?? '');
  const [amount, setAmount] = useState('');
  const [destAmount, setDestAmount] = useState('');
  const [when, setWhen] = useState(() => nowLocalInput(tz));
  const [description, setDescription] = useState(duplicateOf?.description ?? '');
  const [notes, setNotes] = useState(duplicateOf?.notes ?? '');

  const src = wallets?.find((w) => w.id === (walletId || wallets[0]?.id));
  const dst = wallets?.find((w) => w.id === destId);
  const minor = (code?: string) => currencies?.find((c) => c.code === code)?.minor_unit ?? 2;
  const amountMinor = useMemo(() => parseMoneyInput(amount, minor(src?.currency_code)), [amount, src, currencies]); // eslint-disable-line react-hooks/exhaustive-deps
  const destMinor = useMemo(() => parseMoneyInput(destAmount, minor(dst?.currency_code)), [destAmount, dst, currencies]); // eslint-disable-line react-hooks/exhaustive-deps
  const crossCurrency = kind === 'transfer' && src && dst && src.currency_code !== dst.currency_code;
  const cats = (categories ?? []).filter((c) => c.is_active && c.transaction_type === (kind === 'income' ? 'income' : 'expense'));

  const save = useMutation({
    mutationFn: async () => {
      if (!src || amountMinor === null) throw new Error('Isi wallet dan nominal yang valid');
      const transaction_date = localDateTimeToIso(when, tz);
      const common = { amount_minor: Number(amountMinor), transaction_date, description, notes: notes || null };
      if (kind === 'transfer') {
        if (!dst) throw new Error('Pilih wallet tujuan');
        if (crossCurrency && destMinor === null) throw new Error(`Isi jumlah yang diterima dalam ${dst.currency_code}`);
        return api.transactions.transfer({ ...common, source_wallet_id: src.id, destination_wallet_id: dst.id, ...(crossCurrency ? { destination_amount_minor: Number(destMinor) } : {}) });
      }
      return api.transactions.create({ ...common, transaction_type: kind, wallet_id: src.id, category_id: categoryId || null });
    },
    onSuccess: () => {
      for (const k of ['transactions', 'wallets', 'dashboard', 'statistics', 'budgets']) qc.invalidateQueries({ queryKey: [k] });
      onDone();
    },
  });

  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-bg p-1">
        {(['expense', 'income', 'transfer'] as const).map((k) => (
          <button type="button" key={k} onClick={() => setKind(k)} className={`rounded-md py-1.5 text-sm capitalize ${kind === k ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{k}</button>
        ))}
      </div>
      <Field label={kind === 'transfer' ? 'Dari wallet' : 'Wallet'}>
        <select className={inputCls} value={walletId || wallets?.[0]?.id || ''} onChange={(e) => setWalletId(e.target.value)} required>
          {(wallets ?? []).map((w) => <option key={w.id} value={w.id}>{w.wallet_name} ({w.currency_code}) — {fmt(w.current_balance_minor, w.currency_code)}</option>)}
        </select>
      </Field>
      {kind === 'transfer' && (
        <Field label="Ke wallet">
          <select className={inputCls} value={destId} onChange={(e) => setDestId(e.target.value)} required>
            <option value="">Pilih…</option>
            {(wallets ?? []).filter((w) => w.id !== src?.id).map((w) => <option key={w.id} value={w.id}>{w.wallet_name} ({w.currency_code})</option>)}
          </select>
        </Field>
      )}
      <Field label={`Nominal${src ? ` (${src.currency_code})` : ''}`} hint={amountMinor !== null && src ? `= ${fmt(amountMinor, src.currency_code)}` : 'Contoh: 50000 atau 12,50'}>
        <input className={inputCls} inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
      </Field>
      {crossCurrency && dst && (
        <Field label={`Jumlah diterima (${dst.currency_code})`} hint="Wallet tujuan berbeda mata uang: isi jumlah yang benar-benar diterima">
          <input className={inputCls} inputMode="decimal" required value={destAmount} onChange={(e) => setDestAmount(e.target.value)} />
        </Field>
      )}
      {kind !== 'transfer' && (
        <Field label="Kategori">
          <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Tanpa kategori</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      )}
      <Field label={`Tanggal & waktu (${tz})`}><input className={inputCls} type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
      <Field label="Deskripsi"><input className={inputCls} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <Field label="Catatan"><textarea className={inputCls} rows={2} maxLength={2000} value={notes ?? ''} onChange={(e) => setNotes(e.target.value)} /></Field>
      <ErrorBox error={save.error} />
      <Button type="submit" disabled={save.isPending || !wallets?.length} className="w-full">{save.isPending ? 'Menyimpan…' : 'Simpan'}</Button>
      {!wallets?.length && <p className="text-center text-xs text-muted">Buat wallet terlebih dahulu di menu Wallets.</p>}
      {src && amountMinor !== null && <p className="sr-only">{formatMinorPlain(amountMinor, minor(src.currency_code))}</p>}
    </form>
  );
}
