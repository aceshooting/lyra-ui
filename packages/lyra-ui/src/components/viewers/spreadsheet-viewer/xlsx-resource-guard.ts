import { parseCfbf, readRootStream } from '../../../internal/cfbf.js';
import { hasCfbfMagic } from '../../../internal/file-signatures.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import {
  assertZipArchiveMetadataWithinLimits,
  assertZipArchiveWithinLimits,
  createXmlComplexityInspectorFactory,
  type ZipEntryInspector,
} from '../../../internal/zip-resource-guard.js';
import {
  admitDelimitedSpreadsheet,
  admitTextBehindMarkup,
  decodeMarkupSpreadsheet,
  isMarkupSpreadsheet,
  isTextBehindMarkup,
  readableSpreadsheetText,
} from './spreadsheet-text-guard.js';
import { BINARY_PACKAGE_PART, partKey, readAttributes, readTags } from './xlsx-sheet-guard.js';

const DEFAULT_MAX_XLSX_ENTRIES = 10_000;
const DEFAULT_MAX_XLSX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const DEFAULT_MAX_XLSX_XML_NODES = 1_000_000;
const DEFAULT_MAX_XLSX_ROWS = 10_000;
const DEFAULT_MAX_XLSX_CELLS = 1_000_000;
/** The smallest binary (XLSB) record SheetJS stores as a cell. */
const MIN_BINARY_CELL_BYTES = 7;
/** Exact OpenDocument Spreadsheet package MIME identifier. */
const ODS_MIMETYPE = 'application/vnd.oasis.opendocument.spreadsheet';
/** Maximum bytes accepted for the OpenDocument `mimetype` entry. */
const MAX_ODS_MIMETYPE_BYTES = 256;
/** Parts that make SheetJS read the archive as Numbers or a nested workbook, or read a part under another name. */
const FOREIGN_PACKAGE_PART = /^(?:root entry\/.*|objectdata\.xml|index\/document\.iwa|(?:.*\/)?index\.zip)$/;

const XML_TAG_OPEN = 0x3c;
const XML_TAG_CLOSE = 0x3e;
const XML_SLASH = 0x2f;
const XML_EQUALS = 0x3d;
const XML_QUOTE_DOUBLE = 0x22;
const XML_QUOTE_SINGLE = 0x27;
const XML_AMPERSAND = 0x26;
const XML_BANG = 0x21;
const XML_DASH = 0x2d;
const XML_QUESTION = 0x3f;
const ZIP_LOCAL_FILE_SIGNATURE = 0x04034b50;
const ZIP_END_SIGNATURE = 0x06054b50;
const NON_ZIP_SLICE_BYTES = 64 * 1024;
const MAX_REPEAT_VALUE_CHARS = 64;
const ODS_TABLE_ROW = 'table-row';
const ODS_TABLE_CELL = 'table-cell';
const ODS_COVERED_TABLE_CELL = 'covered-table-cell';
const ODS_NUMBER_ROWS_REPEATED = 'number-rows-repeated';
const ODS_NUMBER_COLUMNS_REPEATED = 'number-columns-repeated';
const ODS_VALUE_TYPE = 'value-type';
/**
 * Names SheetJS also reads as a row or cell: one with a suffix it drops, or its UOF spelling (the
 * UTF-8 bytes of the two Chinese names, one character per byte).
 */
const ODS_ALIAS_NAME = /^(?:(?:table-row|table-cell|covered-table-cell)[^a-z0-9.-]|\u00e8\u00a1\u008c|\u00e6\u0095\u00b0\u00e6\u008d\u00ae)/;

function isXmlWhitespace(byte: number): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d;
}

function isNameStartByte(byte: number): boolean {
  return (byte >= 0x61 && byte <= 0x7a)
    || (byte >= 0x41 && byte <= 0x5a)
    || byte === 0x5f
    || byte === 0x3a
    || byte >= 0x80;
}

function isNameByte(byte: number): boolean {
  return isNameStartByte(byte) || (byte >= 0x30 && byte <= 0x39) || byte === 0x2d || byte === 0x2e;
}

