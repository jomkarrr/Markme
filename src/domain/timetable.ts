export type SubjectKind = 'theory' | 'lab' | 'project' | 'other';

export type WeekPattern = 'every' | 'odd' | 'even';

export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'no-class'
  | 'pending';

export interface Subject {
  id: string;
  code: string;
  name: string;
  kind: SubjectKind;
  faculty: string;
  color: string;
  targetPercent: number;
}

export interface TimetableSlot {
  id: string;
  subjectId: string;
  day: number; // 1 = Monday, 7 = Sunday
  startMinute: number; // Minutes from midnight
  endMinute: number;
  room: string;
  group: string;
  slotCode: string | null;
  weekPattern: WeekPattern;
  confidence: number;
  warnings: string[];
}

export interface CanonicalTimetable {
  version: 1;
  subjects: Subject[];
  slots: TimetableSlot[];
  warnings: string[];
}

export interface AttendanceRecord {
  id: string;
  slotId: string;
  subjectId: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  updatedAt: string;
}
export type CalendarEventType = 'holiday' | 'exam' | 'study-leave' | 'custom';

export interface CalendarEvent {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, inclusive
  type: CalendarEventType;
  note: string;
}
