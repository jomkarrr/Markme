import type { CanonicalTimetable } from '../domain/timetable.ts';
import {
  buildCanonical,
  clean,
  parseDay,
  parseDays,
  parseSubjectCell,
  parseTimeRange,
  type RawSlot,
  type TimeRange,
} from './normalize.ts';
import { sanitizeLectureDuration } from '../domain/app-defaults.ts';
import type { Detection, Grid, ImportOptions } from './types.ts';

const headerKey = (value: string): string =>
  clean(value).toLowerCase().replace(/[^a-z]/g, '');

const SYNONYMS: Record<string, string[]> = {
  subject: ['subject', 'subjectname', 'course', 'coursename', 'paper', 'classname', 'lecture'],
  code: ['code', 'subjectcode', 'coursecode', 'papercode'],
  day: ['day', 'days', 'weekday'],
  time: ['time', 'timing', 'timings', 'slot', 'period', 'hours', 'schedule'],
  start: ['start', 'starttime', 'from', 'begins'],
  end: ['end', 'endtime', 'to', 'till', 'until'],
  room: ['room', 'roomno', 'roomnumber', 'venue', 'hall', 'classroom', 'location'],
  faculty: ['faculty', 'facultyname', 'teacher', 'professor', 'prof', 'instructor'],
  group: ['group', 'division', 'section', 'batch', 'class', 'div'],
  kind: ['type', 'kind', 'category', 'component'],
};

function findHeaderRow(grid: Grid): {
  row: number;
  columns: Record<string, number>;
  hits: number;
} {
  let best = { row: -1, columns: {} as Record<string, number>, hits: 0 };
  grid.slice(0, 12).forEach((row, rowIndex) => {
    const columns: Record<string, number> = {};
    row.forEach((cell, col) => {
      const key = headerKey(cell);
      for (const [field, aliases] of Object.entries(SYNONYMS)) {
        if (aliases.includes(key) && columns[field] === undefined) columns[field] = col;
      }
    });
    const hits = Object.keys(columns).length;
    if (hits > best.hits) best = { row: rowIndex, columns, hits };
  });
  return best;
}

interface GridAxes {
  orientation: 'days-across' | 'days-down';
  headerIndex: number;
  /** Column (days-across) or row (days-down) index -> canonical day. */
  dayPositions: Map<number, number>;
  /** Row (days-across) or column (days-down) index -> time range. */
  timePositions: Map<number, TimeRange>;
}

function findGridAxes(grid: Grid, defaultDuration = 60): GridAxes | null {
  let best: GridAxes | null = null;
  let bestScore = 0;

  // Days across the top, times down the first column(s).
  grid.slice(0, 8).forEach((row, headerIndex) => {
    const dayPositions = new Map<number, number>();
    row.forEach((cell, col) => {
      const day = parseDay(cell);
      if (day) dayPositions.set(col, day);
    });
    const timePositions = new Map<number, TimeRange>();
    grid.forEach((r, rowIndex) => {
      if (rowIndex <= headerIndex) return;
      const range =
        parseTimeRange(r[0] ?? '', defaultDuration) ??
        parseTimeRange(r[1] ?? '', defaultDuration);
      if (range) timePositions.set(rowIndex, range);
    });
    const score = dayPositions.size * 2 + timePositions.size;
    if (dayPositions.size >= 3 && timePositions.size >= 2 && score > bestScore) {
      best = { orientation: 'days-across', headerIndex, dayPositions, timePositions };
      bestScore = score;
    }
  });

  // Days down the first column, times across the top.
  grid.slice(0, 8).forEach((row, headerIndex) => {
    const timePositions = new Map<number, TimeRange>();
    row.forEach((cell, col) => {
      const range = parseTimeRange(cell, defaultDuration);
      if (range && col > 0) timePositions.set(col, range);
    });
    const dayPositions = new Map<number, number>();
    grid.forEach((r, rowIndex) => {
      if (rowIndex <= headerIndex) return;
      const day = parseDay(r[0] ?? '');
      if (day) dayPositions.set(rowIndex, day);
    });
    const score = dayPositions.size * 2 + timePositions.size;
    if (dayPositions.size >= 3 && timePositions.size >= 2 && score > bestScore) {
      best = { orientation: 'days-down', headerIndex, dayPositions, timePositions };
      bestScore = score;
    }
  });

  return best;
}

/** Scores how timetable-like a sheet is and which adapter fits it best. */
export function detect(grid: Grid): Detection {
  const axes = findGridAxes(grid);
  const header = findHeaderRow(grid);
  const listScore =
    header.hits >= 3 &&
    header.columns.subject !== undefined &&
    (header.columns.day !== undefined || header.columns.time !== undefined)
      ? Math.min(0.95, 0.45 + header.hits * 0.09)
      : 0;
  const gridScore = axes
    ? Math.min(0.96, 0.55 + axes.dayPositions.size * 0.04 + axes.timePositions.size * 0.02)
    : 0;

  if (gridScore === 0 && listScore === 0) {
    return {
      adapterId: 'unknown',
      confidence: 0.2,
      signals: ['No day/time grid or subject-list headers detected'],
    };
  }
  if (gridScore >= listScore && axes) {
    return {
      adapterId: 'grid',
      confidence: Number(gridScore.toFixed(2)),
      signals: [
        `${axes.dayPositions.size} day labels`,
        `${axes.timePositions.size} time labels`,
        axes.orientation,
      ],
    };
  }
  return {
    adapterId: 'list',
    confidence: Number(listScore.toFixed(2)),
    signals: [`${header.hits} recognized headers`, ...Object.keys(header.columns)],
  };
}

