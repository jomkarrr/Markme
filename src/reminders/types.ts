export interface ReminderSettings {
  lectureEnabled: boolean;
  lectureMinutesBefore: number;
  eveningEnabled: boolean;
  /** Minutes from midnight, local time. */
  eveningMinute: number;
  sundayEnabled: boolean;
  /** Minutes from midnight, local time. */
  sundayMinute: number;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  lectureEnabled: false,
  lectureMinutesBefore: 10,
  eveningEnabled: false,
  eveningMinute: 20 * 60,
  sundayEnabled: false,
  sundayMinute: 10 * 60,
};

export type PlannedReminderKind = 'lecture' | 'evening' | 'sunday';

export interface PlannedReminder {
  identifier: string;
  kind: PlannedReminderKind;
  date: Date;
  title: string;
  body: string;
}
