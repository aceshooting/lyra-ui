import { DOCX_ZIP_LIMITS } from '@aceshooting/lyra-ui/utils/docx-zip-admission.js';
import type { XlsxLimitOptions, XlsxRefusalCode, XlsxResult } from './types.js';

/** Ceilings checked before the work they bound. Session options can lower rows, columns, cells and input bytes. */
export const XLSX_LIMITS = Object.freeze({
  /** Bytes of the input and of a saved file. */
  bytes: DOCX_ZIP_LIMITS.input,
  /** Expanded bytes of one package part, and of all parts. */
  partBytes: DOCX_ZIP_LIMITS.entry,
  expandedBytes: DOCX_ZIP_LIMITS.expanded,
  entries: DOCX_ZIP_LIMITS.entries,
  /** XML elements read in the whole package, and their nesting. */
  nodes: 1_000_000,
  depth: 128,
  cells: 200_000,
  rows: 100_000,
  columns: 1_000,
  sheets: 256,
  sharedStrings: 200_000,
  formulas: 100_000,
  /** Merged ranges, tables, pivot tables and array ranges together. */
  regions: 50_000,
  /** Characters in one cell and in one formula. */
  text: 32_767,
  formula: 8_192,
  /** Cells in one `setCells()` call, and steps that can be undone. */
  edits: 10_000,
  history: 100,
});

export interface SessionLimits { readonly rows: number; readonly columns: number; readonly cells: number; readonly bytes: number }

/** The session's own ceilings, or null when one is not a positive integer within its hard ceiling. */
export function sessionLimits(options: { readonly [name in keyof XlsxLimitOptions]?: number | undefined }): SessionLimits | null {
  const pick = (value: unknown, ceiling: number): number =>
    value === undefined ? ceiling : typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= ceiling ? value : 0;
  const limits = { rows: pick(options.maxRows, XLSX_LIMITS.rows), columns: pick(options.maxColumns, XLSX_LIMITS.columns),
    cells: pick(options.maxCells, XLSX_LIMITS.cells), bytes: pick(options.maxBytes, XLSX_LIMITS.bytes) };
  return Object.values(limits).every(Boolean) ? limits : null;
}

export const refused = <T = never>(code: XlsxRefusalCode): XlsxResult<T> => Object.freeze({ ok: false, code });
