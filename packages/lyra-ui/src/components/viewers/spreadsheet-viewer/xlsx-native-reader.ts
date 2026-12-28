import { assertTableDimensions, LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { clockTimeDate, isDateFormatCode, isTimeFormatCode } from './number-format-code.js';
import { isZipWorkbook } from './xlsx-signature.js';

/** @internal The ZIP entry facts the `fflate` filter callback reports before it inflates an entry. */
export interface XlsxZipEntryInfo {
  name: string;
  size: number;
  originalSize: number;
  compression: number;
}

/** The `fflate` capability this reader calls. */
export interface XlsxUnzipApi {
  unzipSync(data: Uint8Array, options?: { filter?: (file: XlsxZipEntryInfo) => boolean }): Record<string, Uint8Array>;
}

/** The `saxes` parser surface this reader calls, in non-namespace mode. */
interface XlsxSaxParser {
  on(name: 'opentag' | 'closetag', handler: (tag: { name: string; attributes: Record<string, unknown> }) => void): void;
  on(name: 'text' | 'cdata', handler: (text: string) => void): void;
  on(name: 'doctype', handler: (doctype: string) => void): void;
  on(name: 'error', handler: (error: Error) => void): void;
  write(chunk: string): unknown;
  close(): unknown;
}

/** The `saxes` capability this reader calls. */
export interface XlsxSaxApi {
  SaxesParser: new (options?: { xmlns?: false; position?: boolean }) => XlsxSaxParser;
}

export interface XlsxNativeDeps extends XlsxUnzipApi, XlsxSaxApi {}

export interface XlsxNativeLimits {
  /** Rows per sheet, header included. */
  maxRows: number;
  /** Columns per sheet. */
  maxColumns: number;
  /** Expanded cells across every sheet's used range. */
  maxCells: number;
  /** Sheets in the workbook. */
  maxSheets: number;
  /** Inflated bytes across every part this reader extracts. */
  maxExpandedBytes?: number;
  /** Entries in the shared-string table. */
  maxSharedStrings?: number;
}

export interface XlsxNativeSheet {
  name: string;
  rows: unknown[][];
  /** Workbook position of the first cell in `rows`, 0-based. */
  startRow: number;
  startCol: number;
}

const DEFAULT_MAX_EXPANDED_BYTES = 100 * 1024 * 1024;
/** An entry may inflate past this many bytes only within {@link MAX_INFLATE_RATIO}. */
const INFLATE_RATIO_GRACE_BYTES = 1024 * 1024;
/** Inflated bytes per compressed byte past the grace size; real worksheet XML stays well below. */
const MAX_INFLATE_RATIO = 250;
const MAX_SHARED_STRINGS = 1_000_000;
const MAX_SPREADSHEET_ROW = 1_048_576;
const MAX_SPREADSHEET_COLUMN = 16_384;
const DECODE_SLICE_BYTES = 1024 * 1024;
const DAY_MS = 86_400_000;
/** 9999-12-31, the last day either date system can address. */
const MAX_DATE_SERIAL = 2_958_465;
/** Built-in number formats that display a date or time (ECMA-376 Part 1, 18.8.30, plus East Asian ids). */
const BUILT_IN_DATE_FORMATS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52,
  53, 54, 55, 56, 57, 58,
]);
/** Those of them that display a time alone, in every language. */
const BUILT_IN_TIME_FORMATS = new Set([18, 19, 20, 21, 32, 33, 45, 46, 47]);
type DateStyle = 'date' | 'time' | false;
const RELATIONSHIP_TYPE = /\/(officeDocument|worksheet|sharedStrings|styles)$/;

function malformed(): Error {
  return new Error('The spreadsheet archive is not a readable workbook.');
}

/** @internal Zero-based column index for spreadsheet column letters (`A` = 0), or -1 when not letters. */
export function columnIndexFromLetters(letters: string): number {
  if (!/^[A-Za-z]{1,3}$/.test(letters)) return -1;
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

/** @internal Spreadsheet column letters for a zero-based column index. */
export function columnLettersFromIndex(index: number): string {
  let letters = '';
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
    letters = String.fromCharCode(65 + ((value - 1) % 26)) + letters;
  }
  return letters;
}