/** Bytes SheetJS accepts in an element name; wider than XML, so no element it reads is missed. */
function isTagNameByte(byte: number): boolean {
  return byte > 0x20 && byte !== XML_TAG_OPEN && byte !== XML_TAG_CLOSE && byte !== XML_SLASH
    && byte !== XML_BANG && byte !== XML_QUESTION && byte !== XML_QUOTE_DOUBLE;
}

function parsePositiveRepeat(raw: string, overflow: boolean): number {
  if (overflow) return Number.POSITIVE_INFINITY;
  const trimmed = raw.trim();
  if (!trimmed) return 1;
  const asNumber = Number(trimmed);
  if (asNumber === Number.POSITIVE_INFINITY) return Number.POSITIVE_INFINITY;
  const asInt = Number.parseInt(trimmed, 10);
  let repeat = 1;
  if (Number.isFinite(asNumber) && asNumber > repeat) repeat = Math.ceil(asNumber);
  if (Number.isFinite(asInt) && asInt > repeat) repeat = asInt;
  return repeat;
}

function isZipHeader(source: ArrayBuffer): boolean {
  if (source.byteLength < 4) return false;
  const sig = new DataView(source).getUint32(0, true);
  return sig === ZIP_LOCAL_FILE_SIGNATURE || sig === ZIP_END_SIGNATURE;
}

/** Whether the bytes start with the first record (BOF) of a BIFF2 to BIFF8 workbook. */
function isLegacyWorkbookStream(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x09 && bytes[1]! <= 0x08;
}

/**
 * The bytes that admission counts and SheetJS reads: text as marked UTF-8, and of a binary `.xls`
 * file only its workbook records, taken out by the bounded compound-file reader of this library.
 */
export function readableSpreadsheetSource(source: ArrayBuffer, maxBytes: number): ArrayBuffer {
  if (!hasCfbfMagic(new Uint8Array(source))) return readableSpreadsheetText(source);
  const archive = parseCfbf(source, 'Excel', maxBytes);
  const records = readRootStream(archive, 'Workbook') ?? readRootStream(archive, 'Book');
  if (!records || !isLegacyWorkbookStream(records)) throw new Error('The spreadsheet format is not supported.');
  return records.slice().buffer;
}

/**
 * Streaming byte-level counter for OpenDocument `table-row` / `table-cell` elements and, for non-ZIP
 * markup workbooks, SpreadsheetML `cell` and HTML `tr`/`td`/`th` table elements.
 *
 * Every OpenDocument row and cell counts once. A `number-rows-repeated` / `number-columns-repeated`
 * expansion counts only where a cell has a value or child markup, because only those are copied
 * when SheetJS expands a sheet: an empty cell or row just advances its position, and spreadsheet
 * programs describe a sheet's unused remainder with such repeats. Row and cell markup SheetJS could
 * read differently from this scanner is refused, so a repeat cannot be hidden from the count.
 */
