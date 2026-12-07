'use client';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight } from 'lucide-react';
import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '@/components/Header';
import { Card, Empty, ErrorBox, Field, Loading, StatusBadge, inputCls } from '@/components/ui';
import { useApi } from '@/lib/api';
import { formatDateTime, parseMoneyInput } from '@/lib/format';
import { useCurrencies, useMe, useMoney } from '@/lib/hooks';

export default function CurrencyPage() {
  const api = useApi();
  const fmt = useMoney();
  const { data: me } = useMe();
  const { data: currencies } = useCurrencies();
  const [from, setFrom] = useState('USD');
  const [to, setTo] = useState('IDR');
  const [amount, setAmount] = useState('100');
  const [days, setDays] = useState(90);
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';
  const fromMinor = currencies?.find((c) => c.code === from)?.minor_unit ?? 2;
  const amountMinor = parseMoneyInput(amount, fromMinor);

  const convert = useQuery({
    queryKey: ['convert', from, to, amountMinor?.toString()],
    queryFn: () => api.rates.convert({ amount_minor: Number(amountMinor), from, to }),
    enabled: amountMinor !== null && from !== to,
  });
  const latest = useQuery({ queryKey: ['rates', from], queryFn: () => api.rates.latest(from), refetchInterval: 300_000 });
  const history = useQuery({ queryKey: ['rate-history', from, to, days], queryFn: () => api.rates.history(from, to, days), enabled: from !== to });

  return (
    <>
      <PageHeader title="Currency Exchange" subtitle="Kurs referensi dari provider — bukan kuotasi pasar real-time" />
      <Card className="space-y-4">
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <div className="space-y-2">
            <Field label="Jumlah"><input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <select className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Dari">{(currencies ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}</select>
          </div>
          <button className="mx-auto mb-1 rounded-full border border-line p-2 text-muted hover:bg-bg" aria-label="Tukar" onClick={() => { setFrom(to); setTo(from); }}><ArrowLeftRight size={18} /></button>
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted">Hasil</p>
            <p className="min-h-[2.5rem] text-2xl font-semibold">{from === to ? (amountMinor !== null ? fmt(amountMinor, to) : '—') : convert.data ? fmt(convert.data.converted_minor, to) : convert.isFetching ? '…' : '—'}</p>
            <select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Ke">{(currencies ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}</select>
          </div>
        </div>
        <ErrorBox error={convert.error} />
        {convert.data && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <StatusBadge status={convert.data.status} />
            <span>1 {from} = {convert.data.rate} {to}</span>
            <span>· data {formatDateTime(convert.data.fetched_at, tz)}</span>
            {convert.data.status === 'STALE' && <span className="text-warn">· Kurs sudah lama; bukan kurs terbaru.</span>}
          </div>
        )}
      </Card>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Kurs terbaru ({from})</h2>
          {latest.isLoading ? <Loading /> : latest.error ? <ErrorBox error={latest.error} /> : !latest.data?.length ? <Empty>Kurs belum tersedia.</Empty> : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted"><tr><th className="pb-2">Pasangan</th><th className="pb-2 text-right">Kurs</th><th className="pb-2 text-right">Perubahan</th><th className="pb-2 text-right">Status</th></tr></thead>
              <tbody className="divide-y divide-line">
                {latest.data.map((r) => (
                  <tr key={r.quote}>
                    <td className="py-2 font-medium">{r.base}/{r.quote}</td>
                    <td className="py-2 text-right tabular-nums">{r.rate}</td>
                    <td className={`py-2 text-right tabular-nums ${r.change_percent === null ? 'text-muted' : r.change_percent >= 0 ? 'text-accent' : 'text-danger'}`}>{r.change_percent === null ? '—' : `${r.change_percent > 0 ? '+' : ''}${r.change_percent}%`}</td>
                    <td className="py-2 text-right"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {latest.data?.[0] && <p className="mt-2 text-xs text-muted">Diperbarui {formatDateTime(latest.data[0].fetched_at, tz)} · sumber {latest.data[0].provider}</p>}
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Pergerakan {from}/{to}</h2>
            <select className={`${inputCls} !w-auto`} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Rentang"><option value={30}>30 hari</option><option value={90}>90 hari</option><option value={365}>1 tahun</option></select>
          </div>
          {from === to ? <Empty>Pilih dua mata uang berbeda.</Empty> : history.isLoading ? <Loading /> : (history.data?.length ?? 0) < 2 ? <Empty>Riwayat masih terlalu sedikit. Titik baru tercatat saat kurs berubah.</Empty> : (
            <div className="h-60">
              <ResponsiveContainer>
                <LineChart data={history.data!.map((p) => ({ t: p.fetched_at.slice(5, 10), rate: Number(p.rate) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" />
                  <XAxis dataKey="t" stroke="rgb(var(--muted))" fontSize={11} />
                  <YAxis stroke="rgb(var(--muted))" fontSize={11} domain={['auto', 'auto']} width={60} />
                  <Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 8 }} />
                  <Line type="monotone" dataKey="rate" stroke="#10b981" dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </section>
    </>
  );
}
