import { parseGrid } from './adapters.ts';
import { clean, cleanGrid } from './normalize.ts';
import type { Grid, ImportOptions, PendingImport } from './types.ts';

/** One positioned text fragment extracted from a text-based PDF page. */
export interface PdfTextItem {
  text: string;
  /** PDF user-space x coordinate (transform[4] in pdf.js). */
  x: number;
  /** PDF user-space y coordinate (transform[5] in pdf.js; larger = higher). */
  y: number;
  /** 1-based page number. */
  page: number;
}

export interface PdfExtractionMeta {
  pageCount: number;
  processedPages: number;
  truncatedPages: boolean;
  truncatedItems: boolean;
}

function cluster(values: number[], tolerance: number): number[] {
  const centers: number[] = [];
  for (const value of [...values].sort((a, b) => a - b)) {
    const existing = centers.find((center) => Math.abs(center - value) <= tolerance);
    if (existing === undefined) centers.push(value);
  }
  return centers.sort((a, b) => a - b);
}

/**
 * Reconstructs a spreadsheet-like grid from positioned PDF text.
 *
 * This is the pure TypeScript port of the parser prototype: items on a page
 * are clustered into rows by y (tolerance 4pt) and columns by x (tolerance
 * 28pt), then handed to the same grid/list adapters used for Excel/CSV.
 * Pages are appended in order; no PDF library is involved here.
 */
export function pdfItemsToGrid(items: PdfTextItem[]): Grid {
  const pages = [...new Set(items.map((item) => item.page))].sort((a, b) => a - b);
  const allRows: Grid = [];

  for (const page of pages) {
    const pageItems = items.filter(
      (item) =>
        item.page === page &&
        clean(item.text) &&
        Number.isFinite(item.x) &&
        Number.isFinite(item.y),
    );
    if (!pageItems.length) continue;

    const rowCenters = cluster(
      pageItems.map((item) => item.y),
      4,
    ).sort((a, b) => b - a);
    const columnCenters = cluster(
      pageItems.map((item) => item.x),
      28,
    );

    for (const y of rowCenters) {
      const row = Array<string>(columnCenters.length).fill('');
      const rowItems = pageItems
        .filter((item) => Math.abs(item.y - y) <= 4)
        .sort((a, b) => a.x - b.x);
      for (const item of rowItems) {
        let column = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        columnCenters.forEach((center, index) => {
          const distance = Math.abs(center - item.x);
          if (distance < bestDistance) {
            bestDistance = distance;
            column = index;
          }
        });
        row[column] = clean(`${row[column]} ${item.text}`);
      }
      if (row.some(Boolean)) allRows.push(row);
    }
  }

  return cleanGrid(allRows);
}

/**
 * Converts extracted PDF text items into the same PendingImport shape the
 * spreadsheet flow produces, so the existing preview screen can be reused.
 */
export function pdfItemsToPendingImport(
  items: PdfTextItem[],
  fileName: string,
  extraction: PdfExtractionMeta,
  options: ImportOptions = {},
): PendingImport {
  const grid = pdfItemsToGrid(items);
  const { timetable, detection } = parseGrid(grid, options);

  const warnings: string[] = [];
  if (extraction.truncatedPages) {
    warnings.push(
      `PDF has ${extraction.pageCount} pages; only the first ${extraction.processedPages} pages were read.`,
    );
  }
  if (extraction.truncatedItems) {
    warnings.push('PDF has a lot of text; extraction was capped for safety.');
  }
  timetable.warnings = [...warnings, ...timetable.warnings];

  return {
    timetable,
    meta: {
      fileName,
      sheetName: null,
      adapter: detection.adapterId,
      confidence: detection.confidence,
      signals: [
        ...detection.signals,
        `${extraction.processedPages} PDF page${extraction.processedPages === 1 ? '' : 's'}`,
        `${items.length} text items`,
      ],
    },
  };
}