function createOdsComplexityInspector(
  maxRows: number,
  maxCells: number,
  countMarkupTables = false,
): ZipEntryInspector {
  type State = 'text' | 'open' | 'name' | 'close-name' | 'attr-ws' | 'attr-name' | 'attr-eq' | 'attr-val-start' | 'attr-val'
    | 'other-tag' | 'bang' | 'comment';
  type ActiveTag = 'none' | 'ods-row' | 'ods-cell' | 'html-row' | 'html-cell' | 'xml-cell';
  let state: State = 'text';
  let localName = '';
  let activeTag: ActiveTag = 'none';
  let selfClosing = false;
  /** Name facts of the tag being read: a byte or second colon XML names lack, or an upper-case letter. */
  let nameMalformed = false;
  let namePrefixed = false;
  let nameUpperCase = false;
  let tagIsCovered = false;
  let tagHasValue = false;
  let afterAttribute = false;
  let otherTagQuoted = false;
  let closesOdsElement = false;
  let dashes = 0;
  /** Whether OpenDocument markup was seen, and whether `<` occurred where XML forbids it. */
  let sawOds = !countMarkupTables;
  let strayTagOpen = false;
  let attrLocalName = '';
  let captureKind: 'none' | 'row-repeat' | 'col-repeat' = 'none';
  let quoteByte = 0;
  let attrValue = '';
  let attrOverflow = false;
  let tagRowRepeat = 1;
  let tagColRepeat = 1;
  let currentRowRepeat = 1;
  let rows = 0;
  let cells = 0;
  /** Repeats of the current row that no cell with content has claimed yet. */
  let unclaimedRows = 0;
  /** The repeat of the latest cell tag, which SheetJS applies at the next cell close tag. */
  let lastColRepeat = 1;
  let cellOpen = false;
  let cellHasContent = false;

  const checkBudgets = (addRows: number, addCells: number): void => {
    if (rows + addRows > maxRows) {
      throw new LyraResourceLimitError('The spreadsheet archive contains too many rows.');
    }
    if (cells + addCells > maxCells) {
      throw new LyraResourceLimitError('The spreadsheet archive contains too many cells.');
    }
  };

  const count = (addRows: number, addCells: number): void => {
    checkBudgets(addRows, addCells);
    rows += addRows;
    cells += addCells;
  };

  const refuseMarkup = (): never => {
    throw new LyraResourceLimitError('The spreadsheet archive contains unsupported table markup.');
  };

  const noteStrayTagOpen = (): void => {
    strayTagOpen = true;
    if (sawOds) refuseMarkup();
  };

  /** Only an OpenDocument tag must match SheetJS exactly; HTML attributes are lenient. */
  const requireStrictTag = (): void => {
    if (activeTag === 'ods-row' || activeTag === 'ods-cell') refuseMarkup();
  };

  const startName = (): void => {
    localName = '';
    nameMalformed = false;
    namePrefixed = false;
    nameUpperCase = false;
  };

  const continueName = (byte: number): void => {
    if (byte === 0x3a) {
      if (namePrefixed) nameMalformed = true;
      namePrefixed = true;
      nameUpperCase = false;
      localName = '';
      return;
    }
    const upper = byte >= 0x41 && byte <= 0x5a;
    if (upper) nameUpperCase = true;
    else if (byte >= 0x80 || !isNameByte(byte)) nameMalformed = true;
    if (localName.length <= ODS_COVERED_TABLE_CELL.length) localName += String.fromCharCode(upper ? byte | 0x20 : byte);
  };

  /** Whether the name just read is an OpenDocument row or cell; refuses spellings it cannot track. */
  const isOdsName = (): boolean => {
    const alias = ODS_ALIAS_NAME.test(localName);
    if (!alias && localName !== ODS_TABLE_ROW && localName !== ODS_TABLE_CELL && localName !== ODS_COVERED_TABLE_CELL) {
      return false;
    }
    sawOds = true;
    if (alias || nameMalformed || strayTagOpen) refuseMarkup();
    return true;
  };

  const commitActiveTag = (): void => {
    if (activeTag === 'ods-row') {
      // SheetJS is case-sensitive: it skips an upper-case tag, whose repeat then affects nothing.
      count(1, 0);
      if (!nameUpperCase) {
        unclaimedRows = tagRowRepeat - 1;
        // The repeat of a self-closing row stays in force for the cells that follow it.
        currentRowRepeat = tagRowRepeat;
        cellHasContent = true;
      }
    } else if (activeTag === 'ods-cell') {
      count(0, 1);
      if (!nameUpperCase) {
        lastColRepeat = tagColRepeat;
        if (cellOpen) {
          cellHasContent = true;
        } else if (!selfClosing && !tagIsCovered) {
          cellOpen = true;
          cellHasContent = tagHasValue;
        }
      }
    } else if (activeTag === 'html-row') {
      checkBudgets(1, 0);
      rows += 1;
      currentRowRepeat = 1;
    } else if (activeTag === 'html-cell') {
      checkBudgets(0, 1);
      cells += 1;
    } else if (activeTag === 'xml-cell') {
      checkBudgets(0, 1);
      cells += 1;
    }
    activeTag = 'none';
    selfClosing = false;
    tagRowRepeat = 1;
    tagColRepeat = 1;
  };

  const finishName = (): void => {
    // HTML and SpreadsheetML names end at the first byte XML names lack.
    const matched = countMarkupTables ? localName.replace(/[^a-z0-9._-].*$/s, '') : localName;
    const ods = isOdsName();
    localName = '';
    tagRowRepeat = 1;
    tagColRepeat = 1;
    selfClosing = false;
    afterAttribute = false;
    tagHasValue = false;
    if (ods) {
      activeTag = matched === ODS_TABLE_ROW ? 'ods-row' : 'ods-cell';
      tagIsCovered = matched === ODS_COVERED_TABLE_CELL;
      state = 'attr-ws';
    } else if (countMarkupTables && matched === 'tr') {
      activeTag = 'html-row';
      state = 'attr-ws';
    } else if (countMarkupTables && (matched === 'td' || matched === 'th')) {
      activeTag = 'html-cell';
      state = 'attr-ws';
    } else if (countMarkupTables && matched === 'cell') {
      activeTag = 'xml-cell';
      state = 'attr-ws';
    } else {
      activeTag = 'none';
      cellHasContent = true;
      closesOdsElement = false;
      otherTagQuoted = false;
      state = 'other-tag';
    }
  };

  const finishCloseName = (): void => {
    closesOdsElement = isOdsName();
    if (closesOdsElement && !nameUpperCase) {
      if (localName === ODS_TABLE_ROW) {
        currentRowRepeat = 1;
        unclaimedRows = 0;
      } else if (localName === ODS_TABLE_CELL) {
        // Without its own open tag, SheetJS stores the latest cell again.
        if (!cellOpen || cellHasContent) {
          count(unclaimedRows, currentRowRepeat * lastColRepeat - (cellOpen ? 1 : 0));
          unclaimedRows = 0;
        }
        cellOpen = false;
      }
    }
    localName = '';
    otherTagQuoted = false;
    state = 'other-tag';
  };

  const applyCapturedAttr = (): void => {
    if (captureKind === 'none') return;
    const repeat = parsePositiveRepeat(attrValue, attrOverflow);
    if (captureKind === 'row-repeat') {
      tagRowRepeat = Math.max(tagRowRepeat, repeat);
      // An unreadable or unbounded repeat is refused even on an empty row or cell.
      if (repeat === Number.POSITIVE_INFINITY) checkBudgets(repeat, 0);
    } else if (captureKind === 'col-repeat') {
      tagColRepeat = Math.max(tagColRepeat, repeat);
      if (repeat === Number.POSITIVE_INFINITY) checkBudgets(0, repeat);
    }
    captureKind = 'none';
    attrValue = '';
    attrOverflow = false;
  };

  return {
    write(chunk) {
      let index = 0;
      while (index < chunk.length) {
        const byte = chunk[index]!;
        if (state === 'text') {
          const openAt = chunk.indexOf(XML_TAG_OPEN, index);
          if (openAt < 0) return;
          state = 'open';
          index = openAt + 1;
          continue;
        }
        if (state === 'open') {
          if (byte === XML_SLASH) {
            state = 'close-name';
            startName();
            index += 1;
          } else if (isTagNameByte(byte)) {
            state = 'name';
            startName();
          } else if (byte === XML_BANG) {
            state = 'bang';
            dashes = 0;
            index += 1;
          } else {
            if (byte === XML_TAG_OPEN) noteStrayTagOpen();
            state = 'text';
          }
          continue;
        }
        if (state === 'bang') {
          if (byte !== XML_DASH) {
            state = 'text';
            continue;
          }
          dashes += 1;
          index += 1;
          if (dashes === 2) {
            state = 'comment';
            dashes = 0;
          }
          continue;
        }
        if (state === 'comment') {
          if (byte === XML_DASH) dashes += 1;
          else {
            if (byte === XML_TAG_CLOSE && dashes >= 2) state = 'text';
            dashes = 0;
          }
          index += 1;
          continue;
        }
        if (state === 'other-tag') {
          if (byte === XML_TAG_OPEN) {
            noteStrayTagOpen();
            state = 'open';
          } else if (byte === XML_TAG_CLOSE && !otherTagQuoted) {
            state = 'text';
          } else if (closesOdsElement && !isXmlWhitespace(byte)) {
            refuseMarkup();
          } else if (byte === XML_QUOTE_DOUBLE) {
            otherTagQuoted = !otherTagQuoted;
          }
          index += 1;
          continue;
        }
        if (state === 'close-name' || state === 'name') {
          if (isTagNameByte(byte)) {
            continueName(byte);
            index += 1;
          } else if (state === 'name') {
            finishName();
          } else {
            finishCloseName();
          }
          continue;
        }
        if (state === 'attr-ws') {
          if (byte === XML_TAG_CLOSE) {
            commitActiveTag();
            state = 'text';
            index += 1;
          } else if (byte === XML_SLASH) {
            if (selfClosing) requireStrictTag();
            selfClosing = true;
            index += 1;
          } else if (byte === XML_TAG_OPEN) {
            requireStrictTag();
            noteStrayTagOpen();
            commitActiveTag();
            state = 'open';
            index += 1;
          } else if (isNameStartByte(byte)) {
            if (selfClosing || afterAttribute || byte >= 0x80) requireStrictTag();
            selfClosing = false;
            state = 'attr-name';
            attrLocalName = byte === 0x3a ? '' : String.fromCharCode(byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte);
            index += 1;
          } else {
            if (selfClosing || !isXmlWhitespace(byte)) requireStrictTag();
            if (!isXmlWhitespace(byte)) selfClosing = false;
            afterAttribute = false;
            index += 1;
          }
          continue;
        }
        if (state === 'attr-name') {
          if (!isNameByte(byte)) {
            if (byte !== XML_EQUALS) requireStrictTag();
            // SheetJS drops an underscore suffix from an attribute name.
            const suffix = attrLocalName.indexOf('_');
            if (suffix > 0) attrLocalName = attrLocalName.slice(0, suffix);
            if (attrLocalName === ODS_VALUE_TYPE) tagHasValue = true;
            if (activeTag === 'ods-row' && attrLocalName === ODS_NUMBER_ROWS_REPEATED) {
              captureKind = 'row-repeat';
            } else if (activeTag === 'ods-cell' && attrLocalName === ODS_NUMBER_COLUMNS_REPEATED) {
              captureKind = 'col-repeat';
            } else {
              captureKind = 'none';
            }
            attrLocalName = '';
            state = 'attr-eq';
            continue;
          }
          if (byte >= 0x80) requireStrictTag();
          if (byte === 0x3a) {
            attrLocalName = '';
          } else if (attrLocalName.length <= ODS_NUMBER_COLUMNS_REPEATED.length) {
            attrLocalName += String.fromCharCode(byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte);
          }
          index += 1;
          continue;
        }
        if (state === 'attr-eq') {
          if (byte === XML_EQUALS) {
            state = 'attr-val-start';
            index += 1;
          } else if (isXmlWhitespace(byte)) {
            index += 1;
          } else {
            captureKind = 'none';
            state = 'attr-ws';
          }
          continue;
        }
        if (state === 'attr-val-start') {
          if (byte !== XML_QUOTE_DOUBLE) requireStrictTag();
          if (byte === XML_QUOTE_DOUBLE || byte === XML_QUOTE_SINGLE) {
            quoteByte = byte;
            attrValue = '';
            attrOverflow = false;
            state = 'attr-val';
            index += 1;
          } else if (isXmlWhitespace(byte)) {
            index += 1;
          } else {
            quoteByte = 0;
            attrValue = '';
            attrOverflow = false;
            state = 'attr-val';
          }
          continue;
        }
        // state === 'attr-val'
        if (byte === XML_TAG_OPEN) requireStrictTag();
        if (quoteByte !== 0) {
          if (byte === quoteByte) {
            applyCapturedAttr();
            afterAttribute = true;
            state = 'attr-ws';
            index += 1;
            continue;
          }
        } else if (isXmlWhitespace(byte) || byte === XML_TAG_CLOSE || byte === XML_SLASH || byte === XML_TAG_OPEN) {
          applyCapturedAttr();
          state = 'attr-ws';
          continue;
        }
        if (captureKind !== 'none' && !attrOverflow) {
          if (byte === XML_AMPERSAND || byte >= 0x80) {
            // References and wider characters, which SheetJS may read as white space, fail closed.
            attrOverflow = true;
          } else if (attrValue.length > 0 || !isXmlWhitespace(byte)) {
            if (attrValue.length < MAX_REPEAT_VALUE_CHARS) {
              attrValue += String.fromCharCode(byte);
            } else if (!isXmlWhitespace(byte)) {
              attrOverflow = true;
            }
          }
        }
        index += 1;
      }
    },
    close() {
      if (state === 'name') finishName();
      else if (state === 'attr-val') applyCapturedAttr();
      if (activeTag !== 'none') commitActiveTag();
      state = 'text';
    },
  };
}

