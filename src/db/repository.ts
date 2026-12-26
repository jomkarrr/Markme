import type {
  AttendanceRecord,
  AttendanceStatus,
  CalendarEvent,
  CalendarEventType,
  CanonicalTimetable,
  Subject,
  SubjectKind,
  TimetableSlot,
  WeekPattern,
} from '@/domain/timetable';

import type { MarkMeBackup } from '@/backup/schema';

import { getDatabase } from './database';

interface SubjectRow {
  id: string;
  code: string;
  name: string;
  kind: SubjectKind;
  faculty: string;
  color: string;
  target_percent: number;
}

interface SlotRow {
  id: string;
  subject_id: string;
  day: number;
  start_minute: number;
  end_minute: number;
  room: string;
  group_name: string;
  slot_code: string | null;
  week_pattern: WeekPattern;
  confidence: number;
  warnings: string;
}

interface CalendarEventRow {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  type: CalendarEventType;
  note: string;
}

interface AttendanceRow {
  id: string;
  slot_id: string;
  subject_id: string;
  date: string;
  status: AttendanceStatus;
  updated_at: string;
}

export interface SubjectAttendanceCounts {
  subjectId: string;
  present: number;
  absent: number;
}

function parseWarnings(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export async function replaceTimetable(
  timetable: CanonicalTimetable,
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM attendance_records');
    await db.runAsync('DELETE FROM timetable_slots');
    await db.runAsync('DELETE FROM subjects');

    for (const subject of timetable.subjects) {
      await db.runAsync(
        `INSERT INTO subjects
          (id, code, name, kind, faculty, color, target_percent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        subject.id,
        subject.code,
        subject.name,
        subject.kind,
        subject.faculty,
        subject.color,
        subject.targetPercent,
        now,
        now,
      );
    }

    for (const slot of timetable.slots) {
      await db.runAsync(
        `INSERT INTO timetable_slots
          (id, subject_id, day, start_minute, end_minute, room, group_name,
           slot_code, week_pattern, confidence, warnings, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        slot.id,
        slot.subjectId,
        slot.day,
        slot.startMinute,
        slot.endMinute,
        slot.room,
        slot.group,
        slot.slotCode,
        slot.weekPattern,
        slot.confidence,
        JSON.stringify(slot.warnings),
        now,
        now,
      );
    }
  });
}

export async function getTimetable(): Promise<CanonicalTimetable> {
  const db = await getDatabase();

  const subjectRows = await db.getAllAsync<SubjectRow>(
    'SELECT * FROM subjects ORDER BY code, name',
  );

  const slotRows = await db.getAllAsync<SlotRow>(
    'SELECT * FROM timetable_slots ORDER BY day, start_minute',
  );

  const subjects: Subject[] = subjectRows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    kind: row.kind,
    faculty: row.faculty,
    color: row.color,
    targetPercent: row.target_percent,
  }));

  const slots: TimetableSlot[] = slotRows.map((row) => ({
    id: row.id,
    subjectId: row.subject_id,
    day: row.day,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    room: row.room,
    group: row.group_name,
    slotCode: row.slot_code,
    weekPattern: row.week_pattern,
    confidence: row.confidence,
    warnings: parseWarnings(row.warnings),
  }));

  return {
    version: 1,
    subjects,
    slots,
    warnings: [],
  };
}

export async function saveAttendance(
  slotId: string,
  subjectId: string,
  date: string,
  status: AttendanceStatus,
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO attendance_records
      (id, slot_id, subject_id, date, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(slot_id, date)
     DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    `${slotId}:${date}`,
    slotId,
    subjectId,
    date,
    status,
    now,
  );
}

export async function getAttendanceForDate(
  date: string,
): Promise<AttendanceRecord[]> {
  const db = await getDatabase();

  const rows = await db.getAllAsync<AttendanceRow>(
    'SELECT * FROM attendance_records WHERE date = ?',
    date,
  );

  return rows.map((row) => ({
    id: row.id,
    slotId: row.slot_id,
    subjectId: row.subject_id,
    date: row.date,
    status: row.status,
    updatedAt: row.updated_at,
  }));
}

export async function getSubjectAttendanceCounts(): Promise<
  SubjectAttendanceCounts[]
