import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  DEFAULT_REMINDER_SETTINGS,
  type ReminderSettings,
} from '@/reminders/types';

interface ReminderState extends ReminderSettings {
  updateSettings: (patch: Partial<ReminderSettings>) => void;
  replaceSettings: (settings: ReminderSettings) => void;
  disableAll: () => void;
}

export const useReminderStore = create<ReminderState>()(
  persist(
    (set) => ({
      ...DEFAULT_REMINDER_SETTINGS,
      updateSettings: (patch) => set(patch),
      replaceSettings: (settings) => set(settings),
      disableAll: () =>
        set({ lectureEnabled: false, eveningEnabled: false, sundayEnabled: false }),
    }),
    {
      name: 'markme-reminders',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state): ReminderSettings => ({
        lectureEnabled: state.lectureEnabled,
        lectureMinutesBefore: state.lectureMinutesBefore,
        eveningEnabled: state.eveningEnabled,
        eveningMinute: state.eveningMinute,
        sundayEnabled: state.sundayEnabled,
        sundayMinute: state.sundayMinute,
      }),
    },
  ),
);

export function currentReminderSettings(): ReminderSettings {
  const state = useReminderStore.getState();
  return {
    lectureEnabled: state.lectureEnabled,
    lectureMinutesBefore: state.lectureMinutesBefore,
    eveningEnabled: state.eveningEnabled,
    eveningMinute: state.eveningMinute,
    sundayEnabled: state.sundayEnabled,
    sundayMinute: state.sundayMinute,
  };
}
