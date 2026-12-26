import type { AppDefaults } from '../domain/app-defaults.ts';
import type { CanonicalTimetable } from '../domain/timetable.ts';

/** A spreadsheet sheet reduced to rows of cleaned text cells. */
export type Grid = string[][];

export type AdapterId = 'grid' | 'list' | 'unknown';

export interface Detection {
  adapterId: AdapterId;
  /** 0..1 — how strongly the sheet matched the chosen adapter. */
  confidence: number;
  signals: string[];
}

/** User defaults applied only while creating a new imported timetable. */
export type ImportOptions = Partial<AppDefaults>;

export interface ImportMeta {
  fileName: string;
  sheetName: string | null;
  adapter: AdapterId;
  confidence: number;
  signals: string[];
}

/**
 * A parsed timetable that has NOT been saved yet. It lives in the import
 * store until the user confirms or cancels on the preview screen.
 */
export interface PendingImport {
  timetable: CanonicalTimetable;
  meta: ImportMeta;
}
