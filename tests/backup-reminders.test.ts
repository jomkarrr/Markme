import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createBackup,
  parseBackupText,
  summarizeBackup,
} from '../src/backup/schema.ts';
import type {
  AttendanceRecord,
  CalendarEvent,
  CanonicalTimetable,
} from '../src/domain/timetable.ts';
import { planReminders } from '../src/reminders/planner.ts';
import { DEFAULT_REMINDER_SETTINGS } from '../src/reminders/types.ts';

const timetable: CanonicalTimetable = {
  version: 1,
  subjects: [
    {
      id: 'dsa',
      code: 'CSE2001',
      name: 'Data Structures',
      kind: 'theory',
      faculty: 'Dr. Sharma',
      color: '#4F46E5',
      targetPercent: 75,
    },
  ],
  slots: [
    {
      id: 'mon-dsa',
      subjectId: 'dsa',
      day: 1,
      startMinute: 540,
      endMinute: 600,
      room: 'AB1-101',
      group: 'All',
      slotCode: null,
      weekPattern: 'every',
      confidence: 1,
      warnings: [],
    },
    {
      id: 'tue-dsa',
      subjectId: 'dsa',
      day: 2,
      startMinute: 540,
      endMinute: 600,
      room: 'AB1-101',
      group: 'All',
      slotCode: null,
      weekPattern: 'every',
      confidence: 1,
      warnings: [],
    },
  ],
  warnings: [],
};

const attendanceRecords: AttendanceRecord[] = [
  {
    id: 'mon-dsa:2026-12-21',
    slotId: 'mon-dsa',
    subjectId: 'dsa',
    date: '2026-12-21',
    status: 'present',
    updatedAt: '2026-12-21T10:00:00.000Z',
  },
];

const calendarEvents: CalendarEvent[] = [
  {
    id: 'holiday-1',
    title: 'Holiday',
    startDate: '2026-12-29',
    endDate: '2026-12-29',
    type: 'holiday',
    note: '',
  },
];

function sampleBackup() {
  return createBackup({
    timetable,
    attendanceRecords,
    calendarEvents,
    theme: { themeMode: 'dark', colorChoice: 'ocean', pureBlack: true },
    reminders: {
      ...DEFAULT_REMINDER_SETTINGS,
      lectureEnabled: true,
      eveningEnabled: true,
      sundayEnabled: true,
    },
    exportedAt: '2026-12-26T10:00:00.000Z',
  });
}

test('backup round-trips through JSON with summary counts', () => {
  const backup = sampleBackup();
  const restored = parseBackupText(JSON.stringify(backup));
  assert.deepEqual(restored, backup);
  assert.deepEqual(summarizeBackup(restored), {
    exportedAt: '2026-12-26T10:00:00.000Z',
    subjects: 1,
    lectures: 2,
    attendanceRecords: 1,
    calendarEvents: 1,
  });
});

test('backup parser rejects non-JSON and wrong format', () => {
  assert.throws(() => parseBackupText('not json'), /valid JSON/);
  assert.throws(
    () => parseBackupText(JSON.stringify({ format: 'other', version: 1 })),
    /valid MarkMe backup/,
  );
});

test('backup parser rejects broken references and duplicate attendance', () => {
  const backup = sampleBackup();
  const broken = {
    ...backup,
    attendanceRecords: [
      ...backup.attendanceRecords,
      { ...backup.attendanceRecords[0], id: 'dup' },
    ],
  };
  assert.throws(() => parseBackupText(JSON.stringify(broken)), /Duplicate attendance/);

  const unknownSlot = {
    ...backup,
    attendanceRecords: [{ ...backup.attendanceRecords[0], slotId: 'missing' }],
  };
  assert.throws(() => parseBackupText(JSON.stringify(unknownSlot)), /unknown lecture/);
});

test('reminder planner skips holidays, marked lectures and past triggers', () => {
  // Saturday 2026-12-26 08:00 local. Monday 28th has a lecture; Tuesday 29th
  // is a holiday, so its lecture/evening reminders must be skipped.
  const now = new Date(2026, 11, 26, 8, 0);
  const planned = planReminders({
    timetable,
    calendarEvents,
    attendanceRecords: [
      ...attendanceRecords,
      {
        id: 'mon-dsa:2026-12-28',
        slotId: 'mon-dsa',
        subjectId: 'dsa',
        date: '2026-12-28',
        status: 'present',
        updatedAt: '2026-12-26T08:00:00.000Z',
      },
    ],
    settings: {
      ...DEFAULT_REMINDER_SETTINGS,
      lectureEnabled: true,
      lectureMinutesBefore: 10,
      eveningEnabled: true,
      eveningMinute: 20 * 60,
      sundayEnabled: true,
      sundayMinute: 10 * 60,
    },
    now,
    horizonDays: 7,
  });

  const lectureDates = planned
    .filter((reminder) => reminder.kind === 'lecture')
    .map((reminder) => reminder.identifier);
  assert.ok(lectureDates.includes('markme-lecture-2026-12-28-mon-dsa'));
  assert.ok(!lectureDates.some((id) => id.includes('2026-12-29')));

  // Monday evening is fully marked, Tuesday is a holiday: no evening reminder
  // for either date in this horizon.
  const eveningIds = planned
    .filter((reminder) => reminder.kind === 'evening')
    .map((reminder) => reminder.identifier);
  assert.ok(!eveningIds.includes('markme-evening-2026-12-28'));
  assert.ok(!eveningIds.includes('markme-evening-2026-12-29'));

  const sunday = planned.filter((reminder) => reminder.kind === 'sunday');
  assert.ok(sunday.length >= 1);
  assert.match(sunday[0].body, /Overall/);
  assert.ok(planned.every((reminder) => reminder.date.getTime() > now.getTime()));
});

test('reminder planner returns nothing when all toggles are off', () => {
  const planned = planReminders({
    timetable,
    calendarEvents,
    attendanceRecords,
    settings: DEFAULT_REMINDER_SETTINGS,
    now: new Date(2026, 11, 26, 8, 0),
  });
  assert.deepEqual(planned, []);
});