/**
 * SheetJS decodes any part that opens with a UTF-16 byte order mark, so such a part is counted as
 * one byte per character. A part without the mark passes through unchanged.
 */
function countUtf16Markup(inspector: ZipEntryInspector): ZipEntryInspector {
  const head: number[] = [];
  let encoding: 'pending' | 'bytes' | 'le' | 'be' = 'pending';
  let low: number | undefined;
  const narrow = (chunk: Uint8Array): Uint8Array => {
    const characters = new Uint8Array((chunk.length + 1) >> 1);
    let length = 0;
    for (const byte of chunk) {
      if (low === undefined) {
        low = byte;
        continue;
      }
      const code = encoding === 'le' ? low | (byte << 8) : (low << 8) | byte;
      characters[length++] = code < 0x80 ? code : 0x80;
      low = undefined;
    }
    return characters.subarray(0, length);
  };
  const forward = (chunk: Uint8Array): void => inspector.write(encoding === 'bytes' ? chunk : narrow(chunk));
  return {
    write(chunk) {
      if (encoding !== 'pending') {
        forward(chunk);
        return;
      }
      let index = 0;
      while (head.length < 2 && index < chunk.length) head.push(chunk[index++]!);
      if (head.length < 2) return;
      if (head[0] === 0xff && head[1] === 0xfe) encoding = 'le';
      else if (head[0] === 0xfe && head[1] === 0xff) encoding = 'be';
      else {
        encoding = 'bytes';
        inspector.write(Uint8Array.from(head));
      }
      if (index < chunk.length) forward(chunk.subarray(index));
    },
    close() {
      if (encoding === 'pending' && head.length > 0) inspector.write(Uint8Array.from(head));
      inspector.close();
    },
  };
}

