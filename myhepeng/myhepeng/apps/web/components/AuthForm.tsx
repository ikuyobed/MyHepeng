'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Button, Card, ErrorBox, Field, Logo, inputCls } from './ui';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<Error | null>(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo('');
    const supabase = supabaseBrowser();
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace('/');
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name || email.split('@')[0] } } });
        if (error) throw error;
        if (data.session) {
          router.replace('/');
          router.refresh();
        } else setInfo('Akun dibuat. Periksa email untuk konfirmasi, lalu masuk.');
      }
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm space-y-5 p-6">
        <div className="space-y-1 text-center">
          <div className="text-2xl"><Logo size={34} /></div>
          <p className="text-sm text-muted">Your Money, Your Control.</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && <Field label="Nama"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>}
          <Field label="Email"><input className={inputCls} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
          <Field label="Kata sandi" hint={mode === 'register' ? 'Minimal 8 karakter' : undefined}>
            <input className={inputCls} type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </Field>
          <ErrorBox error={error} />
          {info && <p className="text-sm text-accent">{info}</p>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Daftar'}</Button>
        </form>
        <p className="text-center text-sm text-muted">
          {mode === 'login' ? <>Belum punya akun? <Link href="/register" className="text-accent">Daftar</Link></> : <>Sudah punya akun? <Link href="/login" className="text-accent">Masuk</Link></>}
        </p>
      </Card>
    </main>
  );
}
