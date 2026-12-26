import assert from 'node:assert/strict';
import test from 'node:test';

import * as XLSX from 'xlsx';

import { parseGrid } from '../src/importer/adapters.ts';
import { parseTimeRange } from '../src/importer/normalize.ts';
import { parseSpreadsheetBase64 } from '../src/importer/spreadsheet.ts';
import {
  pdfItemsToGrid,
  pdfItemsToPendingImport,
  type PdfTextItem,
} from '../src/importer/pdf-grid.ts';

test('time shorthand normalization', () => {
  assert.deepEqual(parseTimeRange('9-10'), {
    startMinute: 540,
    endMinute: 600,
    inferredEnd: false,
  });
  assert.deepEqual(parseTimeRange('2-3 PM'), {
    startMinute: 840,
    endMinute: 900,
    inferredEnd: false,
  });
  assert.deepEqual(parseTimeRange('11-12'), {
    startMinute: 660,
    endMinute: 720,
    inferredEnd: false,
  });
});

test('days-down grid adapter merges adjacent lab periods', () => {
  const result = parseGrid([
    ['Day', '09:00-10:00', '10:00-11:00'],
    ['Monday', 'DSA / AB1-101', 'DBMS / AB1-204'],
    ['Tuesday', 'DBMS / AB1-204', 'DSA / AB1-101'],
    ['Wednesday', 'OS Lab / Lab 3', 'OS Lab / Lab 3'],
  ]);
  assert.equal(result.detection.adapterId, 'grid');
  assert.equal(result.timetable.slots.length, 5); // adjacent OS Lab merged
  const lab = result.timetable.slots.find((slot) => slot.day === 3);
  assert.equal(lab?.startMinute, 540);
  assert.equal(lab?.endMinute, 660);
  const labSubject = result.timetable.subjects.find(
    (subject) => subject.id === lab?.subjectId,
  );
  assert.equal(labSubject?.kind, 'lab');
});

test('days-across grid adapter with generated code and TBA room', () => {
  const result = parseGrid([
    ['Time', 'Monday', 'Tuesday', 'Wednesday'],
    ['09:00-10:00', 'Data Structures', 'DBMS', 'Lunch'],
    ['10:00-11:00', 'CSE2004 DBMS / AB1-204', 'Data Structures', 'Operating Systems'],
    ['11:00-12:00', 'Maths', 'Maths', 'Maths'],
  ]);
  assert.equal(result.detection.adapterId, 'grid');
  assert.equal(result.timetable.slots.length, 8);
  const dsa = result.timetable.subjects.find(
    (subject) => subject.name === 'Data Structures',
  );
  assert.equal(dsa?.code, 'DS'); // auto-generated from initials
  const dsaSlot = result.timetable.slots.find((slot) => slot.subjectId === dsa?.id);
  assert.equal(dsaSlot?.room, 'TBA');
  assert.ok(dsaSlot?.warnings.includes('Room auto-filled as TBA'));
  assert.ok(dsaSlot?.warnings.includes('Subject code auto-generated'));
});

test('list adapter with schedule cells and explicit columns', () => {
  const result = parseGrid([
    ['Subject', 'Code', 'Schedule', 'Room', 'Faculty', 'Division'],
    ['Data Structures', 'CSE2001', 'Mon 9-10, Wed 11-12', 'AB1-101', 'Dr. Sharma', 'A'],
    ['Operating Systems Lab', 'CSE2005', 'Tue 14:00-16:00', 'Lab 3', 'Dr. Khan', 'A'],
  ]);
  assert.equal(result.detection.adapterId, 'list');
  assert.equal(result.timetable.subjects.length, 2);
  assert.equal(result.timetable.slots.length, 3);
  const dsa = result.timetable.subjects.find((subject) => subject.code === 'CSE2001');
  assert.equal(dsa?.faculty, 'Dr. Sharma');
  assert.ok(result.timetable.slots.every((slot) => slot.group === 'A'));
  assert.ok(result.timetable.slots.every((slot) => slot.room !== 'TBA'));
});

