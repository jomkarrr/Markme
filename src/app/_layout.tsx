import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { refreshReminders } from '@/reminders/scheduler';
import { useTheme } from '@/theme/use-theme';

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const { colors, isDark } = useTheme();
  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.card,
      text: colors.textPrimary,
      border: colors.border,
      notification: colors.danger,
    },
  };

  // Keep the rolling 14-day local reminder plan fresh. This never requests
  // permission; that only happens when the user enables a reminder.
  useEffect(() => {
    const refresh = () => {
      refreshReminders().catch(() => undefined);
    };
    const timer = setTimeout(refresh, 1500);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return (
    <ThemeProvider value={navigationTheme}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <AnimatedSplashOverlay />
        <AppTabs />
      </View>
    </ThemeProvider>
  );
}