> {
  const db = await getDatabase();

  return db.getAllAsync<SubjectAttendanceCounts>(`
    SELECT
      subject_id AS subjectId,
      SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present,
      SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent
    FROM attendance_records
    WHERE NOT EXISTS (
      SELECT 1 FROM calendar_events
      WHERE calendar_events.type IN ('holiday', 'study-leave')
        AND attendance_records.date BETWEEN calendar_events.start_date
          AND calendar_events.end_date
    )
    GROUP BY subject_id
  `);
}

/**
 * Deletes the saved timetable and all attendance records from this device.
 * Calendar events and app settings/theme are intentionally kept.
 */
export async function clearTimetableData(): Promise<void> {
  const db = await getDatabase();

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM attendance_records');
    await db.runAsync('DELETE FROM timetable_slots');
    await db.runAsync('DELETE FROM subjects');
  });
}

function mapCalendarEvent(row: CalendarEventRow): CalendarEvent {
  return {
    id: row.id,
    title: row.title,
    startDate: row.start_date,
    endDate: row.end_date,
    type: row.type,
    note: row.note ?? '',
  };
}

export async function getCalendarEvents(): Promise<CalendarEvent[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<CalendarEventRow>(
    'SELECT * FROM calendar_events ORDER BY start_date, end_date, title',
  );
  return rows.map(mapCalendarEvent);
}

export async function getCalendarEventsForDate(
  date: string,
): Promise<CalendarEvent[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<CalendarEventRow>(
    `SELECT * FROM calendar_events
     WHERE ? BETWEEN start_date AND end_date
     ORDER BY start_date, title`,
    date,
  );
  return rows.map(mapCalendarEvent);
}

export async function saveCalendarEvent(event: CalendarEvent): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO calendar_events
      (id, title, start_date, end_date, type, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       start_date = excluded.start_date,
       end_date = excluded.end_date,
       type = excluded.type,
       note = excluded.note,
       updated_at = excluded.updated_at`,
    event.id,
    event.title,
    event.startDate,
    event.endDate,
    event.type,
    event.note,
    now,
    now,
  );
}

export async function deleteCalendarEvent(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM calendar_events WHERE id = ?', id);
}

export async function getAllAttendanceRecords(): Promise<AttendanceRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<AttendanceRow>(
    'SELECT * FROM attendance_records ORDER BY date, slot_id',
  );
  return rows.map((row) => ({
    id: row.id,
    slotId: row.slot_id,
    subjectId: row.subject_id,
    date: row.date,
    status: row.status,
    updatedAt: row.updated_at,
  }));
}

/**
 * Restores a validated backup in one transaction: timetable, attendance and
 * calendar events are fully replaced. Theme/reminder settings live in
 * AsyncStorage stores and are applied by the caller after this succeeds.
 */
export async function restoreBackupData(backup: MarkMeBackup): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM attendance_records');
    await db.runAsync('DELETE FROM timetable_slots');
    await db.runAsync('DELETE FROM subjects');
    await db.runAsync('DELETE FROM calendar_events');

    for (const subject of backup.timetable.subjects) {
      await db.runAsync(
        `INSERT INTO subjects
          (id, code, name, kind, faculty, color, target_percent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        subject.id,
        subject.code,
        subject.name,
        subject.kind,
        subject.faculty,
        subject.color,
        subject.targetPercent,
        now,
        now,
      );
    }

    for (const slot of backup.timetable.slots) {
      await db.runAsync(
        `INSERT INTO timetable_slots
          (id, subject_id, day, start_minute, end_minute, room, group_name,
           slot_code, week_pattern, confidence, warnings, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        slot.id,
        slot.subjectId,
        slot.day,
        slot.startMinute,
        slot.endMinute,
        slot.room,
        slot.group,
        slot.slotCode,
        slot.weekPattern,
        slot.confidence,
        JSON.stringify(slot.warnings),
        now,
        now,
      );
    }

    for (const record of backup.attendanceRecords) {
      await db.runAsync(
        `INSERT INTO attendance_records
          (id, slot_id, subject_id, date, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        record.id,
        record.slotId,
        record.subjectId,
        record.date,
        record.status,
        record.updatedAt,
      );
    }

    for (const event of backup.calendarEvents) {
      await db.runAsync(
        `INSERT INTO calendar_events
          (id, title, start_date, end_date, type, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        event.id,
        event.title,
        event.startDate,
        event.endDate,
        event.type,
        event.note,
        now,
        now,
      );
    }
  });
}
