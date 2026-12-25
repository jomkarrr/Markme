import { create } from 'zustand';

import type { PendingImport } from '@/importer/types';

interface ImportState {
  /** Parsed but unsaved import waiting for preview confirmation. */
  pending: PendingImport | null;
  setPending: (pending: PendingImport) => void;
  clearPending: () => void;
}

/**
 * Holds the pending spreadsheet import between the Home picker and the
 * import-preview route. Deliberately not persisted and never written to
 * SQLite until the user confirms.
 */
export const useImportStore = create<ImportState>()((set) => ({
  pending: null,
  setPending: (pending) => set({ pending }),
  clearPending: () => set({ pending: null }),
}));
