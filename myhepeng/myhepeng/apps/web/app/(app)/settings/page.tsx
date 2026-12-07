'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/Header';
import { Button, Card, ErrorBox, Field, inputCls } from '@/components/ui';
import { useTheme } from '@/app/providers';
import { useApi } from '@/lib/api';
import { useCurrencies, useMe } from '@/lib/hooks';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function SettingsPage() {
  const api = useApi();
  const qc = useQueryClient();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { data: me } = useMe();
  const { data: currencies } = useCurrencies();
  const [name, setName] = useState<string | null>(null);
  const [tz, setTz] = useState<string | null>(null);
  const [base, setBase] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const profile = me?.profile;
  const zones: string[] = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['Asia/Jakarta'];

  const update = useMutation({
    mutationFn: () => api.updateProfile({ display_name: name ?? profile?.display_name, timezone: tz ?? profile?.timezone, base_currency: base ?? profile?.base_currency }),
    onSuccess: () => { setSaved(true); qc.invalidateQueries(); },
  });
  const signOut = async () => { await supabaseBrowser().auth.signOut(); qc.clear(); router.replace('/login'); router.refresh(); };
  const del = useMutation({ mutationFn: () => api.deleteAccount('HAPUS'), onSuccess: signOut });
  const submit = (e: FormEvent) => { e.preventDefault(); setSaved(false); update.mutate(); };

  return (
    <>
      <PageHeader title="Settings" />
      <Card className="space-y-3">
        <h2 className="font-semibold">Tampilan</h2>
        <div className="flex gap-2">
          {(['light', 'dark', 'system'] as const).map((t) => (
            <Button key={t} variant={theme === t ? 'primary' : 'ghost'} onClick={() => setTheme(t)} className="capitalize">{t === 'system' ? 'System Theme' : `${t} Mode`}</Button>
          ))}
        </div>
      </Card>
      <Card>
        <form onSubmit={submit} className="space-y-3">
          <h2 className="font-semibold">Profil</h2>
          <p className="text-sm text-muted">{me?.user.email}</p>
          <Field label="Nama tampilan"><input className={inputCls} value={name ?? profile?.display_name ?? ''} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Zona waktu"><select className={inputCls} value={tz ?? profile?.timezone ?? 'Asia/Jakarta'} onChange={(e) => setTz(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</select></Field>
          <Field label="Mata uang dasar" hint="Tidak dapat diubah setelah ada transaksi (snapshot kurs historis memakai mata uang dasar).">
            <select className={inputCls} value={base ?? profile?.base_currency ?? 'IDR'} onChange={(e) => setBase(e.target.value)}>{(currencies ?? []).map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}</select>
          </Field>
          <ErrorBox error={update.error} />
          {saved && <p className="text-sm text-accent">Tersimpan.</p>}
          <Button type="submit" disabled={update.isPending}>Simpan</Button>
        </form>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">Akun</h2>
        <Button variant="ghost" onClick={signOut}>Keluar</Button>
        <div className="space-y-2 border-t border-line pt-3">
          <p className="text-sm text-muted">Hapus akun menghapus <b>seluruh</b> data keuangan Anda secara permanen. Ekspor CSV dari menu Transactions terlebih dahulu bila perlu.</p>
          <input className={inputCls} placeholder="Ketik HAPUS untuk konfirmasi" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          <ErrorBox error={del.error} />
          <Button variant="danger" disabled={confirmText !== 'HAPUS' || del.isPending} onClick={() => del.mutate()}>Hapus akun & data</Button>
        </div>
      </Card>
    </>
  );
}
