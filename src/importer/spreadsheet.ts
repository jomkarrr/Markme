import * as XLSX from 'xlsx';

import { detect, parseGrid } from './adapters.ts';
import { clean, cleanGrid } from './normalize.ts';
import type { Detection, Grid, ImportOptions, PendingImport } from './types.ts';

export const SPREADSHEET_EXTENSIONS = ['xlsx', 'xls', 'csv'] as const;

export function spreadsheetExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() ?? '';
}

export function isSpreadsheetFile(fileName: string): boolean {
  return (SPREADSHEET_EXTENSIONS as readonly string[]).includes(
    spreadsheetExtension(fileName),
  );
}

/**
 * Merged cells only carry their value in the top-left cell. Filling the
 * whole span lets the grid adapter see e.g. a two-period lab in both
 * periods; adjacent identical slots are merged back later.
 */
function fillMerges(grid: Grid, merges: XLSX.Range[] = []): Grid {
  const out = grid.map((row) => [...row]);
  for (const merge of merges) {
    const value = out[merge.s.r]?.[merge.s.c] ?? '';
    if (!value) continue;
    for (let r = merge.s.r; r <= merge.e.r; r += 1) {
      out[r] ??= [];
      for (let c = merge.s.c; c <= merge.e.c; c += 1) {
        if (!out[r][c]) out[r][c] = value;
      }
    }
  }
  return out;
}

function sheetToGrid(sheet: XLSX.WorkSheet): Grid {
  const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  return cleanGrid(fillMerges(raw.map((row) => row.map(clean)), sheet['!merges']));
}

interface SheetCandidate {
  sheetName: string;
  grid: Grid;
  detection: Detection;
  nonEmptyCells: number;
}

/**
 * Parses .xlsx/.xls/.csv content (base64) into a pending import.
 * For multi-sheet workbooks the most timetable-like sheet wins, scored by
 * adapter detection confidence, then by how much content it has.
 * Nothing is saved here — the user reviews the preview first.
 */
export function parseSpreadsheetBase64(
  base64: string,
  fileName: string,
  options: ImportOptions = {},
): PendingImport {
  if (!isSpreadsheetFile(fileName)) {
    throw new Error('Only .xlsx, .xls and .csv timetable files are supported.');
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(base64, { type: 'base64', cellDates: false });
  } catch {
    throw new Error('This file could not be read as a spreadsheet. Try re-saving it as .xlsx or .csv.');
  }

  if (!workbook.SheetNames.length) {
    throw new Error('This workbook has no sheets.');
  }

  let best: SheetCandidate | null = null;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const grid = sheetToGrid(sheet);
    const candidate: SheetCandidate = {
      sheetName,
      grid,
      detection: detect(grid),
      nonEmptyCells: grid.reduce(
        (sum, row) => sum + row.filter(Boolean).length,
        0,
      ),
    };
    if (
      !best ||
      candidate.detection.confidence > best.detection.confidence ||
      (candidate.detection.confidence === best.detection.confidence &&
        candidate.nonEmptyCells > best.nonEmptyCells)
    ) {
      best = candidate;
    }
  }

  if (!best) throw new Error('This workbook has no readable sheets.');

  const { timetable, detection } = parseGrid(best.grid, options);
  if (workbook.SheetNames.length > 1) {
    timetable.warnings = [
      `Sheet selected: ${best.sheetName} (of ${workbook.SheetNames.length})`,
      ...timetable.warnings,
    ];
  }

  return {
    timetable,
    meta: {
      fileName,
      sheetName: best.sheetName,
      adapter: detection.adapterId,
      confidence: detection.confidence,
      signals: detection.signals,
    },
  };
}
