import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useTheme } from '@/lib/theme';

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  return <View style={[s.card, { backgroundColor: colors.surface, borderColor: colors.line }, style]}>{children}</View>;
}
export function T({ children, muted, bold, size = 14, color, style }: { children: ReactNode; muted?: boolean; bold?: boolean; size?: number; color?: string; style?: object }) {
  const { colors } = useTheme();
  return <Text style={[{ color: color ?? (muted ? colors.muted : colors.fg), fontSize: size, fontWeight: bold ? '600' : '400' }, style]}>{children}</Text>;
}
export function Btn({ title, onPress, variant = 'primary', disabled, style }: { title: string; onPress: () => void; variant?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; style?: ViewStyle }) {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? colors.accent : variant === 'danger' ? colors.danger : 'transparent';
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={[s.btn, { backgroundColor: bg, borderColor: variant === 'ghost' ? colors.line : bg, opacity: disabled ? 0.5 : 1 }, style]}>
      <Text style={{ color: variant === 'ghost' ? colors.fg : colors.accentFg, fontWeight: '600' }}>{title}</Text>
    </Pressable>
  );
}
export function Input({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <T muted size={12}>{label}</T>
      <TextInput placeholderTextColor={colors.muted} {...p} style={[s.input, { color: colors.fg, borderColor: colors.line, backgroundColor: colors.surface }]} />
      {hint ? <T muted size={12}>{hint}</T> : null}
    </View>
  );
}
export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[s.chip, { borderColor: active ? colors.accent : colors.line, backgroundColor: active ? colors.accent + '22' : 'transparent' }]}>
      <Text style={{ color: active ? colors.accent : colors.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
export const Loading = () => <View style={{ padding: 32 }}><ActivityIndicator /></View>;
export function ErrorText({ error }: { error: unknown }) {
  const { colors } = useTheme();
  return error ? <Text style={{ color: colors.danger, fontSize: 13 }}>{(error as Error).message ?? 'Terjadi kesalahan'}</Text> : null;
}
export function Badge({ label, tone }: { label: string; tone: 'ok' | 'warn' | 'muted' | 'bad' }) {
  const { colors } = useTheme();
  const c = tone === 'ok' ? colors.accent : tone === 'warn' ? colors.warn : tone === 'bad' ? colors.danger : colors.muted;
  return <Text style={{ color: c, backgroundColor: c + '22', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' }}>{label}</Text>;
}
export const connTone = (st: string): 'ok' | 'warn' | 'muted' | 'bad' => (st === 'connected' || st === 'syncing' ? 'ok' : st === 'pending_authorization' ? 'warn' : st === 'sync_failed' ? 'bad' : 'muted');
export const connLabel = (st: string) => ({ manual_only: 'Manual Only', connected: 'Connected', disconnected: 'Disconnected', pending_authorization: 'Pending Authorization', syncing: 'Syncing', sync_failed: 'Sync Failed', not_supported: 'Not Supported' } as Record<string, string>)[st] ?? st;

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 14 },
  btn: { borderWidth: 1, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  chip: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6 },
});
