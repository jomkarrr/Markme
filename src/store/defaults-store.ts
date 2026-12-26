import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  DEFAULT_APP_DEFAULTS,
  sanitizeAppDefaults,
  sanitizeLectureDuration,
  sanitizeTargetPercent,
  type AppDefaults,
} from '@/domain/app-defaults';

interface DefaultsState extends AppDefaults {
  setDefaultTargetPercent: (targetPercent: number) => void;
  setDefaultLectureDurationMinutes: (durationMinutes: number) => void;
}

export const useDefaultsStore = create<DefaultsState>()(
  persist(
    (set) => ({
      ...DEFAULT_APP_DEFAULTS,
      setDefaultTargetPercent: (targetPercent) =>
        set({ defaultTargetPercent: sanitizeTargetPercent(targetPercent) }),
      setDefaultLectureDurationMinutes: (durationMinutes) =>
        set({
          defaultLectureDurationMinutes: sanitizeLectureDuration(durationMinutes),
        }),
    }),
    {
      name: 'markme-defaults',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state): AppDefaults => ({
        defaultTargetPercent: state.defaultTargetPercent,
        defaultLectureDurationMinutes: state.defaultLectureDurationMinutes,
      }),
      merge: (persisted, current) => ({
        ...current,
        ...sanitizeAppDefaults(persisted as Partial<AppDefaults> | undefined),
      }),
    },
  ),
);

export function currentAppDefaults(): AppDefaults {
  const state = useDefaultsStore.getState();
  return sanitizeAppDefaults(state);
}