test('xlsx: most timetable-like sheet wins, merged lab span merged', () => {
  const workbook = XLSX.utils.book_new();
  const notes = XLSX.utils.aoa_to_sheet([
    ['Notice'],
    ['Classes start Monday'],
    ['Bring ID card'],
  ]);
  XLSX.utils.book_append_sheet(workbook, notes, 'Notes');

  const timetable = XLSX.utils.aoa_to_sheet([
    ['Day', '09:00-10:00', '10:00-11:00', '11:00-12:00'],
    ['Monday', 'DSA / AB1-101', 'AI Lab / Lab 3', 'AI Lab / Lab 3'],
    ['Tuesday', 'DBMS / AB1-204', 'DSA / AB1-101', 'Maths'],
    ['Wednesday', 'OS / AB1-305', 'DBMS / AB1-204', 'DSA / AB1-101'],
  ]);
  // Merge the two AI Lab cells like a real timetable would.
  timetable['!merges'] = [{ s: { r: 1, c: 2 }, e: { r: 1, c: 3 } }];
  XLSX.utils.book_append_sheet(workbook, timetable, 'Timetable');

  const base64 = XLSX.write(workbook, { type: 'base64', bookType: 'xlsx' }) as string;
  const pending = parseSpreadsheetBase64(base64, 'timetable.xlsx');

  assert.equal(pending.meta.sheetName, 'Timetable');
  assert.equal(pending.meta.adapter, 'grid');
  assert.equal(pending.timetable.slots.length, 8);
  const mondayLab = pending.timetable.slots.find(
    (slot) => slot.day === 1 && slot.startMinute === 600,
  );
  assert.equal(mondayLab?.endMinute, 720);
  assert.ok(
    pending.timetable.warnings.some((warning) => warning.includes('Sheet selected')),
  );
});

test('csv list import', () => {
  const csv = [
    'Subject,Code,Day,Time,Room,Faculty,Division',
    'Data Structures,CSE2001,Monday,09:00-10:00,AB1-101,Dr. Sharma,A',
    'DBMS,CSE2004,Tuesday,10:00-11:00,AB1-204,Prof. Verma,A',
    'Operating Systems Lab,CSE2005,Wednesday,11:00-13:00,Lab 3,Dr. Khan,A',
    'Digital Electronics,ECE2002,Thursday,14:00-15:00,AB2-110,,A',
  ].join('\n');
  const pending = parseSpreadsheetBase64(
    Buffer.from(csv, 'utf8').toString('base64'),
    'list-timetable.csv',
  );
  assert.equal(pending.meta.adapter, 'list');
  assert.equal(pending.timetable.subjects.length, 4);
  assert.equal(pending.timetable.slots.length, 4);
  const lab = pending.timetable.slots.find((slot) => slot.day === 3);
  assert.equal((lab?.endMinute ?? 0) - (lab?.startMinute ?? 0), 120);
});

test('unknown format yields no slots and a warning', () => {
  const result = parseGrid([
    ['Hello', 'World'],
    ['Foo', 'Bar'],
  ]);
  assert.equal(result.detection.adapterId, 'unknown');
  assert.equal(result.timetable.slots.length, 0);
  assert.ok(result.timetable.warnings.length > 0);
});

test('pdf text items cluster into a grid and parse into lectures', () => {
  // Synthetic positioned text like pdf.js getTextContent() output:
  // columns at x=40 (day), 140, 260, 380 (periods); rows descend in y.
  const item = (text: string, x: number, y: number, page = 1): PdfTextItem => ({
    text,
    x,
    y,
    page,
  });
  const items: PdfTextItem[] = [
    item('Day', 40, 700),
    item('09:00-10:00', 140, 702),
    item('10:00-11:00', 260, 699),
    item('11:00-12:00', 380, 700),
    item('Monday', 40, 660),
    item('DSA', 140, 661),
    item('/ AB1-101', 162, 659),
    item('DBMS / AB1-204', 260, 660),
    item('AI Lab / Lab 3', 380, 660),
    item('Tuesday', 40, 620),
    item('DBMS / AB1-204', 140, 620),
    item('DSA / AB1-101', 260, 621),
    item('Maths', 380, 619),
    item('Wednesday', 40, 580),
    item('OS / AB1-305', 140, 580),
    item('DBMS / AB1-204', 260, 580),
    item('DSA / AB1-101', 380, 582),
  ];

  const grid = pdfItemsToGrid(items);
  assert.equal(grid.length, 4);
  assert.deepEqual(grid[0], ['Day', '09:00-10:00', '10:00-11:00', '11:00-12:00']);
  // Two fragments in one cell are joined in x order.
  assert.equal(grid[1][1], 'DSA / AB1-101');

  const pending = pdfItemsToPendingImport(items, 'timetable.pdf', {
    pageCount: 1,
    processedPages: 1,
    truncatedPages: false,
    truncatedItems: false,
  });
  assert.equal(pending.meta.adapter, 'grid');
  assert.equal(pending.meta.sheetName, null);
  assert.equal(pending.timetable.slots.length, 9);
  const mondayFirst = pending.timetable.slots.find(
    (slot) => slot.day === 1 && slot.startMinute === 540,
  );
  assert.equal(mondayFirst?.room, 'AB1-101');
});

