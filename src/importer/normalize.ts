import type {
  CanonicalTimetable,
  Subject,
  SubjectKind,
  TimetableSlot,
} from '../domain/timetable.ts';
import {
  sanitizeLectureDuration,
  sanitizeTargetPercent,
} from '../domain/app-defaults.ts';
import type { Grid, ImportOptions } from './types.ts';

export const clean = (value: unknown): string =>
  String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

export const cleanGrid = (grid: unknown[][]): Grid =>
  grid.map((row) => row.map(clean)).filter((row) => row.some(Boolean));

const DAY_ALIASES: Record<string, number> = {
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
  sun: 7,
  sunday: 7,
};

/** Canonical MarkMe day: 1 = Monday ... 7 = Sunday. */
export function parseDay(value: string): number | null {
  const key = clean(value).toLowerCase().replace(/[^a-z]/g, '');
  return DAY_ALIASES[key] ?? null;
}

export function parseDays(value: string): number[] {
  const found = new Set<number>();
  for (const token of clean(value).toLowerCase().split(/[^a-z]+/)) {
    const day = DAY_ALIASES[token];
    if (day) found.add(day);
  }
  return [...found].sort((a, b) => a - b);
}

function toMinute(
  hourRaw: string,
  minuteRaw: string | undefined,
  meridiem?: string,
): number {
  let hour = Number(hourRaw);
  const minute = Number(minuteRaw ?? 0);
  const mer = meridiem?.toLowerCase();
  if (mer === 'pm' && hour < 12) hour += 12;
  if (mer === 'am' && hour === 12) hour = 0;
  return hour * 60 + minute;
}

export interface TimeRange {
  startMinute: number;
  endMinute: number;
  inferredEnd: boolean;
}

