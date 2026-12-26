import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import {
  getAllAttendanceRecords,
  getCalendarEvents,
  getTimetable,
} from '@/db/repository';
import { currentReminderSettings } from '@/store/reminder-store';
import { useThemeStore } from '@/store/theme-store';
import { toDateKey } from '@/utils/date-time';

import { createBackup, parseBackupText, type MarkMeBackup } from './schema';

const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

/**
 * Builds a versioned JSON backup from local data and opens the system share
 * sheet so the user can save it wherever they like (Drive, Files, WhatsApp…).
 * Nothing is uploaded by MarkMe itself.
 */
export async function exportBackup(): Promise<void> {
  const [timetable, attendanceRecords, calendarEvents] = await Promise.all([
    getTimetable(),
    getAllAttendanceRecords(),
    getCalendarEvents(),
  ]);
  const theme = useThemeStore.getState();
  const backup = createBackup({
    timetable,
    attendanceRecords,
    calendarEvents,
    theme: {
      themeMode: theme.themeMode,
      colorChoice: theme.colorChoice,
      pureBlack: theme.pureBlack,
    },
    reminders: currentReminderSettings(),
  });

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Is device par file sharing available nahi hai.');
  }

  const file = new File(Paths.cache, `markme-backup-${toDateKey(new Date())}.json`);
  await file.write(JSON.stringify(backup, null, 2));
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'MarkMe backup save karo',
    UTI: 'public.json',
  });
}

/**
 * Picks a backup JSON file and validates it. Returns null on cancel.
 * Nothing is restored until the user confirms the preview in Settings.
 */
export async function pickBackupFile(): Promise<MarkMeBackup | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', 'application/octet-stream'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  if (asset.size !== undefined && asset.size > MAX_BACKUP_BYTES) {
    throw new Error('Ye file 10 MB se badi hai. MarkMe backup file hi choose karo.');
  }
  const file = new File(asset.uri);
  if (file.size > MAX_BACKUP_BYTES) {
    throw new Error('Ye file 10 MB se badi hai. MarkMe backup file hi choose karo.');
  }
  const text = await file.text();
  return parseBackupText(text);
}