test('pdf items append across pages and surface truncation warnings', () => {
  const item = (text: string, x: number, y: number, page: number): PdfTextItem => ({
    text,
    x,
    y,
    page,
  });
  const page = (pageNumber: number, day: string): PdfTextItem[] => [
    item('Day', 40, 700, pageNumber),
    item('09:00-10:00', 140, 700, pageNumber),
    item('10:00-11:00', 260, 700, pageNumber),
    item(day, 40, 660, pageNumber),
    item('DSA / AB1-101', 140, 660, pageNumber),
    item('DBMS / AB1-204', 260, 660, pageNumber),
  ];
  // A grid needs 3+ day labels, so use three single-day pages.
  const items = [...page(1, 'Monday'), ...page(2, 'Tuesday'), ...page(3, 'Wednesday')];

  const pending = pdfItemsToPendingImport(items, 'big-timetable.pdf', {
    pageCount: 25,
    processedPages: 20,
    truncatedPages: true,
    truncatedItems: true,
  });
  assert.equal(pending.timetable.slots.length, 6);
  assert.ok(
    pending.timetable.warnings.some((warning) => warning.includes('only the first 20 pages')),
  );
  assert.ok(
    pending.timetable.warnings.some((warning) => warning.includes('extraction was capped')),
  );
  assert.ok(pending.meta.signals.some((signal) => signal.includes('20 PDF pages')));
});

import {
  distinctGroups,
  filterSlotsByGroup,
  normalizeGroup,
  pruneSubjects,
} from '../src/importer/group-filter.ts';
import type { Subject, TimetableSlot } from '../src/domain/timetable.ts';

const groupSlot = (
  id: string,
  subjectId: string,
  group: string,
): TimetableSlot => ({
  id,
  subjectId,
  day: 1,
  startMinute: 540,
  endMinute: 600,
  room: 'AB1-101',
  group,
  slotCode: null,
  weekPattern: 'every',
  confidence: 1,
  warnings: [],
});

test('group filter keeps selected division plus common lectures', () => {
  const slots = [
    groupSlot('a1', 'dsa', 'A'),
    groupSlot('b1', 'dbms', 'B'),
    groupSlot('common', 'maths', 'All'),
    groupSlot('blank', 'os', '  '),
    groupSlot('a2', 'ai', 'a'),
  ];
  assert.deepEqual(distinctGroups(slots), ['A', 'B']);
  assert.equal(normalizeGroup(''), 'All');
  assert.equal(normalizeGroup(' all '), 'All');
  assert.deepEqual(
    filterSlotsByGroup(slots, 'A').map((slot) => slot.id),
    ['a1', 'common', 'blank', 'a2'],
  );
  assert.deepEqual(
    filterSlotsByGroup(slots, null).map((slot) => slot.id),
    ['a1', 'b1', 'common', 'blank', 'a2'],
  );

  const subjects: Subject[] = ['dsa', 'dbms', 'maths', 'os', 'ai'].map((id) => ({
    id,
    code: id.toUpperCase(),
    name: id,
    kind: 'theory',
    faculty: '',
    color: '#4F46E5',
    targetPercent: 75,
  }));
  assert.deepEqual(
    pruneSubjects(subjects, filterSlotsByGroup(slots, 'B')).map(
      (subject) => subject.id,
    ),
    ['dbms', 'maths', 'os'],
  );
});

test('import defaults set subject target and missing end duration', () => {
  const result = parseGrid(
    [
      ['Subject', 'Code', 'Day', 'Time', 'Room', 'Division'],
      ['Data Structures', 'CSE2001', 'Monday', '09:00', 'AB1-101', 'A'],
      ['DBMS', 'CSE2004', 'Tuesday', '10:00', 'AB1-204', 'B'],
    ],
    { defaultTargetPercent: 80, defaultLectureDurationMinutes: 45 },
  );
  assert.equal(result.detection.adapterId, 'list');
  assert.ok(result.timetable.subjects.every((subject) => subject.targetPercent === 80));
  assert.deepEqual(
    result.timetable.slots.map((slot) => slot.endMinute - slot.startMinute),
    [45, 45],
  );
  assert.deepEqual(distinctGroups(result.timetable.slots), ['A', 'B']);
});
