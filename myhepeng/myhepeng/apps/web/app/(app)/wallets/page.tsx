'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Plus, Scale, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/Header';
import { Button, Card, Empty, ErrorBox, Field, Loading, Modal, StatusBadge, inputCls } from '@/components/ui';
import { useApi } from '@/lib/api';
import { formatDateTime, parseMoneyInput } from '@/lib/format';
import { useCurrencies, useMe, useMoney, useWallets } from '@/lib/hooks';
import type { WalletOverview, WalletType } from '@myhepeng/shared';

const PROVIDERS: Array<{ id: string; label: string; type: WalletType }> = [
  { id: 'gopay', label: 'GoPay', type: 'digital_wallet' }, { id: 'dana', label: 'DANA', type: 'digital_wallet' },
  { id: 'ovo', label: 'OVO', type: 'digital_wallet' }, { id: 'shopeepay', label: 'ShopeePay', type: 'digital_wallet' },
  { id: 'bca', label: 'BCA', type: 'bank_account' }, { id: 'bri', label: 'BRI', type: 'bank_account' },
  { id: 'mandiri', label: 'Mandiri', type: 'bank_account' }, { id: 'bni', label: 'BNI', type: 'bank_account' },
  { id: 'cash', label: 'Cash', type: 'cash' }, { id: 'custom', label: 'Custom', type: 'custom' },
];

function AddWalletForm({ onDone }: { onDone: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: currencies } = useCurrencies();
  const [provider, setProvider] = useState('gopay');
  const [name, setName] = useState('GoPay');
  const [currency, setCurrency] = useState('IDR');
  const [opening, setOpening] = useState('');
  const minorUnit = currencies?.find((c) => c.code === currency)?.minor_unit ?? 2;
  const openingMinor = opening.trim() ? parseMoneyInput(opening, minorUnit) : 0n;

  const create = useMutation({
    mutationFn: () => {
      if (openingMinor === null) throw new Error('Saldo awal tidak valid');
      const p = PROVIDERS.find((x) => x.id === provider)!;
      return api.wallets.create({ wallet_name: name, provider, wallet_type: p.type, currency_code: currency, opening_balance_minor: Number(openingMinor) });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['wallets'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Jenis">
        <select className={inputCls} value={provider} onChange={(e) => { setProvider(e.target.value); setName(PROVIDERS.find((p) => p.id === e.target.value)?.label ?? ''); }}>
          {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </Field>
      <Field label="Nama wallet"><input className={inputCls} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Mata uang" hint="Tidak dapat diubah setelah ada transaksi">
        <select className={inputCls} value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {(currencies ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
        </select>
      </Field>
      <Field label="Saldo awal" hint={openingMinor !== null && openingMinor !== 0n ? `= ${fmt(openingMinor, currency)}` : 'Kosongkan bila 0. Saldo selanjutnya dihitung dari transaksi.'}>
        <input className={inputCls} inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" />
      </Field>
      <ErrorBox error={create.error} />
      <Button type="submit" disabled={create.isPending} className="w-full">{create.isPending ? 'Menyimpan…' : 'Tambah wallet'}</Button>
    </form>
  );
}

function ReconcileForm({ wallet, onDone }: { wallet: WalletOverview; onDone: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: currencies } = useCurrencies();
  const [actual, setActual] = useState('');
  const minorUnit = currencies?.find((c) => c.code === wallet.currency_code)?.minor_unit ?? 2;
  const actualMinor = parseMoneyInput(actual, minorUnit) ?? (actual.trim() === '0' ? 0n : null);
  const diff = actualMinor === null ? null : actualMinor - BigInt(wallet.current_balance_minor);
  const run = useMutation({
    mutationFn: () => api.wallets.reconcile(wallet.id, { actual_balance_minor: Number(actualMinor) }),
    onSuccess: () => { for (const k of ['wallets', 'transactions', 'dashboard', 'statistics']) qc.invalidateQueries({ queryKey: [k] }); onDone(); },
  });
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Saldo di aplikasi: <strong className="text-fg">{fmt(wallet.current_balance_minor, wallet.currency_code)}</strong>. Masukkan saldo sebenarnya (dari aplikasi bank/dompet); selisihnya dicatat sebagai transaksi penyesuaian dan <em>tidak</em> dihitung sebagai pemasukan/pengeluaran.</p>
      <Field label="Saldo aktual" hint={diff === null ? undefined : diff === 0n ? 'Sudah sesuai' : `Selisih: ${fmt(diff, wallet.currency_code)}`}>
        <input className={inputCls} inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} />
      </Field>
      <ErrorBox error={run.error} />
      <Button className="w-full" disabled={actualMinor === null || run.isPending} onClick={() => run.mutate()}>{run.isPending ? 'Memproses…' : 'Rekonsiliasi'}</Button>
    </div>
  );
}

export default function WalletsPage() {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: me } = useMe();
  const [showInactive, setShowInactive] = useState(false);
  const { data: wallets, isLoading, error } = useWallets(showInactive);
  const [adding, setAdding] = useState(false);
  const [reconciling, setReconciling] = useState<WalletOverview | null>(null);

  const invalidate = () => { qc.invalidateQueries({ queryKey: ['wallets'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const toggle = useMutation({ mutationFn: (w: WalletOverview) => api.wallets.update(w.id, { is_active: !w.is_active }), onSuccess: invalidate });
  const remove = useMutation({ mutationFn: (id: string) => api.wallets.remove(id), onSuccess: invalidate });
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';

  return (
    <>
      <PageHeader title="Wallets" subtitle="Dompet digital, rekening bank, dan uang tunai" actions={<Button onClick={() => setAdding(true)}><Plus size={16} />Tambah wallet</Button>} />
      <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Tampilkan wallet nonaktif</label>
      <ErrorBox error={error ?? toggle.error ?? remove.error} />
      {isLoading ? <Loading /> : !wallets?.length ? <Card><Empty>Belum ada wallet. Tambahkan wallet pertama Anda.</Empty></Card> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {wallets.map((w) => (
            <Card key={w.id} className={w.is_active ? '' : 'opacity-60'}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate font-semibold">{w.wallet_name}</p><p className="text-xs text-muted">{w.provider.toUpperCase()} · {w.currency_code}</p></div>
                <StatusBadge status={w.connection_status} />
              </div>
              <p className="mt-3 text-2xl font-semibold">{fmt(w.current_balance_minor, w.currency_code)}</p>
              <p className="mt-1 text-xs text-muted">{w.last_transaction_at ? `Transaksi terakhir ${formatDateTime(w.last_transaction_at, tz)}` : 'Belum ada transaksi'}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => setReconciling(w)}><Scale size={14} />Rekonsiliasi</Button>
                <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => toggle.mutate(w)}>{w.is_active ? <><Archive size={14} />Nonaktifkan</> : <><ArchiveRestore size={14} />Aktifkan</>}</Button>
                <Button variant="ghost" className="!px-2 !py-1 text-xs text-danger" onClick={() => confirm(`Hapus wallet "${w.wallet_name}"? Hanya bisa jika belum punya transaksi.`) && remove.mutate(w.id)}><Trash2 size={14} />Hapus</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Wallet baru"><AddWalletForm onDone={() => setAdding(false)} /></Modal>
      <Modal open={!!reconciling} onClose={() => setReconciling(null)} title={`Rekonsiliasi — ${reconciling?.wallet_name ?? ''}`}>
        {reconciling && <ReconcileForm wallet={reconciling} onDone={() => setReconciling(null)} />}
      </Modal>
    </>
  );
}
