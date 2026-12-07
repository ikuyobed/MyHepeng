'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/Header';
import { TransactionForm } from '@/components/TransactionForm';
import { Button, Card, Empty, ErrorBox, Loading, Modal, inputCls } from '@/components/ui';
import { useApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useCategories, useMe, useMoney, useWallets } from '@/lib/hooks';
import type { Transaction } from '@myhepeng/shared';

const PAGE = 25;

export default function TransactionsPage() {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: me } = useMe();
  const { data: wallets } = useWallets(true);
  const { data: categories } = useCategories();
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';

  const [filters, setFilters] = useState({ q: '', type: '', wallet_id: '', category_id: '' });
  const [page, setPage] = useState(0);
  const [form, setForm] = useState<{ open: boolean; from: Transaction | null }>({ open: false, from: null });

  const list = useQuery({
    queryKey: ['transactions', filters, page],
    queryFn: () => api.transactions.list({ ...filters, limit: PAGE, offset: page * PAGE }),
    placeholderData: (prev) => prev,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.transactions.remove(id),
    onSuccess: () => { for (const k of ['transactions', 'wallets', 'dashboard', 'statistics', 'budgets']) qc.invalidateQueries({ queryKey: [k] }); },
  });
  const exportCsv = useMutation({
    mutationFn: async () => {
      const text = await api.exportTransactions();
      const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'myhepeng-transactions.csv' });
      a.click();
      URL.revokeObjectURL(url);
    },
  });

  const wName = (id: string) => wallets?.find((w) => w.id === id)?.wallet_name ?? 'Wallet';
  const cName = (id: string | null) => categories?.find((c) => c.id === id)?.name ?? '—';
  const total = list.data?.meta?.total ?? 0;
  const set = (k: keyof typeof filters, v: string) => { setFilters((f) => ({ ...f, [k]: v })); setPage(0); };

  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle="Income, expense, transfer, dan penyesuaian saldo"
        actions={<>
          <Button variant="ghost" onClick={() => exportCsv.mutate()} disabled={exportCsv.isPending}><Download size={16} />Export CSV</Button>
          <Button onClick={() => setForm({ open: true, from: null })}><Plus size={16} />Tambah</Button>
        </>}
      />
      <Card className="grid gap-2 sm:grid-cols-4">
        <input className={inputCls} placeholder="Cari deskripsi…" value={filters.q} onChange={(e) => set('q', e.target.value)} aria-label="Cari" />
        <select className={inputCls} value={filters.type} onChange={(e) => set('type', e.target.value)} aria-label="Jenis">
          <option value="">Semua jenis</option>
          {['income', 'expense', 'transfer', 'adjustment'].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className={inputCls} value={filters.wallet_id} onChange={(e) => set('wallet_id', e.target.value)} aria-label="Wallet">
          <option value="">Semua wallet</option>
          {(wallets ?? []).map((w) => <option key={w.id} value={w.id}>{w.wallet_name}</option>)}
        </select>
        <select className={inputCls} value={filters.category_id} onChange={(e) => set('category_id', e.target.value)} aria-label="Kategori">
          <option value="">Semua kategori</option>
          {(categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Card>
      <ErrorBox error={list.error ?? remove.error ?? exportCsv.error} />
      {list.isLoading ? <Loading /> : (
        <Card className="p-0">
          {list.data?.data.length ? (
            <ul className="divide-y divide-line">
              {list.data.data.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{t.description || (t.transaction_type === 'transfer' ? `Transfer ke ${t.destination_wallet_id ? wName(t.destination_wallet_id) : ''}` : cName(t.category_id))}</p>
                    <p className="truncate text-xs text-muted">{wName(t.source_wallet_id)} · {t.transaction_type} · {cName(t.category_id)} · {formatDateTime(t.transaction_date, tz)}{t.source_type !== 'manual' ? ` · ${t.source_type}` : ''}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-semibold ${t.transaction_type === 'income' ? 'text-accent' : t.transaction_type === 'expense' ? 'text-danger' : ''}`}>
                      {t.transaction_type === 'income' ? '+' : t.transaction_type === 'expense' ? '−' : t.amount_minor < 0 ? '−' : ''}{fmt(Math.abs(t.amount_minor), t.currency_code)}
                    </p>
                    {t.currency_code !== t.base_currency_code && <p className="text-xs text-muted">≈ {fmt(Math.abs(t.base_amount_minor), t.base_currency_code)}</p>}
                  </div>
                  <div className="flex gap-1">
                    {t.transaction_type !== 'adjustment' && (
                      <button className="rounded p-1.5 text-muted hover:bg-bg" aria-label="Duplikat" onClick={() => setForm({ open: true, from: t })}><Copy size={16} /></button>
                    )}
                    <button className="rounded p-1.5 text-muted hover:bg-bg hover:text-danger" aria-label="Hapus" onClick={() => confirm('Hapus transaksi ini? Saldo wallet akan menyesuaikan.') && remove.mutate(t.id)}><Trash2 size={16} /></button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <Empty>Tidak ada transaksi{Object.values(filters).some(Boolean) ? ' yang cocok dengan filter' : ''}.</Empty>}
        </Card>
      )}
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{total ? `${page * PAGE + 1}–${Math.min((page + 1) * PAGE, total)} dari ${total}` : ''}</span>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
          <Button variant="ghost" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
        </div>
      </div>
      <Modal open={form.open} onClose={() => setForm({ open: false, from: null })} title={form.from ? 'Duplikat transaksi' : 'Transaksi baru'}>
        <TransactionForm key={form.from?.id ?? 'new'} duplicateOf={form.from} onDone={() => setForm({ open: false, from: null })} />
      </Modal>
    </>
  );
}
