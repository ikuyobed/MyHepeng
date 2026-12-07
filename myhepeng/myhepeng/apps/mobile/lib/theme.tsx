import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

export interface Palette { bg: string; surface: string; fg: string; muted: string; line: string; accent: string; accentFg: string; danger: string; warn: string }
const light: Palette = { bg: '#f4f6f8', surface: '#ffffff', fg: '#0b1b34', muted: '#64748b', line: '#e2e8f0', accent: '#10b981', accentFg: '#ffffff', danger: '#ef4444', warn: '#f59e0b' };
const dark: Palette = { bg: '#0a1221', surface: '#1c212c', fg: '#f8fafc', muted: '#94a3b8', line: '#2c3444', accent: '#10b981', accentFg: '#ffffff', danger: '#ef4444', warn: '#f59e0b' };

export type ThemePref = 'light' | 'dark' | 'system';
const Ctx = createContext<{ pref: ThemePref; setPref: (p: ThemePref) => void; colors: Palette; isDark: boolean }>({ pref: 'system', setPref: () => {}, colors: light, isDark: false });
export const useTheme = () => useContext(Ctx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');
  useEffect(() => { SecureStore.getItemAsync('myhepeng-theme').then((v) => v && setPrefState(v as ThemePref)); }, []);
  const setPref = useCallback((p: ThemePref) => { setPrefState(p); SecureStore.setItemAsync('myhepeng-theme', p); }, []);
  const isDark = pref === 'dark' || (pref === 'system' && system === 'dark');
  return <Ctx.Provider value={{ pref, setPref, colors: isDark ? dark : light, isDark }}>{children}</Ctx.Provider>;
}