export function parseTimeRange(value: string, defaultDuration = 60): TimeRange | null {
  const text = clean(value).replace(/[–—]/g, '-');
  const range = text.match(
    /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*-\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
  );
  if (range) {
    const [, sh, sm, smer, eh, em, emer] = range;
    let start = toMinute(sh, sm, smer ?? emer);
    let end = toMinute(eh, em, emer ?? smer);
    // Common college shorthand: 2-3 means 14:00-15:00, 11-12 means 11:00-12:00.
    if (!smer && !emer) {
      if (Number(sh) >= 1 && Number(sh) <= 7) start += 12 * 60;
      if (Number(eh) >= 1 && Number(eh) <= 7) end += 12 * 60;
      if (end <= start && Number(eh) === 12) end = 12 * 60;
    }
    if (end > start && end - start <= 8 * 60) {
      return { startMinute: start, endMinute: end, inferredEnd: false };
    }
  }
  const single = text.match(/(?:^|\s)(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (single) {
    const start = toMinute(single[1], single[2], single[3]);
    return {
      startMinute: start,
      endMinute: start + sanitizeLectureDuration(defaultDuration),
      inferredEnd: true,
    };
  }
  return null;
}

export const isTimeLike = (value: string): boolean => parseTimeRange(value) !== null;

const slug = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'subject';

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((word) => word[0]?.toUpperCase())
    .join('') || 'SUB';

const PALETTE = ['#4F46E5', '#006C4B', '#A14002', '#BD0047', '#00696E', '#7C3AED', '#0369A1'];

export interface ParsedCell {
  code: string;
  name: string;
  kind: SubjectKind;
  room: string;
  faculty: string;
  warnings: string[];
}

/**
 * Pulls subject identity out of one timetable cell such as
 * "CSE2001 Data Structures / AB1-101 / Dr. Sharma".
 * Missing pieces are defaulted (room -> TBA) and flagged in warnings
 * instead of being silently invented.
 */
export function parseSubjectCell(raw: string): ParsedCell | null {
  const text = clean(raw);
  if (!text || /^(lunch|break|recess|free|holiday|-|—)$/i.test(text)) return null;
  const warnings: string[] = [];
  const parts = text.split(/\n|\s+\/\s+|\s+\|\s+/).map(clean).filter(Boolean);
  let joined = parts.join(' / ');

  const codeMatch = joined.match(/\b[A-Z]{2,5}\s?\d{3,5}[A-Z]?\b/);
  const code = codeMatch ? codeMatch[0].replace(/\s+/g, '') : '';
  if (codeMatch) joined = joined.replace(codeMatch[0], ' ').replace(/\s+\/\s+/g, ' / ');

  let room = '';
  const roomMatch =
    joined.match(
      /\b(?:room|venue|hall)?\s*[:\-]?\s*((?:AB|CB|MB|TB|LH|CR|Lab|LAB)[-\s]?\d{1,4}(?:-\d{1,4})?)\b/i,
    ) ?? joined.match(/\b([A-Z]{1,3}\d?-\d{2,4})\b/);
  if (roomMatch) {
    room = clean(roomMatch[1]).replace(/^lab/i, 'Lab');
    joined = joined.replace(roomMatch[0], ' ');
  }

  let faculty = '';
  const facultyMatch = joined.match(
    /\b((?:Dr|Prof|Mr|Ms|Mrs)\.?\s+[A-Z][A-Za-z.]+(?:\s+[A-Z][A-Za-z.]+){0,2})\b/,
  );
  if (facultyMatch) {
    faculty = clean(facultyMatch[1]);
    joined = joined.replace(facultyMatch[0], ' ');
  }

  let name = clean(joined.replace(/\s+\/\s+/g, ' ').replace(/^[-–—:]+|[-–—:]+$/g, ''));
  if (!name && code) name = code;
  if (!name) return null;

  const lower = `${name} ${code}`.toLowerCase();
  const kind: SubjectKind = /\blab\b|laboratory/.test(lower)
    ? 'lab'
    : /\bproject\b/.test(lower)
      ? 'project'
      : 'theory';
  if (!code) warnings.push('Subject code auto-generated');
  if (!room) warnings.push('Room auto-filled as TBA');
  return { code, name, kind, room: room || 'TBA', faculty, warnings };
}

export interface RawSlot {
  cell: ParsedCell;
  day: number;
  startMinute: number;
  endMinute: number;
  group?: string;
  slotCode?: string | null;
  confidence: number;
  warnings?: string[];
}

/** Long blocks with no explicit kind are almost always labs. */
function effectiveKind(raw: RawSlot): SubjectKind {
  if (raw.cell.kind === 'theory' && raw.endMinute - raw.startMinute >= 100) {
    return 'lab';
  }
  return raw.cell.kind;
}

const identity = (slot: RawSlot): string => {
  const kind = effectiveKind(slot);
  return slot.cell.code
    ? `${slot.cell.code}_${kind}`
    : `${slug(slot.cell.name)}_${kind}`;
};

/**
 * Converts adapter output into the canonical MarkMe format: deterministic
 * subject/slot IDs, adjacent identical periods merged (merged Excel lab
 * spans), exact duplicates dropped, subjects and slots sorted.
 */
export function buildCanonical(
  rawSlots: RawSlot[],
  globalWarnings: string[] = [],
  options: ImportOptions = {},
): CanonicalTimetable {
  const defaultTargetPercent = sanitizeTargetPercent(options.defaultTargetPercent);
  const subjects = new Map<string, Subject>();
  const slots: TimetableSlot[] = [];

  const sorted = [...rawSlots].sort(
    (a, b) =>
      a.day - b.day ||
      a.startMinute - b.startMinute ||
      identity(a).localeCompare(identity(b)),
  );
  const merged: RawSlot[] = [];
  for (const slot of sorted) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.day === slot.day &&
      prev.endMinute === slot.startMinute &&
      identity(prev) === identity(slot) &&
      (prev.group ?? 'All') === (slot.group ?? 'All')
    ) {
      prev.endMinute = slot.endMinute;
      prev.confidence = Math.min(prev.confidence, slot.confidence);
      prev.warnings = [...new Set([...(prev.warnings ?? []), ...(slot.warnings ?? [])])];
    } else {
      merged.push({ ...slot, warnings: [...(slot.warnings ?? [])] });
    }
  }

  for (const raw of merged) {
    const subjectKey = identity(raw);
    let subject = subjects.get(subjectKey);
    if (!subject) {
      let generatedCode = raw.cell.code || initials(raw.cell.name);
      if (!raw.cell.code) {
        const used = new Set([...subjects.values()].map((s) => s.code));
        let suffix = 2;
        while (used.has(generatedCode)) {
          generatedCode = `${initials(raw.cell.name)}${suffix++}`;
        }
      }
      subject = {
        id: `sub_${slug(subjectKey)}`,
        code: generatedCode,
        name: raw.cell.name,
        kind: effectiveKind(raw),
        faculty: raw.cell.faculty,
        color: PALETTE[subjects.size % PALETTE.length],
        targetPercent: defaultTargetPercent,
      };
      subjects.set(subjectKey, subject);
    } else if (!subject.faculty && raw.cell.faculty) {
      subject.faculty = raw.cell.faculty;
    }

    const group = raw.group || 'All';
    const warnings = [...new Set([...raw.cell.warnings, ...(raw.warnings ?? [])])];
    const id = `slot_${raw.day}_${raw.startMinute}_${raw.endMinute}_${slug(subjectKey)}_${slug(group)}`;
    if (!slots.some((s) => s.id === id)) {
      slots.push({
        id,
        subjectId: subject.id,
        day: raw.day,
        startMinute: raw.startMinute,
        endMinute: raw.endMinute,
        room: raw.cell.room,
        group,
        slotCode: raw.slotCode ?? null,
        weekPattern: 'every',
        confidence: Number(raw.confidence.toFixed(2)),
        warnings,
      });
    }
  }

  slots.sort((a, b) => a.day - b.day || a.startMinute - b.startMinute);
  return {
    version: 1,
    subjects: [...subjects.values()].sort((a, b) => a.code.localeCompare(b.code)),
    slots,
    warnings: globalWarnings,
  };
}
