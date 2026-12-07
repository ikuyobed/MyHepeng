'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/Header';
import { Button, Card, Empty, ErrorBox, Field, Loading, Modal, inputCls } from '@/components/ui';
import { useApi } from '@/lib/api';
import { parseMoneyInput } from '@/lib/format';
import { useCategories, useCurrencies, useMe, useMoney } from '@/lib/hooks';

const LEVEL: Record<string, { bar: string; label: string }> = {
  ok: { bar: 'bg-accent', label: 'Aman' }, warn50: { bar: 'bg-accent', label: '≥ 50%' }, warn80: { bar: 'bg-warn', label: '≥ 80%' },
  reached100: { bar: 'bg-danger', label: '100% tercapai' }, exceeded: { bar: 'bg-danger', label: 'Terlampaui' }, inactive: { bar: 'bg-line', label: 'Tidak aktif' },
};

function BudgetForm({ onDone }: { onDone: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: me } = useMe();
  const { data: categories } = useCategories();
  const { data: currencies } = useCurrencies();
  const base = me?.profile.base_currency ?? 'IDR';
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'annual'>('monthly');
  const [start, setStart] = useState(() => new Date().toISOString().slice(0, 8) + '01');
  const amountMinor = parseMoneyInput(amount, currencies?.find((c) => c.code === base)?.minor_unit ?? 2);
  const create = useMutation({
    mutationFn: () => {
      if (amountMinor === null) throw new Error('Nominal tidak valid');
      return api.budgets.create({ budget_name: name, category_id: categoryId || null, amount_minor: Number(amountMinor), currency_code: base, period_type: period, start_date: start });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['budgets'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); onDone(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Nama"><input className={inputCls} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Anggaran bulanan" /></Field>
      <Field label="Kategori" hint="Kosongkan untuk anggaran total"><select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Total (semua pengeluaran)</option>{(categories ?? []).filter((c) => c.transaction_type === 'expense' && c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label={`Batas (${base})`} hint={amountMinor !== null ? `= ${fmt(amountMinor, base)}` : undefined}><input className={inputCls} inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Periode"><select className={inputCls} value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}><option value="weekly">Mingguan</option><option value="monthly">Bulanan</option><option value="annual">Tahunan</option></select></Field>
      <Field label="Mulai berlaku"><input className={inputCls} type="date" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      <ErrorBox error={create.error} />
      <Button type="submit" className="w-full" disabled={create.isPending}>{create.isPending ? 'Menyimpan…' : 'Simpan anggaran'}</Button>
    </form>
  );
}

export default function BudgetsPage() {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: categories } = useCategories();
  const [adding, setAdding] = useState(false);
  const budgets = useQuery({ queryKey: ['budgets'], queryFn: () => api.budgets.list() });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['budgets'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const archive = useMutation({ mutationFn: (id: string) => api.budgets.update(id, { is_archived: true }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api.budgets.remove(id), onSuccess: refresh });

  return (
    <>
      <PageHeader title="Budgets" subtitle="Anggaran total atau per kategori, dalam mata uang dasar" actions={<Button onClick={() => setAdding(true)}><Plus size={16} />Anggaran baru</Button>} />
      <ErrorBox error={budgets.error ?? archive.error ?? remove.error} />
      {budgets.isLoading ? <Loading /> : !budgets.data?.length ? <Card><Empty>Belum ada anggaran.</Empty></Card> : (
        <div className="grid gap-3 md:grid-cols-2">
          {budgets.data.map((b) => (
            <Card key={b.id} className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-semibold">{b.budget_name}</p><p className="text-xs text-muted">{b.category_id ? categories?.find((c) => c.id === b.category_id)?.name : 'Total'} · {b.period_type}{b.period_start ? ` · ${b.period_start} → ${b.period_end_exclusive}` : ''}</p></div>
                <span className="text-xs font-semibold text-muted">{LEVEL[b.level]?.label}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-line"><div className={`h-full ${LEVEL[b.level]?.bar}`} style={{ width: `${Math.min(100, b.percent)}%` }} /></div>
              <div className="flex justify-between text-sm"><span>{fmt(b.spent_minor, b.currency_code)} / {fmt(b.amount_minor, b.currency_code)}</span><span className={b.remaining_minor < 0 ? 'text-danger' : 'text-muted'}>Sisa {fmt(b.remaining_minor, b.currency_code)} ({b.percent}%)</span></div>
              <div className="flex gap-1">
                <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => archive.mutate(b.id)}><Archive size={14} />Arsipkan</Button>
                <Button variant="ghost" className="!px-2 !py-1 text-xs text-danger" onClick={() => confirm('Hapus anggaran ini?') && remove.mutate(b.id)}><Trash2 size={14} />Hapus</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Anggaran baru"><BudgetForm onDone={() => setAdding(false)} /></Modal>
    </>
  );
}
