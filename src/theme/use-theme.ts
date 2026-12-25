import { useColorScheme } from 'react-native';

import { useThemeStore } from '@/store/theme-store';
import {
  getThemeColors,
  type ResolvedTheme,
  type ThemeColors,
} from './tokens';

interface UseThemeResult {
  colors: ThemeColors;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
}

export function useTheme(): UseThemeResult {
  const systemColorScheme = useColorScheme();

  const themeMode = useThemeStore((state) => state.themeMode);
  const colorChoice = useThemeStore((state) => state.colorChoice);
  const pureBlack = useThemeStore((state) => state.pureBlack);

  const resolvedTheme: ResolvedTheme =
    themeMode === 'system'
      ? systemColorScheme === 'dark'
        ? 'dark'
        : 'light'
      : themeMode;

  return {
    colors: getThemeColors(resolvedTheme, colorChoice, pureBlack),
    resolvedTheme,
    isDark: resolvedTheme === 'dark',
  };
}