export interface XlsxResourceGuardOptions {
  signal?: AbortSignal;
  maxXmlNodes?: number;
  maxRows?: number;
  maxCells?: number;
}

function spannedArea(tag: string): number {
  let area = 1;
  if (!/(?:col|row)span/i.test(tag)) return area;
  for (const [name, value] of readAttributes(tag)) {
    if (!/^(?:col|row)span$/i.test(name)) continue;
    area *= parsePositiveRepeat(value, value.length > MAX_REPEAT_VALUE_CHARS || /&|[^\0-\x7f]/.test(value));
  }
  return area;
}

/**
 * The cells that the spans of an HTML file cover beside their own. SheetJS finds the tables first and
 * then takes the comments out of each. Tables, rows and cells are cut here as `html_to_sheet()` cuts
 * them; the spans of a cell are read from all that comes before its first `>`, whatever tag that is.
 */
function countSpannedCells(text: string, maxCells: number): number {
  const tables: string[] = [];
  const open = /<table\b[^<>]*>/gi;
  const close = /<\/table>/gi;
  for (let table; (table = open.exec(text));) {
    close.lastIndex = open.lastIndex;
    if (!close.test(text)) break;
    tables.push(text.slice(table.index, close.lastIndex));
    open.lastIndex = close.lastIndex;
  }
  let cells = 0;
  for (const table of tables.length > 0 ? tables : [text]) {
    let rest = '';
    let at = 0;
    for (let start = 0; at >= 0 && (start = table.indexOf('<!--', at)) >= 0;) {
      rest += table.slice(at, start);
      at = table.indexOf('-->', start + 4);
      if (at >= 0) at += 3;
    }
    if (at >= 0) rest += table.slice(at);
    const end = rest.search(/<\/table/i);
    for (const row of rest.slice(Math.max(0, rest.search(/<table/i)), end < 0 ? undefined : end).split(/:?<tr[^<>]*>/i)) {
      if (!/^<t[dh]/i.test(row.trim())) continue;
      for (const part of row.trim().split(/<\/t[dh]>/i)) {
        const cell = part.trim();
        if (!/<t[dh]/i.test(cell)) continue;
        const close = cell.indexOf('>');
        // Without a `>` the last character is lost. The second reading finds a value that is cut off.
        cells += Math.max(spannedArea(cell.slice(0, close)), spannedArea(`${close < 0 ? cell : cell.slice(0, close)}"`)) - 1;
        if (cells > maxCells) throw new LyraResourceLimitError('The spreadsheet archive contains too many cells.');
      }
    }
  }
  return cells;
}

