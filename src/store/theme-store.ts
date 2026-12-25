import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { ColorChoice, ThemeMode } from '@/theme/tokens';

interface ThemeState {
  themeMode: ThemeMode;
  colorChoice: ColorChoice;
  pureBlack: boolean;
  setThemeMode: (themeMode: ThemeMode) => void;
  setColorChoice: (colorChoice: ColorChoice) => void;
  setPureBlack: (pureBlack: boolean) => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      themeMode: 'system',
      colorChoice: 'graphite',
      pureBlack: false,

      setThemeMode: (themeMode) => set({ themeMode }),
      setColorChoice: (colorChoice) => set({ colorChoice }),
      setPureBlack: (pureBlack) => set({ pureBlack }),
    }),
    {
      name: 'markme-theme',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);