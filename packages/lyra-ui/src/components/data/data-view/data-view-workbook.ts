import { isoDateText } from '../../../internal/dom-guards.js';
import { createOptionalPeerLoader, hasPeerMethods } from '../../../internal/optional-peer-capabilities.js';

interface WorkbookWriter {
  utils: { aoa_to_sheet(rows: unknown[][]): unknown; book_new(): unknown; book_append_sheet(book: unknown, sheet: unknown, name: string): void };
  write(book: unknown, options: { bookType: 'xlsx'; type: 'array' }): ArrayBuffer;
}

export const workbookWriter = /* @__PURE__ */ createOptionalPeerLoader<WorkbookWriter>({
  load: () => import('xlsx'),
  isCapability: (value): value is WorkbookWriter =>
    hasPeerMethods(value, 'write') && hasPeerMethods((value as { utils?: unknown }).utils, 'aoa_to_sheet', 'book_new', 'book_append_sheet'),
  warningKey: 'lyra-data-view-xlsx-unavailable',
  warning: '<lr-data-view> could not load its optional xlsx writer.',
  sharedDiagnostics: false,
});

// Bound the worksheet before SheetJS expands each populated cell into objects and XML.
const MAX_CELLS = 250_000;
const MAX_TEXT_UNITS = 4_000_000;
const EXCEL_CELL_TEXT_LIMIT = 32_767;

export function writeWorkbook(
  writer: WorkbookWriter,
  headers: string[],
  rowCount: number,
  read: (row: number, column: number) => unknown,
): ArrayBuffer {
  if ((rowCount + 1) * headers.length > MAX_CELLS) throw new RangeError('Workbook cell limit exceeded.');
  let textUnits = 0;
  const text = (value: string): string => {
    textUnits += value.length;
    if (value.length > EXCEL_CELL_TEXT_LIMIT || textUnits > MAX_TEXT_UNITS) throw new RangeError('Workbook text limit exceeded.');
    return value;
  };
  const rows: unknown[][] = [headers.map(text)];
  for (let r = 0; r < rowCount; r++) {
    rows.push(headers.map((_, c) => {
      const value = read(r, c);
      if (typeof value === 'number') return Number.isFinite(value) ? value : null;
      if (value == null || typeof value === 'boolean') return value;
      // Only primitives reach SheetJS. Caller objects could otherwise act as formula descriptors.
      let literal: string;
      try { literal = isoDateText(value) ?? String(value); } catch { return null; }
      return text(literal);
    }));
  }
  const sheet = writer.utils.aoa_to_sheet(rows);
  const book = writer.utils.book_new();
  writer.utils.book_append_sheet(book, sheet, 'Sheet1');
  return writer.write(book, { type: 'array', bookType: 'xlsx' });
}