function parseGridAdapter(grid: Grid, options: ImportOptions = {}): RawSlot[] {
  const defaultDuration = sanitizeLectureDuration(
    options.defaultLectureDurationMinutes,
  );
  const axes = findGridAxes(grid, defaultDuration);
  if (!axes) return [];
  const slots: RawSlot[] = [];

  const push = (
    cellText: string,
    day: number,
    range: TimeRange,
  ) => {
    const cell = parseSubjectCell(cellText);
    if (!cell) return;
    slots.push({
      cell,
      day,
      startMinute: range.startMinute,
      endMinute: range.endMinute,
      confidence: range.inferredEnd ? 0.82 : 0.94,
      warnings: range.inferredEnd ? ['End time auto-filled'] : [],
    });
  };

  if (axes.orientation === 'days-across') {
    for (const [rowIndex, range] of axes.timePositions) {
      for (const [col, day] of axes.dayPositions) {
        push(grid[rowIndex]?.[col] ?? '', day, range);
      }
    }
  } else {
    for (const [rowIndex, day] of axes.dayPositions) {
      for (const [col, range] of axes.timePositions) {
        push(grid[rowIndex]?.[col] ?? '', day, range);
      }
    }
  }
  return slots;
}

function parseListAdapter(
  grid: Grid,
  options: ImportOptions = {},
): { slots: RawSlot[]; warnings: string[] } {
  const defaultDuration = sanitizeLectureDuration(
    options.defaultLectureDurationMinutes,
  );
  const { row: headerRow, columns } = findHeaderRow(grid);
  const slots: RawSlot[] = [];
  const warnings: string[] = [];
  if (headerRow < 0 || columns.subject === undefined) {
    return { slots, warnings: ['Subject column not found'] };
  }

  const cellAt = (row: string[], field: string): string =>
    columns[field] !== undefined ? clean(row[columns[field]]) : '';

  grid.slice(headerRow + 1).forEach((row, offset) => {
    const subjectText = cellAt(row, 'subject');
    if (!subjectText) return;
    const codeText = cellAt(row, 'code');
    const roomText = cellAt(row, 'room');
    const facultyText = cellAt(row, 'faculty');
    const kindText = cellAt(row, 'kind');
    const group = cellAt(row, 'group') || 'All';
    const cell = parseSubjectCell(
      [codeText, subjectText, kindText, roomText, facultyText].filter(Boolean).join(' / '),
    );
    if (!cell) return;
    // Explicit columns win over whatever the cell parser guessed.
    if (codeText) {
      cell.code = codeText.replace(/\s+/g, '');
      cell.warnings = cell.warnings.filter(
        (warning) => warning !== 'Subject code auto-generated',
      );
    }
    if (roomText) {
      cell.room = roomText;
      cell.warnings = cell.warnings.filter(
        (warning) => warning !== 'Room auto-filled as TBA',
      );
    }
    if (facultyText && !cell.faculty) cell.faculty = facultyText;

    const days = parseDays(columns.day !== undefined ? row[columns.day] : '');
    let range =
      columns.time !== undefined
        ? parseTimeRange(row[columns.time], defaultDuration)
        : null;
    if (!range && columns.start !== undefined) {
      const startText = cellAt(row, 'start');
      const endText = cellAt(row, 'end');
      range = parseTimeRange(
        endText ? `${startText}-${endText}` : startText,
        defaultDuration,
      );
    }

    // Subject-wise list: "Mon 9-10, Wed 11-12" inside the time/schedule cell.
    const scheduleText = columns.time !== undefined ? clean(row[columns.time]) : '';
    const pairs = [
      ...scheduleText.matchAll(
        /(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*-\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/gi,
      ),
    ];
    if (pairs.length) {
      for (const pair of pairs) {
        const day = parseDay(pair[1]);
        const pairRange = parseTimeRange(pair[2], defaultDuration);
        if (day && pairRange) {
          slots.push({
            cell,
            day,
            startMinute: pairRange.startMinute,
            endMinute: pairRange.endMinute,
            group,
            confidence: 0.9,
            warnings: pairRange.inferredEnd ? ['End time auto-filled'] : [],
          });
        }
      }
      return;
    }

    if (!days.length || !range) {
      warnings.push(`Row ${headerRow + offset + 2} skipped: day/time not understood`);
      return;
    }
    for (const day of days) {
      slots.push({
        cell,
        day,
        startMinute: range.startMinute,
        endMinute: range.endMinute,
        group,
        confidence: range.inferredEnd ? 0.8 : 0.92,
        warnings: range.inferredEnd ? ['End time auto-filled'] : [],
      });
    }
  });
  return { slots, warnings };
}

export interface GridParseResult {
  timetable: CanonicalTimetable;
  detection: Detection;
}

/** Detects the layout of one sheet grid and converts it to canonical form. */
export function parseGrid(grid: Grid, options: ImportOptions = {}): GridParseResult {
  const detection = detect(grid);
  let rawSlots: RawSlot[] = [];
  let warnings: string[] = [];
  if (detection.adapterId === 'grid') rawSlots = parseGridAdapter(grid, options);
  if (detection.adapterId === 'list') {
    ({ slots: rawSlots, warnings } = parseListAdapter(grid, options));
  }
  if (!rawSlots.length && detection.adapterId !== 'unknown') {
    warnings.push('No lectures could be extracted from this sheet');
  }
  if (detection.adapterId === 'unknown') {
    warnings.push('Format not recognized; check the preview or try another file');
  }
  return { timetable: buildCanonical(rawSlots, warnings, options), detection };
}