/** Passes a part on and hands over all of it at its end. */
function inspectWhole(inspector: ZipEntryInspector, inspect: (content: Uint8Array) => void): ZipEntryInspector {
  const chunks: Uint8Array[] = [];
  let size = 0;
  return {
    write(chunk) {
      inspector.write(chunk);
      size += chunk.byteLength;
      chunks.push(chunk.slice());
    },
    close() {
      inspector.close();
      const content = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        content.set(chunk, offset);
        offset += chunk.byteLength;
      }
      inspect(content);
    },
  };
}

/** SheetJS reads a linked workbook again for every time that the content types list it. */
function refuseRepeatedLinks(contentTypes: Uint8Array): void {
  const links = readTags(contentTypes, /^<(?:\w*:)?Override[ \r\n]/)
    .filter((override) => /externallink/i.test(override.get('ContentType') ?? ''))
    .map((override) => partKey(override.get('PartName') ?? '').replace(/^\//, ''));
  if (new Set(links).size < links.length) throw new Error('The spreadsheet lists a linked workbook more than once.');
}

/**
 * Checks whether a ZIP-based workbook is an `.xlsb` or `.ods` package that requires the optional
 * SheetJS peer rather than the built-in XML-only `.xlsx`/`.xlsm` reader.
 */
export function requiresSheetJsZipReader(source: ArrayBuffer): boolean {
  const metadata = assertZipArchiveMetadataWithinLimits(source, {
    description: 'spreadsheet',
    maxEntries: DEFAULT_MAX_XLSX_ENTRIES,
    maxUncompressedBytes: Number.POSITIVE_INFINITY,
    allowNonZip: true,
  });
  if (!metadata) return false;
  let hasXmlWorkbook = false;
  let hasBinaryWorkbook = false;
  let hasOdsMimetype = false;
  let hasOdsContent = false;
  for (const entry of metadata.entries) {
    const name = entry.name.toLowerCase().replace(/[\\/]+/g, '/').replace(/^\//, '');
    if (name === 'xl/workbook.xml') hasXmlWorkbook = true;
    else if (name === 'xl/workbook.bin') hasBinaryWorkbook = true;
    else if (name === 'mimetype') hasOdsMimetype = true;
    else if (name === 'content.xml') hasOdsContent = true;
  }
  return !hasXmlWorkbook && (hasBinaryWorkbook || (hasOdsMimetype && hasOdsContent));
}

/**
 * Checks ZIP expansion plus worksheet row/cell and XML-node complexity before SheetJS expands an
 * XLSX, XLSM, XLSB, or ODS archive. Every part is measured, because SheetJS parses parts by
 * reference whatever their name; `.bin` parts are bounded by size, valid OpenDocument Spreadsheet
 * packages (`mimetype` + `content.xml`) are bounded on `table-row`/`table-cell` counts, with the
 * repeats of cells that hold content expanded, while other OpenDocument/Numbers packages and UTF-16 parts are refused. Non-ZIP input
 * is admitted only for the BIFF records of a bounded `.xls` binary, UTF-8 XML/FODS/SpreadsheetML/HTML
 * workbooks that pass the same XML/row/cell admission ceilings, and delimited text whose rows and
 * cells pass them. Another format is an ordinary error, not a resource limit. Resolves to whether
 * the source is an Office Open XML package, whose sheets refer to their parts.
 */
export async function assertXlsxArchiveWithinLimits(
  source: ArrayBuffer,
  maxEntries = DEFAULT_MAX_XLSX_ENTRIES,
  maxUncompressedBytes = DEFAULT_MAX_XLSX_UNCOMPRESSED_BYTES,
  options: XlsxResourceGuardOptions = {},
): Promise<boolean> {
  const maxRows = options.maxRows ?? DEFAULT_MAX_XLSX_ROWS;
  const maxCells = options.maxCells ?? DEFAULT_MAX_XLSX_CELLS;
  const inspectXml = createXmlComplexityInspectorFactory({
    includeEntry: () => true,
    isBinaryEntry: (name) => BINARY_PACKAGE_PART.test(name),
    maxNodes: options.maxXmlNodes ?? DEFAULT_MAX_XLSX_XML_NODES,
    maxRows,
    maxCells,
  });
  const isZip = isZipHeader(source);
  let binaryBytes = 0;
  let hasManifest = false;
  let hasOdsMimetype = false;
  let hasOdsContent = false;
  let hasOoxmlWorkbook = false;
  await assertZipArchiveWithinLimits(source, {
    description: 'spreadsheet',
    maxEntries,
    maxUncompressedBytes,
    allowNonZip: true,
    signal: options.signal,
    createInspector: (entry) => {
      const name = entry.name.toLowerCase().replace(/[\\/]+/g, '/').replace(/^\//, '');
      if (FOREIGN_PACKAGE_PART.test(name)) {
        throw new Error('The spreadsheet archive is not a supported workbook.');
      }
      if (name === 'meta-inf/manifest.xml') hasManifest = true;
      else if (name === 'content.xml') hasOdsContent = true;
      else if (name === 'xl/workbook.xml' || name === 'xl/workbook.bin' || name === '[content_types].xml') hasOoxmlWorkbook = true;
      const counter = inspectXml(entry)!;
      const inspector = BINARY_PACKAGE_PART.test(name) ? countUtf16Markup(counter) : counter;
      if (name === 'mimetype') {
        if (entry.uncompressedBytes > MAX_ODS_MIMETYPE_BYTES) return inspector;
        return inspectWhole(inspector, (content) => {
          if (new TextDecoder().decode(content).trim() === ODS_MIMETYPE) hasOdsMimetype = true;
        });
      }
      if (name === '[content_types].xml') return inspectWhole(inspector, refuseRepeatedLinks);
      if (name === 'content.xml') {
        const odsInspector = createOdsComplexityInspector(maxRows, maxCells);
        return {
          write(chunk) {
            inspector.write(chunk);
            odsInspector.write(chunk);
          },
          close() {
            inspector.close();
            odsInspector.close();
          },
        };
      }
      if (!name.endsWith('.bin')) return inspector;
      return {
        write(chunk) {
          binaryBytes += chunk.byteLength;
          if (binaryBytes > maxCells * MIN_BINARY_CELL_BYTES) {
            throw new LyraResourceLimitError('The spreadsheet archive contains too many binary records.');
          }
          inspector.write(chunk);
        },
        close: () => inspector.close(),
      };
    },
  });
  if (hasManifest && !(hasOdsMimetype && hasOdsContent && !hasOoxmlWorkbook)) {
    throw new Error('The spreadsheet archive is not a supported workbook.');
  }
  if (isZip) return !hasManifest;

  if (options.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }
  if (source.byteLength > maxUncompressedBytes) {
    throw new LyraResourceLimitError('The expanded spreadsheet archive is too large.');
  }
  const bytes = new Uint8Array(source);
  if (isLegacyWorkbookStream(bytes)) return false;
  if (isMarkupSpreadsheet(bytes)) {
    // Counted as SheetJS decodes it: invalid UTF-8 could otherwise hide markup from the counters.
    const markup = decodeMarkupSpreadsheet(bytes);
    const xmlInspector = inspectXml({
      name: 'workbook.xml',
      compressedBytes: bytes.byteLength,
      uncompressedBytes: bytes.byteLength,
    })!;
    const markupInspector = createOdsComplexityInspector(maxRows, maxCells - countSpannedCells(markup.text, maxCells), true);
    for (let offset = 0; offset < markup.bytes.byteLength; offset += NON_ZIP_SLICE_BYTES) {
      if (options.signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      const slice = markup.bytes.subarray(offset, offset + NON_ZIP_SLICE_BYTES);
      xmlInspector.write(slice);
      markupInspector.write(slice);
    }
    xmlInspector.close();
    markupInspector.close();
    if (isTextBehindMarkup(markup.text)) admitTextBehindMarkup(markup.text, maxRows, maxCells);
    return false;
  }
  if (!admitDelimitedSpreadsheet(bytes, maxRows, maxCells)) throw new Error('The spreadsheet format is not supported.');
  return false;
}
