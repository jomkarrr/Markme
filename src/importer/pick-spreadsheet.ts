import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import { currentAppDefaults } from '@/store/defaults-store';

import { isSpreadsheetFile, parseSpreadsheetBase64 } from './spreadsheet.ts';
import type { PendingImport } from './types.ts';

/** Timetables are small; anything bigger is almost certainly the wrong file. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const SPREADSHEET_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
  'application/vnd.ms-excel', // .xls (and some .csv providers)
  'text/csv',
  'text/comma-separated-values',
  // Some Android providers report spreadsheets as generic binary.
  'application/octet-stream',
];

/**
 * Opens the system document picker, reads the chosen spreadsheet as base64
 * and parses it on-device. Returns null when the user cancels.
 * The result is only a pending import — nothing is saved until the user
 * confirms on the preview screen.
 */
export async function pickSpreadsheetTimetable(): Promise<PendingImport | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: SPREADSHEET_MIME_TYPES,
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  if (!isSpreadsheetFile(asset.name)) {
    throw new Error(
      `"${asset.name}" is not a spreadsheet. Please choose an .xlsx, .xls or .csv timetable file.`,
    );
  }
  if (asset.size !== undefined && asset.size > MAX_FILE_BYTES) {
    throw new Error('This file is larger than 10 MB. Please choose the timetable file only.');
  }

  const file = new File(asset.uri);
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('This file is larger than 10 MB. Please choose the timetable file only.');
  }

  const base64 = await file.base64();
  return parseSpreadsheetBase64(base64, asset.name, currentAppDefaults());
}
