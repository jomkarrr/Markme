import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import {
  getAllAttendanceRecords,
  getCalendarEvents,
  getTimetable,
} from '@/db/repository';
import { currentAppDefaults } from '@/store/defaults-store';
import { currentReminderSettings } from '@/store/reminder-store';

import { planReminders } from './planner';
import type { ReminderSettings } from './types';

export const REMINDER_CHANNEL_ID = 'markme-reminders';

let handlerConfigured = false;
let refreshQueue: Promise<unknown> = Promise.resolve();

function configureHandler() {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: 'MarkMe reminders',
    description: 'Lecture, attendance marking and weekly summary reminders',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 200, 100, 200],
    lightColor: '#4F46E5',
  });
}

/**
 * Requests notification permission. Call this only from an explicit user
 * action (enabling a reminder toggle), never on app start.
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  configureHandler();
  await ensureAndroidChannel();
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export async function cancelAllReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  configureHandler();
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export interface RefreshRemindersResult {
  scheduled: number;
  permissionGranted: boolean;
}

async function refreshRemindersInternal(
  settingsOverride?: ReminderSettings,
): Promise<RefreshRemindersResult> {
  if (Platform.OS === 'web') return { scheduled: 0, permissionGranted: false };
  configureHandler();

  const settings = settingsOverride ?? currentReminderSettings();
  const anyEnabled =
    settings.lectureEnabled || settings.eveningEnabled || settings.sundayEnabled;

  // MarkMe only ever schedules its own local reminders, so cancelling all
  // scheduled notifications is the clean way to replace the rolling plan.
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!anyEnabled) return { scheduled: 0, permissionGranted: false };

  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return { scheduled: 0, permissionGranted: false };

  await ensureAndroidChannel();
  const [timetable, calendarEvents, attendanceRecords] = await Promise.all([
    getTimetable(),
    getCalendarEvents(),
    getAllAttendanceRecords(),
  ]);
  const planned = planReminders({
    timetable,
    calendarEvents,
    attendanceRecords,
    settings,
    defaultTargetPercent: currentAppDefaults().defaultTargetPercent,
  });

  for (const reminder of planned) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.identifier,
      content: {
        title: reminder.title,
        body: reminder.body,
        data: { kind: reminder.kind },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.date,
        channelId: REMINDER_CHANNEL_ID,
      },
    });
  }
  return { scheduled: planned.length, permissionGranted: true };
}

/**
 * Rebuilds the rolling 14-day local-notification plan from the current
 * timetable, calendar, attendance and reminder settings. Safe to call after
 * any save path or on app foreground; calls are serialized.
 */
export function refreshReminders(
  settingsOverride?: ReminderSettings,
): Promise<RefreshRemindersResult> {
  const run = refreshQueue.then(() => refreshRemindersInternal(settingsOverride));
  refreshQueue = run.catch(() => undefined);
  return run;
}
