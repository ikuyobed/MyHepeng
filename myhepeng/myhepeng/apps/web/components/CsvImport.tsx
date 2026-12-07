'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Card, Empty, ErrorBox, Field, inputCls } from '@/components/ui';
import { useApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useMe, useMoney, useWallets } from '@/lib/hooks';

type AmountKind = 'signed' | 'debit_credit' | 'amount_direction';
const toRef = (s: string): string | number => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : s.trim());

/** Unggah CSV → atur pemetaan kolom → pratinjau (duplikat & error) → konfirmasi. Format bank tidak ditebak: pemetaan dibuat dari statement milik pengguna. */
export function CsvImport() {
  const api = useApi();
  const qc = useQueryClient();
  const fmt = useMoney();
  const { data: me } = useMe();
  const { data: wallets } = useWallets();
  const [walletId, setWalletId] = useState('');
  const [fileName, setFileName] = useState('');
  const [csv, setCsv] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [skipRows, setSkipRows] = useState('0');
  const [dateCol, setDateCol] = useState('Tanggal');
  const [dateFormat, setDateFormat] = useState<'yyyy-MM-dd' | 'dd/MM/yyyy' | 'dd-MM-yyyy' | 'MM/dd/yyyy' | 'dd MMM yyyy'>('dd/MM/yyyy');
  const [descCol, setDescCol] = useState('Keterangan');
  const [idCol, setIdCol] = useState('');
  const [decimal, setDecimal] = useState<'comma' | 'dot' | 'auto'>('comma');
  const [kind, setKind] = useState<AmountKind>('signed');
  const [amountCol, setAmountCol] = useState('Nominal');
  const [flip, setFlip] = useState(false);
  const [debitCol, setDebitCol] = useState('Debit');
  const [creditCol, setCreditCol] = useState('Kredit');
  const [dirCol, setDirCol] = useState('DB/CR');
  const [debitMarks, setDebitMarks] = useState('DB, D');
  const [creditMarks, setCreditMarks] = useState('CR, K');

  const wallet = wallets?.find((w) => w.id === (walletId || wallets[0]?.id));
  const storageKey = wallet ? `myhepeng-csv-mapping:${wallet.id}` : null;

  // pemetaan tersimpan hanya di perangkat ini (kenyamanan per-viewer)
  useEffect(() => {
    if (!storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const s = JSON.parse(raw);
      setHasHeader(s.hasHeader ?? true); setSkipRows(s.skipRows ?? '0'); setDateCol(s.dateCol ?? 'Tanggal'); setDateFormat(s.dateFormat ?? 'dd/MM/yyyy');
      setDescCol(s.descCol ?? 'Keterangan'); setIdCol(s.idCol ?? ''); setDecimal(s.decimal ?? 'comma'); setKind(s.kind ?? 'signed');
      setAmountCol(s.amountCol ?? 'Nominal'); setFlip(!!s.flip); setDebitCol(s.debitCol ?? 'Debit'); setCreditCol(s.creditCol ?? 'Kredit');
      setDirCol(s.dirCol ?? 'DB/CR'); setDebitMarks(s.debitMarks ?? 'DB, D'); setCreditMarks(s.creditMarks ?? 'CR, K');
    } catch { /* abaikan */ }
  }, [storageKey]);

  const mapping = () => ({
    hasHeader, skipRows: Number(skipRows) || 0, dateColumn: toRef(dateCol), dateFormat, descriptionColumn: toRef(descCol),
    ...(idCol.trim() ? { externalIdColumn: toRef(idCol) } : {}), decimalSeparator: decimal,
    amount: kind === 'signed' ? { kind, column: toRef(amountCol), flipSign: flip }
      : kind === 'debit_credit' ? { kind, debitColumn: toRef(debitCol), creditColumn: toRef(creditCol) }
      : { kind, amountColumn: toRef(amountCol), directionColumn: toRef(dirCol), debitMarkers: debitMarks.split(',').map((s) => s.trim()).filter(Boolean), creditMarkers: creditMarks.split(',').map((s) => s.trim()).filter(Boolean) },
  });
  const body = () => ({ wallet_id: wallet!.id, file_name: fileName, csv_text: csv, mapping: mapping() });
  const remember = () => storageKey && localStorage.setItem(storageKey, JSON.stringify({ hasHeader, skipRows, dateCol, dateFormat, descCol, idCol, decimal, kind, amountCol, flip, debitCol, creditCol, dirCol, debitMarks, creditMarks }));

  const preview = useMutation({ mutationFn: () => api.imports.preview(body()), onSuccess: remember });
  const confirmImport = useMutation({
    mutationFn: () => api.imports.confirm(body()),
    onSuccess: () => { preview.reset(); setCsv(''); setFileName(''); for (const k of ['transactions', 'wallets', 'dashboard', 'statistics', 'import-history', 'budgets']) qc.invalidateQueries({ queryKey: [k] }); },
  });
  const history = useQuery({ queryKey: ['import-history'], queryFn: () => api.imports.history() });
  const p = preview.data;
  const tz = me?.profile.timezone ?? 'Asia/Jakarta';

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h2 className="font-semibold">Impor CSV</h2>
        <p className="text-sm text-muted">Unggah laporan transaksi dari aplikasi/bank Anda. Atur pemetaan kolom sesuai file; pemetaan diingat per wallet di perangkat ini. Tidak ada kredensial yang diminta.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Wallet tujuan"><select className={inputCls} value={walletId || wallets?.[0]?.id || ''} onChange={(e) => { setWalletId(e.target.value); preview.reset(); }}>{(wallets ?? []).map((w) => <option key={w.id} value={w.id}>{w.wallet_name} ({w.currency_code})</option>)}</select></Field>
          <Field label="File CSV"><input className={inputCls} type="file" accept=".csv,text/csv,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setFileName(f.name); setCsv(await f.text()); preview.reset(); } }} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Kolom tanggal"><input className={inputCls} value={dateCol} onChange={(e) => setDateCol(e.target.value)} /></Field>
          <Field label="Format tanggal"><select className={inputCls} value={dateFormat} onChange={(e) => setDateFormat(e.target.value as typeof dateFormat)}>{['dd/MM/yyyy', 'dd-MM-yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'dd MMM yyyy'].map((f) => <option key={f}>{f}</option>)}</select></Field>
          <Field label="Kolom deskripsi"><input className={inputCls} value={descCol} onChange={(e) => setDescCol(e.target.value)} /></Field>
          <Field label="Kolom ID transaksi (opsional)"><input className={inputCls} value={idCol} onChange={(e) => setIdCol(e.target.value)} /></Field>
          <Field label="Pemisah desimal"><select className={inputCls} value={decimal} onChange={(e) => setDecimal(e.target.value as typeof decimal)}><option value="comma">Koma (1.234,56)</option><option value="dot">Titik (1,234.56)</option><option value="auto">Otomatis</option></select></Field>
          <Field label="Baris pembuka dilewati"><input className={inputCls} inputMode="numeric" value={skipRows} onChange={(e) => setSkipRows(e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />Baris pertama adalah header (nama kolom). Bila tidak, isi kolom dengan nomor indeks mulai 0.</label>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Format nominal"><select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as AmountKind)}><option value="signed">Satu kolom bertanda (+/−)</option><option value="debit_credit">Kolom debit & kredit terpisah</option><option value="amount_direction">Nominal + penanda arah (DB/CR)</option></select></Field>
          {kind !== 'debit_credit' && <Field label="Kolom nominal"><input className={inputCls} value={amountCol} onChange={(e) => setAmountCol(e.target.value)} /></Field>}
          {kind === 'signed' && <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} />Balik tanda (pengeluaran tertulis positif)</label>}
          {kind === 'debit_credit' && <><Field label="Kolom debit (keluar)"><input className={inputCls} value={debitCol} onChange={(e) => setDebitCol(e.target.value)} /></Field><Field label="Kolom kredit (masuk)"><input className={inputCls} value={creditCol} onChange={(e) => setCreditCol(e.target.value)} /></Field></>}
          {kind === 'amount_direction' && <><Field label="Kolom arah"><input className={inputCls} value={dirCol} onChange={(e) => setDirCol(e.target.value)} /></Field><Field label="Penanda keluar"><input className={inputCls} value={debitMarks} onChange={(e) => setDebitMarks(e.target.value)} /></Field><Field label="Penanda masuk"><input className={inputCls} value={creditMarks} onChange={(e) => setCreditMarks(e.target.value)} /></Field></>}
        </div>
        <ErrorBox error={preview.error ?? confirmImport.error} />
        <Button disabled={!csv || !wallet || preview.isPending} onClick={() => preview.mutate()}>{preview.isPending ? 'Memeriksa…' : 'Pratinjau'}</Button>
      </Card>

      {p && (
        <Card className="space-y-3">
          <div className="flex flex-wrap gap-4 text-sm"><span>Total: <b>{p.total_rows}</b></span><span className="text-accent">Baru: <b>{p.new_rows}</b></span><span className="text-muted">Duplikat dilewati: <b>{p.duplicate_rows}</b></span><span className="text-danger">Error: <b>{p.error_rows}</b></span></div>
          {p.already_imported && <p className="rounded-lg bg-warn/15 px-3 py-2 text-sm text-warn">File yang sama sudah pernah diimpor ke wallet ini; konfirmasi akan ditolak.</p>}
          {p.errors.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-danger">Laporan error ({p.errors.length})</summary><ul className="mt-2 space-y-1 text-xs text-muted">{p.errors.map((e) => <li key={e.row_number}>Baris {e.row_number}: {e.message}</li>)}</ul></details>}
          {p.preview.length > 0 && (
            <div className="max-h-72 overflow-auto rounded-lg border border-line">
              <table className="w-full text-sm"><thead className="sticky top-0 bg-surface text-left text-xs text-muted"><tr><th className="p-2">#</th><th className="p-2">Tanggal</th><th className="p-2">Deskripsi</th><th className="p-2 text-right">Nominal</th><th className="p-2">Status</th></tr></thead>
                <tbody className="divide-y divide-line">{p.preview.map((r) => <tr key={r.row_number} className={r.status === 'duplicate' ? 'opacity-50' : ''}><td className="p-2">{r.row_number}</td><td className="p-2">{r.date}</td><td className="max-w-[240px] truncate p-2">{r.description}</td><td className={`p-2 text-right ${r.amount_minor < 0 ? 'text-danger' : 'text-accent'}`}>{fmt(r.amount_minor, wallet!.currency_code)}</td><td className="p-2">{r.status === 'new' ? 'Baru' : 'Duplikat'}</td></tr>)}</tbody></table>
            </div>
          )}
          {p.total_rows > p.preview.length && <p className="text-xs text-muted">Menampilkan {p.preview.length} baris pertama.</p>}
          <Button disabled={confirmImport.isPending || p.new_rows === 0 || p.already_imported} onClick={() => confirm(`Impor ${p.new_rows} transaksi baru ke ${wallet?.wallet_name}?`) && confirmImport.mutate()}>{confirmImport.isPending ? 'Mengimpor…' : `Impor ${p.new_rows} transaksi`}</Button>
          {confirmImport.data && <p className="text-sm text-accent">Selesai: {confirmImport.data.successful_rows} masuk, {confirmImport.data.skipped_rows} duplikat dilewati, {confirmImport.data.failed_rows} gagal.</p>}
        </Card>
      )}

      <Card>
        <h2 className="mb-2 font-semibold">Riwayat impor</h2>
        {!history.data?.length ? <Empty>Belum ada impor.</Empty> : (
          <ul className="divide-y divide-line text-sm">{history.data.map((b) => <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="truncate">{b.file_name}</span><span className="text-xs text-muted">{formatDateTime(b.created_at, tz)} · {b.successful_rows} masuk · {b.skipped_rows} duplikat · {b.failed_rows} gagal · {b.import_status}</span></li>)}</ul>
        )}
      </Card>
    </div>
  );
}