/** @internal Zero-based `{ row, col }` of an `A1`-style reference within sheet bounds; absolute `$` markers allowed. */
export function parseCellReference(reference: string): { row: number; col: number } | null {
  const match = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/.exec(reference);
  if (!match) return null;
  const col = columnIndexFromLetters(match[1]!);
  const row = Number(match[2]) - 1;
  return col < MAX_SPREADSHEET_COLUMN && row < MAX_SPREADSHEET_ROW ? { row, col } : null;
}

/** What the number format `id` (with its custom `code`, when the workbook defines one) shows of a date. */
function dateNumberFormat(id: number, code: string | undefined): DateStyle {
  if (code === undefined) return BUILT_IN_TIME_FORMATS.has(id) ? 'time' : BUILT_IN_DATE_FORMATS.has(id) && 'date';
  return isTimeFormatCode(code) ? 'time' : isDateFormatCode(code) && 'date';
}

/**
 * The date an Excel serial number names, carrying its wall-clock time in UTC fields. The 1900
 * system counts the nonexistent 1900-02-29, so serials before it shift by one day. Out-of-range
 * serials have no date.
 * @internal
 */
export function excelSerialToDate(serial: number, date1904 = false): Date | null {
  if (!Number.isFinite(serial) || serial < 0 || serial > MAX_DATE_SERIAL) return null;
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : serial < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
  return new Date(epoch + Math.round(serial * DAY_MS));
}

