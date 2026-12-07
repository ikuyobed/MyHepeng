import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Btn, Card, ErrorText, Input, T } from '@/components/ui';
import { supabase } from '@/lib/supabase';

export default function Login() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [info, setInfo] = useState('');

  async function submit() {
    setBusy(true); setError(null); setInfo('');
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name: name || email.split('@')[0] } } });
        if (error) throw error;
        if (!data.session) setInfo('Akun dibuat. Periksa email untuk konfirmasi, lalu masuk.');
      }
    } catch (e) { setError(e as Error); } finally { setBusy(false); }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
      <View style={{ alignItems: 'center', marginBottom: 20 }}>
        <T bold size={30}>MyHepeng</T>
        <T muted>Your Money, Your Control.</T>
      </View>
      <Card style={{ gap: 12 }}>
        {mode === 'register' && <Input label="Nama" value={name} onChangeText={setName} />}
        <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Input label="Kata sandi" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'login' ? 'current-password' : 'new-password'} hint={mode === 'register' ? 'Minimal 8 karakter' : undefined} />
        <ErrorText error={error} />
        {info ? <T color="#10b981">{info}</T> : null}
        <Btn title={busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Daftar'} onPress={submit} disabled={busy || !email || password.length < 8} />
        <Btn variant="ghost" title={mode === 'login' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk'} onPress={() => setMode(mode === 'login' ? 'register' : 'login')} />
      </Card>
    </KeyboardAvoidingView>
  );
}
