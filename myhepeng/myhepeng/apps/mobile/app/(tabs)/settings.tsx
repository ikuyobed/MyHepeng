import { useQueryClient } from '@tanstack/react-query';
import { Alert, ScrollView, View } from 'react-native';
import { Btn, Card, Chip, T } from '@/components/ui';
import { useMe } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { useTheme, type ThemePref } from '@/lib/theme';

export default function Settings() {
  const { pref, setPref } = useTheme();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const signOut = async () => { await supabase.auth.signOut(); qc.clear(); };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Card style={{ gap: 10 }}>
        <T bold>Tampilan</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['light', 'Light Mode'], ['dark', 'Dark Mode'], ['system', 'System']] as Array<[ThemePref, string]>).map(([v, l]) => <Chip key={v} label={l} active={pref === v} onPress={() => setPref(v)} />)}
        </View>
      </Card>
      <Card style={{ gap: 4 }}>
        <T bold>Profil</T>
        <T>{me?.profile.display_name}</T>
        <T muted>{me?.user.email}</T>
        <T muted size={12}>Mata uang dasar {me?.profile.base_currency} · zona waktu {me?.profile.timezone}</T>
        <T muted size={12}>Impor CSV, anggaran, dan hapus akun tersedia di versi web.</T>
      </Card>
      <Btn variant="danger" title="Keluar" onPress={() => Alert.alert('Keluar?', undefined, [{ text: 'Batal', style: 'cancel' }, { text: 'Keluar', onPress: signOut }])} />
      <T muted size={11} style={{ textAlign: 'center' }}>MyHepeng · Your Money, Your Control.</T>
    </ScrollView>
  );
}
