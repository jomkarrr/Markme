import { z } from 'zod';

import type {
  AttendanceRecord,
  CalendarEvent,
  CanonicalTimetable,
} from '../domain/timetable.ts';
import type { ReminderSettings } from '../reminders/types.ts';
import type { ColorChoice, ThemeMode } from '../theme/tokens.ts';
import { isValidDateKey } from '../utils/date-time.ts';

export const BACKUP_FORMAT = 'markme-backup';
export const BACKUP_VERSION = 1;

export interface BackupThemeSettings {
  themeMode: ThemeMode;
  colorChoice: ColorChoice;
  pureBlack: boolean;
}

export interface MarkMeBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  timetable: CanonicalTimetable;
  attendanceRecords: AttendanceRecord[];
  calendarEvents: CalendarEvent[];
  theme: BackupThemeSettings;
  reminders: ReminderSettings;
}

export interface BackupSummary {
  exportedAt: string;
  subjects: number;
  lectures: number;
  attendanceRecords: number;
  calendarEvents: number;
}

const idSchema = z.string().trim().min(1).max(200);
const dateKeySchema = z
  .string()
  .refine(isValidDateKey, 'Expected a valid YYYY-MM-DD date');

const subjectSchema = z.object({
  id: idSchema,
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(200),
  kind: z.enum(['theory', 'lab', 'project', 'other']),
  faculty: z.string().max(200),
  color: z.string().min(1).max(50),
  targetPercent: z.number().finite().gt(0).lt(100),
});

const slotSchema = z.object({
  id: idSchema,
  subjectId: idSchema,
  day: z.number().int().min(1).max(7),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
  room: z.string().max(100),
  group: z.string().max(100),
  slotCode: z.string().max(100).nullable(),
  weekPattern: z.enum(['every', 'odd', 'even']),
  confidence: z.number().finite().min(0).max(1),
  warnings: z.array(z.string().max(500)).max(50),
});

const attendanceRecordSchema = z.object({
  id: idSchema,
  slotId: idSchema,
  subjectId: idSchema,
  date: dateKeySchema,
  status: z.enum(['present', 'absent', 'no-class', 'pending']),
  updatedAt: z.string().min(1).max(100),
});

const calendarEventSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(200),
  startDate: dateKeySchema,
  endDate: dateKeySchema,
  type: z.enum(['holiday', 'exam', 'study-leave', 'custom']),
  note: z.string().max(1000),
});

export const reminderSettingsSchema = z.object({
  lectureEnabled: z.boolean(),
  lectureMinutesBefore: z.number().int().min(0).max(180),
  eveningEnabled: z.boolean(),
  eveningMinute: z.number().int().min(0).max(1439),
  sundayEnabled: z.boolean(),
  sundayMinute: z.number().int().min(0).max(1439),
});

export const backupSchema = z
  .object({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(BACKUP_VERSION),
    exportedAt: z.string().min(1).max(100),
    timetable: z.object({
      version: z.literal(1),
      subjects: z.array(subjectSchema).max(500),
      slots: z.array(slotSchema).max(2000),
      warnings: z.array(z.string().max(500)).max(100),
    }),
    attendanceRecords: z.array(attendanceRecordSchema).max(100_000),
    calendarEvents: z.array(calendarEventSchema).max(5000),
    theme: z.object({
      themeMode: z.enum(['system', 'light', 'dark']),
      colorChoice: z.enum(['graphite', 'indigo', 'ocean', 'violet']),
      pureBlack: z.boolean(),
    }),
    reminders: reminderSettingsSchema,
  })
  .superRefine((backup, ctx) => {
    const subjectIds = new Set<string>();
    for (const subject of backup.timetable.subjects) {
      if (subjectIds.has(subject.id)) {
        ctx.addIssue({ code: 'custom', message: `Duplicate subject id: ${subject.id}` });
      }
      subjectIds.add(subject.id);
    }

    const slotById = new Map<string, (typeof backup.timetable.slots)[number]>();
    for (const slot of backup.timetable.slots) {
      if (slotById.has(slot.id)) {
        ctx.addIssue({ code: 'custom', message: `Duplicate lecture id: ${slot.id}` });
      }
      slotById.set(slot.id, slot);
      if (!subjectIds.has(slot.subjectId)) {
        ctx.addIssue({
          code: 'custom',
          message: `Lecture ${slot.id} references an unknown subject`,
        });
      }
      if (slot.endMinute <= slot.startMinute) {
        ctx.addIssue({
          code: 'custom',
          message: `Lecture ${slot.id} ends before it starts`,
        });
      }
    }

    const recordKeys = new Set<string>();
    for (const record of backup.attendanceRecords) {
      const slot = slotById.get(record.slotId);
      if (!slot) {
        ctx.addIssue({
          code: 'custom',
          message: `Attendance record ${record.id} references an unknown lecture`,
        });
      } else if (slot.subjectId !== record.subjectId) {
        ctx.addIssue({
          code: 'custom',
          message: `Attendance record ${record.id} has a mismatched subject`,
        });
      }
      const key = `${record.slotId}:${record.date}`;
      if (recordKeys.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate attendance record for ${key}`,
        });
      }
      recordKeys.add(key);
    }

    const eventIds = new Set<string>();
    for (const event of backup.calendarEvents) {
      if (eventIds.has(event.id)) {
        ctx.addIssue({ code: 'custom', message: `Duplicate calendar event id: ${event.id}` });
      }
      eventIds.add(event.id);
      if (event.endDate < event.startDate) {
        ctx.addIssue({
          code: 'custom',
          message: `Calendar event ${event.id} ends before it starts`,
        });
      }
    }
  });

export function createBackup(input: {
  timetable: CanonicalTimetable;
  attendanceRecords: AttendanceRecord[];
  calendarEvents: CalendarEvent[];
  theme: BackupThemeSettings;
  reminders: ReminderSettings;
  exportedAt?: string;
}): MarkMeBackup {
  const backup: MarkMeBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    timetable: input.timetable,
    attendanceRecords: input.attendanceRecords,
    calendarEvents: input.calendarEvents,
    theme: input.theme,
    reminders: input.reminders,
  };
  // Export only data that our own importer would accept.
  return backupSchema.parse(backup) as MarkMeBackup;
}

export function parseBackupText(text: string): MarkMeBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Ye file valid JSON nahi hai. MarkMe backup (.json) file choose karo.');
  }
  const result = backupSchema.safeParse(parsed);
  if (!result.success) {
    const first = result.error.issues[0];
    const where = first?.path.join('.') || 'backup';
    throw new Error(
      `Ye valid MarkMe backup nahi lag raha (${where}: ${first?.message ?? 'invalid data'}).`,
    );
  }
  return result.data as MarkMeBackup;
}

export function summarizeBackup(backup: MarkMeBackup): BackupSummary {
  return {
    exportedAt: backup.exportedAt,
    subjects: backup.timetable.subjects.length,
    lectures: backup.timetable.slots.length,
    attendanceRecords: backup.attendanceRecords.length,
    calendarEvents: backup.calendarEvents.length,
  };
}
