import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { Pressable } from 'react-native';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { useTheme } from '@/lib/theme';

export default function TabsLayout() {
  const { colors } = useTheme();
  const router = useRouter();
  useRealtimeSync();
  const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: string; size: number }) => <Ionicons name={name} color={color} size={size} />;
  return (
    <>
      <Tabs screenOptions={{ headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.fg, tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 62, paddingBottom: 8 }, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.muted }}>
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home-outline') }} />
        <Tabs.Screen name="transactions" options={{ title: 'Transactions', tabBarIcon: icon('swap-horizontal-outline') }} />
        <Tabs.Screen name="wallets" options={{ title: 'Wallets', tabBarIcon: icon('wallet-outline') }} />
        <Tabs.Screen name="analytics" options={{ title: 'Analytics', tabBarIcon: icon('bar-chart-outline') }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('settings-outline') }} />
      </Tabs>
      {/* tombol cepat transaksi baru */}
      <Pressable accessibilityLabel="Tambah transaksi" onPress={() => router.push('/add-transaction')}
        style={{ position: 'absolute', right: 18, bottom: 78, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', elevation: 6 }}>
        <Ionicons name="add" size={30} color={colors.accentFg} />
      </Pressable>
    </>
  );
}