/** @internal Decodes the `_xHHHH_` escapes Office writes for characters XML cannot carry. */
export function unescapeOoxmlText(text: string): string {
  if (!text.includes('_x')) return text;
  return text.replace(/_x([0-9A-Fa-f]{4})_/g, (_match, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Resolves a relationship target against the part that declares it, as an archive path with no
 * leading slash and no `.`/`..` segments. A target that climbs above the package root has no part.
 * @internal
 */
export function resolvePartTarget(sourcePart: string, target: string): string | null {
  const path = target.split(/[?#]/, 1)[0]!.replace(/\\/g, '/');
  if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path)) return null;
  const base = path.startsWith('/') ? [] : sourcePart.replace(/\\/g, '/').split('/').slice(0, -1);
  const segments: string[] = [];
  for (const segment of [...base, ...path.split('/')]) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (!segments.length) return null;
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.length ? segments.join('/') : null;
}

function localName(name: string): string {
  return name.slice(name.indexOf(':') + 1);
}

function attribute(tag: { attributes: Record<string, unknown> }, name: string): string | undefined {
  const value = Object.hasOwn(tag.attributes, name) ? tag.attributes[name] : undefined;
  return typeof value === 'string' ? value : undefined;
}

/** The relationship id attribute, under whatever prefix the part binds to the relationships namespace. */
function relationshipId(tag: { attributes: Record<string, unknown> }): string | undefined {
  for (const key of Object.keys(tag.attributes)) {
    if (key.includes(':') && localName(key) === 'id') return attribute(tag, key);
  }
  return undefined;
}

interface SaxHandlers {
  open?(name: string, tag: { attributes: Record<string, unknown> }): void;
  close?(name: string): void;
  text?(text: string): void;
}

/** Streams one UTF-8 part through `saxes`; a document type declaration is refused outright. */
function parsePart(deps: XlsxSaxApi, bytes: Uint8Array, handlers: SaxHandlers): void {
  const parser = new deps.SaxesParser({ xmlns: false, position: false });
  parser.on('error', (error) => { throw error; });
  parser.on('doctype', () => { throw malformed(); });
  parser.on('opentag', (tag) => handlers.open?.(localName(tag.name), tag));
  parser.on('closetag', (tag) => handlers.close?.(localName(tag.name)));
  if (handlers.text) {
    parser.on('text', handlers.text);
    parser.on('cdata', handlers.text);
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    for (let offset = 0; offset < bytes.length; offset += DECODE_SLICE_BYTES) {
      const end = Math.min(bytes.length, offset + DECODE_SLICE_BYTES);
      parser.write(decoder.decode(bytes.subarray(offset, end), { stream: end < bytes.length }));
    }
    parser.close();
  } catch (error) {
    if (error instanceof LyraResourceLimitError) throw error;
    throw malformed();
  }
}

/** Extracts parts by case-insensitive name within the inflate budget and ratio guard. */
class PartReader {
  private expanded = 0;
  private readonly maxExpanded: number;

  constructor(private readonly bytes: Uint8Array, private readonly unzip: XlsxUnzipApi, maxExpanded: number) {
    this.maxExpanded = maxExpanded;
  }

  read(names: readonly string[]): Map<string, Uint8Array> {
    const wanted = new Set(names.map((name) => name.toLowerCase()));
    const sizes = new Map<string, number>();
    const found = new Map<string, Uint8Array>();
    if (!wanted.size) return found;
    let files: Record<string, Uint8Array>;
    try {
      files = this.unzip.unzipSync(this.bytes, {
        filter: (file) => {
          const key = file.name.replace(/\\/g, '/').replace(/^\//, '').toLowerCase();
          if (!wanted.has(key) || sizes.has(key) || file.name === '__proto__') return false;
          if (file.compression !== 0 && file.compression !== 8) throw malformed();
          this.expanded += file.originalSize;
          if (this.expanded > this.maxExpanded) {
            throw new LyraResourceLimitError('The expanded spreadsheet archive is too large.');
          }
          if (file.originalSize > INFLATE_RATIO_GRACE_BYTES && file.originalSize > file.size * MAX_INFLATE_RATIO) {
            throw new LyraResourceLimitError('The spreadsheet archive is compressed beyond the inflate ratio limit.');
          }
          sizes.set(key, file.originalSize);
          return true;
        },
      });
    } catch (error) {
      if (error instanceof LyraResourceLimitError) throw error;
      throw malformed();
    }
    for (const [name, data] of Object.entries(files)) {
      const key = name.replace(/\\/g, '/').replace(/^\//, '').toLowerCase();
      // The inflated part must be exactly the size its directory entry declared.
      // A brand check, not instanceof: an unzip implementation may hand back another window's bytes.
      if (!ArrayBuffer.isView(data) || Object.prototype.toString.call(data) !== '[object Uint8Array]' ||
        data.length !== sizes.get(key)) throw malformed();
      found.set(key, data);
    }
    return found;
  }

  one(name: string): Uint8Array | undefined {
    return this.read([name]).get(name.toLowerCase());
  }
}

/** `Id` → `{ type, target }` for the relationships part of `sourcePart`. */
function readRelationships(
  deps: XlsxNativeDeps,
  parts: PartReader,
  sourcePart: string,
): Map<string, { type: string; target: string }> {
  const slash = sourcePart.lastIndexOf('/');
  const relsName = `${sourcePart.slice(0, slash + 1)}_rels/${sourcePart.slice(slash + 1)}.rels`;
  const relationships = new Map<string, { type: string; target: string }>();
  const bytes = parts.one(relsName);
  if (!bytes) return relationships;
  parsePart(deps, bytes, {
    open(name, tag) {
      if (name !== 'Relationship' || attribute(tag, 'TargetMode') === 'External') return;
      const id = attribute(tag, 'Id');
      const type = RELATIONSHIP_TYPE.exec(attribute(tag, 'Type') ?? '')?.[1];
      const target = resolvePartTarget(sourcePart, attribute(tag, 'Target') ?? '');
      if (id && type && target && !relationships.has(id)) relationships.set(id, { type, target });
    },
  });
  return relationships;
}

function readSharedStrings(deps: XlsxNativeDeps, bytes: Uint8Array | undefined, maxStrings: number): string[] {
  const strings: string[] = [];
  if (!bytes) return strings;
  let current: string | undefined;
  let inText = false;
  let phonetic = 0;
  parsePart(deps, bytes, {
    open(name) {
      if (name === 'si') {
        if (strings.length >= maxStrings) {
          throw new LyraResourceLimitError('The spreadsheet contains too many shared strings.');
        }
        current = '';
      } else if (name === 'rPh') phonetic++;
      else if (name === 't' && current !== undefined && !phonetic) inText = true;
    },
    close(name) {
      if (name === 'si' && current !== undefined) {
        strings.push(unescapeOoxmlText(current));
        current = undefined;
      } else if (name === 'rPh') phonetic--;
      else if (name === 't') inText = false;
    },
    text(text) {
      if (inText) current += text;
    },
  });
  return strings;
}

/** What each cell style (`cellXfs` index) shows of a date. */
function readDateStyles(deps: XlsxNativeDeps, bytes: Uint8Array | undefined): DateStyle[] {
  if (!bytes) return [];
  const codes = new Map<number, string>();
  const styleFormats: number[] = [];
  let inCellXfs = false;
  parsePart(deps, bytes, {
    open(name, tag) {
      if (name === 'numFmt') {
        const id = decimalIndex(attribute(tag, 'numFmtId') ?? '');
        const code = attribute(tag, 'formatCode');
        if (Number.isInteger(id) && code !== undefined) codes.set(id, code);
      } else if (name === 'cellXfs') inCellXfs = true;
      else if (name === 'xf' && inCellXfs) styleFormats.push(decimalIndex(attribute(tag, 'numFmtId') ?? '0'));
    },
    close(name) {
      if (name === 'cellXfs') inCellXfs = false;
    },
  });
  return styleFormats.map((id) => Number.isInteger(id) && dateNumberFormat(id, codes.get(id)));
}

interface WorkbookSheetEntry {
  name: string;
  relationship: string | undefined;
}

function readWorkbook(deps: XlsxNativeDeps, bytes: Uint8Array, maxSheets: number): { sheets: WorkbookSheetEntry[]; date1904: boolean } {
  const sheets: WorkbookSheetEntry[] = [];
  let date1904 = false;
  let inSheets = false;
  parsePart(deps, bytes, {
    open(name, tag) {
      if (name === 'workbookPr') {
        const value = attribute(tag, 'date1904');
        date1904 = value === '1' || value === 'true';
      } else if (name === 'sheets') inSheets = true;
      else if (name === 'sheet' && inSheets) {
        if (sheets.length >= maxSheets) throw new LyraResourceLimitError('The spreadsheet contains too many sheets.');
        const sheetName = attribute(tag, 'name');
        if (sheetName === undefined) throw malformed();
        sheets.push({ name: unescapeOoxmlText(sheetName), relationship: relationshipId(tag) });
      }
    },
    close(name) {
      if (name === 'sheets') inSheets = false;
    },
  });
  return { sheets, date1904 };
}

/** A non-negative integer written as decimal digits, or NaN for anything else (hex, exponent, sign, blank). */
function decimalIndex(value: string): number {
  const text = value.trim();
  return /^\d{1,15}$/.test(text) ? Number(text) : Number.NaN;
}

interface SheetContext {
  sharedStrings: readonly string[];
  dateStyles: readonly DateStyle[];
  date1904: boolean;
}

function cellValue(
  type: string,
  value: string | undefined,
  inline: string | undefined,
  style: number,
  context: SheetContext,
): unknown {
  switch (type) {
    case 's': {
      // An empty value is a blank cell; the index itself is plain decimal digits only.
      if (value === undefined || value.trim() === '') return undefined;
      const index = decimalIndex(value);
      if (!Number.isInteger(index) || index >= context.sharedStrings.length) throw malformed();
      return context.sharedStrings[index];
    }
    case 'inlineStr':
      return inline === undefined ? undefined : unescapeOoxmlText(inline);
    case 'str':
    case 'e':
      return value === undefined ? undefined : unescapeOoxmlText(value);
    case 'b':
      return value === undefined ? undefined : value.trim() === '1' || value.trim() === 'true';
    case 'd': {
      if (value === undefined) return undefined;
      const text = value.trim();
      const date = new Date(/(?:Z|[+-]\d\d:?\d\d)$/.test(text) || !text.includes('T') ? text : `${text}Z`);
      return Number.isFinite(date.getTime()) ? date : text;
    }
    default: {
      if (value === undefined || value.trim() === '') return undefined;
      const number = Number(value);
      if (!Number.isFinite(number)) return value;
      const shows = context.dateStyles[style];
      const date = shows ? excelSerialToDate(number, context.date1904) : null;
      return (date && shows === 'time' ? clockTimeDate(date) : date) ?? number;
    }
  }
}

const EMPTY_GRID: Omit<XlsxNativeSheet, 'name'> = { rows: [], startRow: 0, startCol: 0 };

/**
 * Reads one worksheet part into a rectangular grid over its used range: the range starts at the
 * declared `<dimension>` origin when that precedes every value, and ends at the last value cell.
 */
function readWorksheet(
  deps: XlsxNativeDeps,
  bytes: Uint8Array,
  context: SheetContext,
  limits: XlsxNativeLimits,
  cellBudget: { used: number },
): Omit<XlsxNativeSheet, 'name'> {
  const cells = new Map<number, Map<number, unknown>>();
  let minRow = Infinity, minCol = Infinity, maxRow = -1, maxCol = -1;
  let dimension: { row: number; col: number } | null = null;
  let inSheetData = false;
  let rowIndex = -1;
  let colIndex = -1;
  let cell: { row: number; col: number; type: string; style: number } | undefined;
  let value: string | undefined;
  let inline: string | undefined;
  let capture: 'v' | 't' | undefined;
  let phonetic = 0;
  parsePart(deps, bytes, {
    open(name, tag) {
      if (name === 'dimension') {
        dimension = parseCellReference((attribute(tag, 'ref') ?? '').split(':', 1)[0]!);
      } else if (name === 'sheetData') inSheetData = true;
      else if (!inSheetData) return;
      else if (name === 'row') {
        const declared = attribute(tag, 'r');
        const next = declared === undefined ? rowIndex + 1 : Number(declared) - 1;
        if (!Number.isInteger(next) || next < 0 || next >= MAX_SPREADSHEET_ROW) throw malformed();
        rowIndex = next;
        colIndex = -1;
      } else if (name === 'c') {
        const reference = attribute(tag, 'r');
        const parsed = reference === undefined ? null : parseCellReference(reference);
        if (reference !== undefined && !parsed) throw malformed();
        const row = parsed?.row ?? Math.max(rowIndex, 0);
        const col = parsed?.col ?? colIndex + 1;
        if (col >= MAX_SPREADSHEET_COLUMN) throw malformed();
        colIndex = col;
        rowIndex = Math.max(rowIndex, row);
        const style = decimalIndex(attribute(tag, 's') ?? '0');
        cell = { row, col, type: attribute(tag, 't') ?? 'n', style: Number.isInteger(style) ? style : 0 };
        value = undefined;
        inline = undefined;
      } else if (!cell) return;
      else if (name === 'v') {
        capture = 'v';
        value = '';
      } else if (name === 'is') inline = '';
      else if (name === 'rPh') phonetic++;
      else if (name === 't' && inline !== undefined && !phonetic) capture = 't';
    },
    close(name) {
      if (name === 'sheetData') inSheetData = false;
      else if (name === 'v' || name === 't') capture = undefined;
      // A phonetic run outside a cell never opened one, so it cannot close one either.
      else if (name === 'rPh') { if (phonetic > 0) phonetic--; }
      else if (name === 'c' && cell) {
        phonetic = 0;
        const resolved = cellValue(cell.type, value, inline, cell.style, context);
        if (resolved !== undefined) {
          let row = cells.get(cell.row);
          if (!row) cells.set(cell.row, (row = new Map()));
          row.set(cell.col, resolved);
          minRow = Math.min(minRow, cell.row);
          maxRow = Math.max(maxRow, cell.row);
          minCol = Math.min(minCol, cell.col);
          maxCol = Math.max(maxCol, cell.col);
        }
        cell = undefined;
      }
    },
    text(text) {
      if (capture === 'v') value += text;
      else if (capture === 't') inline += text;
    },
  });
  if (maxRow < 0) return EMPTY_GRID;
  const origin = dimension as { row: number; col: number } | null;
  const startRow = origin && origin.row <= minRow && origin.col <= minCol ? origin.row : minRow;
  const startCol = origin && origin.row <= minRow && origin.col <= minCol ? origin.col : minCol;
  const rowCount = maxRow - startRow + 1;
  const colCount = maxCol - startCol + 1;
  assertTableDimensions(rowCount, colCount, limits.maxRows, limits.maxColumns);
  cellBudget.used += rowCount * colCount;
  if (cellBudget.used > limits.maxCells) {
    throw new LyraResourceLimitError('The spreadsheet contains too many expanded cells.');
  }
  const rows: unknown[][] = [];
  for (let row = startRow; row <= maxRow; row++) {
    const values: unknown[] = [];
    const source = cells.get(row);
    if (source) for (const [col, resolved] of source) values[col - startCol] = resolved;
    rows.push(values);
  }
  return { rows, startRow, startCol };
}

/**
 * Reads an Office Open XML workbook into scalar-cell grids, one per sheet in workbook order.
 * Strings (shared, inline and formula results), numbers, booleans, error codes and dates (by
 * number format, in either date system) are read; formatting, formulas and merged-cell spans are
 * not. `checkpoint` runs between sheets and stops the read (resolving `null`) when it returns
 * `false`. Malformed packages reject; exceeded limits reject with `LyraResourceLimitError`.
 */
export async function readXlsxWorkbook(
  source: Uint8Array,
  deps: XlsxNativeDeps,
  limits: XlsxNativeLimits,
  checkpoint: () => Promise<boolean> = async () => true,
): Promise<XlsxNativeSheet[] | null> {
  if (!isZipWorkbook(source)) throw malformed();
  const parts = new PartReader(source, deps, limits.maxExpandedBytes ?? DEFAULT_MAX_EXPANDED_BYTES);
  const root = readRelationships(deps, parts, '');
  const workbookPart = [...root.values()].find((relationship) => relationship.type === 'officeDocument')?.target
    ?? 'xl/workbook.xml';
  const workbookBytes = parts.one(workbookPart);
  if (!workbookBytes) throw malformed();
  const { sheets, date1904 } = readWorkbook(deps, workbookBytes, limits.maxSheets);
  const relationships = readRelationships(deps, parts, workbookPart);
  const targetOf = (type: string): string | undefined =>
    [...relationships.values()].find((relationship) => relationship.type === type)?.target;
  const sharedStringsPart = targetOf('sharedStrings');
  const stylesPart = targetOf('styles');
  const shared = parts.read([sharedStringsPart, stylesPart].filter((name): name is string => name !== undefined));
  const context: SheetContext = {
    sharedStrings: readSharedStrings(
      deps,
      sharedStringsPart ? shared.get(sharedStringsPart.toLowerCase()) : undefined,
      limits.maxSharedStrings ?? MAX_SHARED_STRINGS,
    ),
    dateStyles: readDateStyles(deps, stylesPart ? shared.get(stylesPart.toLowerCase()) : undefined),
    date1904,
  };
  shared.clear();
  const cellBudget = { used: 0 };
  const result: XlsxNativeSheet[] = [];
  for (const sheet of sheets) {
    if (!(await checkpoint())) return null;
    const relationship = sheet.relationship === undefined ? undefined : relationships.get(sheet.relationship);
    // Chart sheets, dialog sheets and dangling references have no cell grid.
    const bytes = relationship?.type === 'worksheet' ? parts.one(relationship.target) : undefined;
    result.push({ name: sheet.name, ...(bytes ? readWorksheet(deps, bytes, context, limits, cellBudget) : EMPTY_GRID) });
  }
  return result;
}
