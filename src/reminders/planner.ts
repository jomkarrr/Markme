import { sanitizeTargetPercent } from '../domain/app-defaults.ts';
import { calculateAttendance } from '../domain/attendance.ts';
import type {
  AttendanceRecord,
  CalendarEvent,
  CanonicalTimetable,
} from '../domain/timetable.ts';
import { canonicalDay, formatPercent, formatTime, toDateKey } from '../utils/date-time.ts';
import type { PlannedReminder, ReminderSettings } from './types.ts';

/**
 * Concrete one-off notifications are scheduled for a rolling horizon instead
 * of weekly repeating triggers, so holidays / study-leave and already-marked
 * lectures can be excluded. The scheduler refreshes this plan on app open and
 * after timetable/calendar/attendance/settings changes. The cap stays below
 * the iOS 64-pending-notification limit.
 */
export const REMINDER_HORIZON_DAYS = 14;
export const MAX_PLANNED_REMINDERS = 60;

export interface ReminderPlanInput {
  timetable: CanonicalTimetable;
  calendarEvents: CalendarEvent[];
  attendanceRecords: AttendanceRecord[];
  settings: ReminderSettings;
  /** Overall-attendance target; subject targets are not changed. */
  defaultTargetPercent?: number;
  now?: Date;
  horizonDays?: number;
}

function dateAtMinute(base: Date, minute: number): Date {
  const date = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  date.setMinutes(minute);
  return date;
}

function isNoClassDate(events: CalendarEvent[], dateKey: string): boolean {
  return events.some(
    (event) =>
      (event.type === 'holiday' || event.type === 'study-leave') &&
      dateKey >= event.startDate &&
      dateKey <= event.endDate,
  );
}

export function planReminders(input: ReminderPlanInput): PlannedReminder[] {
  const now = input.now ?? new Date();
  const horizonDays = input.horizonDays ?? REMINDER_HORIZON_DAYS;
  const { settings, timetable, calendarEvents } = input;
  const subjectById = new Map(timetable.subjects.map((subject) => [subject.id, subject]));
  const markedKeys = new Set(
    input.attendanceRecords
      .filter((record) => record.status !== 'pending')
      .map((record) => `${record.slotId}:${record.date}`),
  );

  const lectureAndEvening: PlannedReminder[] = [];
  const sunday: PlannedReminder[] = [];

  for (let offset = 0; offset < horizonDays; offset += 1) {
    const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const dateKey = toDateKey(dayDate);
    const slots = timetable.slots
      .filter((slot) => slot.day === canonicalDay(dayDate))
      .sort((a, b) => a.startMinute - b.startMinute);
    const noClass = isNoClassDate(calendarEvents, dateKey);

    if (!noClass && settings.lectureEnabled) {
      for (const slot of slots) {
        const trigger = dateAtMinute(
          dayDate,
          slot.startMinute - settings.lectureMinutesBefore,
        );
        if (trigger.getTime() <= now.getTime() + 30_000) continue;
        const subject = subjectById.get(slot.subjectId);
        const name = subject ? `${subject.code} ${subject.name}` : 'Lecture';
        lectureAndEvening.push({
          identifier: `markme-lecture-${dateKey}-${slot.id}`,
          kind: 'lecture',
          date: trigger,
          title: `Next lecture in ${settings.lectureMinutesBefore} min`,
          body: `${name} • ${formatTime(slot.startMinute)} • ${slot.room}`,
        });
      }
    }

    if (!noClass && settings.eveningEnabled && slots.length > 0) {
      const pending = slots.filter((slot) => !markedKeys.has(`${slot.id}:${dateKey}`));
      const trigger = dateAtMinute(dayDate, settings.eveningMinute);
      if (pending.length > 0 && trigger.getTime() > now.getTime() + 30_000) {
        lectureAndEvening.push({
          identifier: `markme-evening-${dateKey}`,
          kind: 'evening',
          date: trigger,
          title: 'Attendance marking pending hai',
          body: `Aaj ke ${pending.length} lecture${pending.length === 1 ? '' : 's'} mark karna baki hai.`,
        });
      }
    }
  }

  if (settings.sundayEnabled) {
    // Overall counts exclude holiday/study-leave dates, matching the app.
    const counted = input.attendanceRecords.filter(
      (record) => !isNoClassDate(calendarEvents, record.date),
    );
    const present = counted.filter((record) => record.status === 'present').length;
    const absent = counted.filter((record) => record.status === 'absent').length;
    const targetPercent = sanitizeTargetPercent(input.defaultTargetPercent);
    const summary = calculateAttendance(present, absent, targetPercent);
    const decision =
      summary.percentage === null
        ? 'Abhi attendance data nahi hai.'
        : summary.mustAttend > 0
          ? `${targetPercent}% ke liye next ${summary.mustAttend} lectures attend karne honge.`
          : summary.canSkip > 0
            ? `Tum ${summary.canSkip} lecture${summary.canSkip === 1 ? '' : 's'} safely skip kar sakte ho.`
            : 'Careful zone: next lecture miss mat karo.';
    const body = `Overall ${formatPercent(summary.percentage)} (${present} present, ${absent} absent). ${decision}`;

    // Next four Sundays within/just beyond the horizon.
    for (let offset = 0; offset < horizonDays + 14 && sunday.length < 4; offset += 1) {
      const dayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      if (canonicalDay(dayDate) !== 7) continue;
      const trigger = dateAtMinute(dayDate, settings.sundayMinute);
      if (trigger.getTime() <= now.getTime() + 30_000) continue;
      sunday.push({
        identifier: `markme-sunday-${toDateKey(dayDate)}`,
        kind: 'sunday',
        date: trigger,
        title: 'MarkMe weekly summary',
        body,
      });
    }
  }

  lectureAndEvening.sort((a, b) => a.date.getTime() - b.date.getTime());
  const capped = lectureAndEvening.slice(
    0,
    Math.max(0, MAX_PLANNED_REMINDERS - sunday.length),
  );
  return [...capped, ...sunday].sort((a, b) => a.date.getTime() - b.date.getTime());
}
