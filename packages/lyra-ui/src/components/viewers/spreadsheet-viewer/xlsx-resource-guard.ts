import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import {
  assertZipArchiveMetadataWithinLimits,
  assertZipArchiveWithinLimits,
  createXmlComplexityInspectorFactory,
  type ZipEntryInspector,
} from '../../../internal/zip-resource-guard.js';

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
/** Parts that make SheetJS read the archive as Numbers or a nested workbook. */
const FOREIGN_PACKAGE_PART = /^(?:objectdata\.xml|index\/document\.iwa|(?:.*\/)?index\.zip)$/;
/** Power Pivot models (UTF-16 inside) and printer settings, which Excel writes beside the XML parts. */
const BINARY_PACKAGE_PART = /^\/?xl[\\/](?:model|printersettings)[\\/][^\\/]+$/i;

const XML_TAG_OPEN = 0x3c;
const XML_TAG_CLOSE = 0x3e;
const XML_SLASH = 0x2f;
const XML_EQUALS = 0x3d;
const XML_QUOTE_DOUBLE = 0x22;
const XML_QUOTE_SINGLE = 0x27;
const XML_AMPERSAND = 0x26;
const ZIP_LOCAL_FILE_SIGNATURE = 0x04034b50;
const ZIP_END_SIGNATURE = 0x06054b50;
const COMPOUND_FILE_SIGNATURE = 0xe011cfd0;
const COMPOUND_FILE_SIGNATURE_END = 0xe11ab1a1;
const NON_ZIP_SLICE_BYTES = 64 * 1024;
const MAX_REPEAT_VALUE_CHARS = 64;
const ODS_TABLE_ROW = 'table-row';
const ODS_TABLE_CELL = 'table-cell';
const ODS_COVERED_TABLE_CELL = 'covered-table-cell';
const ODS_NUMBER_ROWS_REPEATED = 'number-rows-repeated';
const ODS_NUMBER_COLUMNS_REPEATED = 'number-columns-repeated';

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

function isBoundedLegacyBinaryXls(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const first = view.getUint32(0, true);
  if (first === COMPOUND_FILE_SIGNATURE) {
    if (bytes.byteLength === 4) return true;
    return bytes.byteLength >= 8 && view.getUint32(4, true) === COMPOUND_FILE_SIGNATURE_END;
  }
  // Legacy BIFF2-BIFF5 BOF record header (0x0009..0x0809).
  return bytes[0] === 0x09 && bytes[1]! <= 0x08;
}

function isUtf8MarkupSpreadsheet(bytes: Uint8Array): boolean {
  let index = 0;
  if (bytes.byteLength >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    index = 3;
  }
  while (index < bytes.byteLength && isXmlWhitespace(bytes[index]!)) index += 1;
  return index < bytes.byteLength && bytes[index] === XML_TAG_OPEN;
}

/**
 * Streaming byte-level counter for OpenDocument `table-row` / `table-cell` elements (multiplying
 * by `number-rows-repeated` and `number-columns-repeated`) and, for non-ZIP markup workbooks,
 * SpreadsheetML `cell` and HTML `tr`/`td`/`th` table elements.
 */
function createOdsComplexityInspector(
  maxRows: number,
  maxCells: number,
  countMarkupTables = false,
): ZipEntryInspector {
  type State = 'text' | 'open' | 'name' | 'close-name' | 'attr-ws' | 'attr-name' | 'attr-eq' | 'attr-val-start' | 'attr-val';
  type ActiveTag = 'none' | 'ods-row' | 'ods-cell' | 'html-row' | 'html-cell' | 'xml-cell';
  let state: State = 'text';
  let localName = '';
  let activeTag: ActiveTag = 'none';
  let selfClosing = false;
  let attrLocalName = '';
  let captureKind: 'none' | 'row-repeat' | 'col-repeat' | 'html-colspan' | 'html-rowspan' = 'none';
  let quoteByte = 0;
  let attrValue = '';
  let attrOverflow = false;
  let tagRowRepeat = 1;
  let tagColRepeat = 1;
  let currentRowRepeat = 1;
  let rows = 0;
  let cells = 0;

  const checkBudgets = (addRows: number, addCells: number): void => {
    if (rows + addRows > maxRows) {
      throw new LyraResourceLimitError('The spreadsheet archive contains too many rows.');
    }
    if (cells + addCells > maxCells) {
      throw new LyraResourceLimitError('The spreadsheet archive contains too many cells.');
    }
  };

  const commitActiveTag = (): void => {
    if (activeTag === 'ods-row') {
      checkBudgets(tagRowRepeat, 0);
      rows += tagRowRepeat;
      currentRowRepeat = selfClosing ? 1 : tagRowRepeat;
    } else if (activeTag === 'ods-cell') {
      const expanded = currentRowRepeat * tagColRepeat;
      checkBudgets(0, expanded);
      cells += expanded;
    } else if (activeTag === 'html-row') {
      checkBudgets(1, 0);
      rows += 1;
      currentRowRepeat = 1;
    } else if (activeTag === 'html-cell') {
      const expanded = tagRowRepeat * tagColRepeat;
      checkBudgets(0, expanded);
      cells += expanded;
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
    const matched = localName;
    localName = '';
    tagRowRepeat = 1;
    tagColRepeat = 1;
    selfClosing = false;
    if (matched === ODS_TABLE_ROW) {
      activeTag = 'ods-row';
      state = 'attr-ws';
    } else if (matched === ODS_TABLE_CELL || matched === ODS_COVERED_TABLE_CELL) {
      activeTag = 'ods-cell';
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
      state = 'text';
    }
  };

  const finishCloseName = (): void => {
    if (localName === ODS_TABLE_ROW) currentRowRepeat = 1;
    localName = '';
    state = 'text';
  };

  const applyCapturedAttr = (): void => {
    if (captureKind === 'none') return;
    const repeat = parsePositiveRepeat(attrValue, attrOverflow);
    if (captureKind === 'row-repeat') {
      tagRowRepeat = Math.max(tagRowRepeat, repeat);
      checkBudgets(tagRowRepeat, 0);
    } else if (captureKind === 'col-repeat') {
      tagColRepeat = Math.max(tagColRepeat, repeat);
      checkBudgets(0, currentRowRepeat * tagColRepeat);
    } else if (captureKind === 'html-colspan') {
      tagColRepeat = Math.max(tagColRepeat, repeat);
      checkBudgets(0, tagRowRepeat * tagColRepeat);
    } else if (captureKind === 'html-rowspan') {
      tagRowRepeat = Math.max(tagRowRepeat, repeat);
      checkBudgets(0, tagRowRepeat * tagColRepeat);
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
            localName = '';
            index += 1;
          } else if (isNameStartByte(byte)) {
            state = 'name';
            localName = byte === 0x3a ? '' : String.fromCharCode(byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte);
            index += 1;
          } else {
            state = 'text';
          }
          continue;
        }
        if (state === 'close-name') {
          if (!isNameByte(byte)) {
            finishCloseName();
            continue;
          }
          if (byte === 0x3a) {
            localName = '';
          } else if (localName.length <= ODS_COVERED_TABLE_CELL.length) {
            localName += String.fromCharCode(byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte);
          }
          index += 1;
          continue;
        }
        if (state === 'name') {
          if (!isNameByte(byte)) {
            finishName();
            continue;
          }
          if (byte === 0x3a) {
            localName = '';
          } else if (localName.length <= ODS_COVERED_TABLE_CELL.length) {
            localName += String.fromCharCode(byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte);
          }
          index += 1;
          continue;
        }
        if (state === 'attr-ws') {
          if (byte === XML_TAG_CLOSE) {
            commitActiveTag();
            state = 'text';
            index += 1;
          } else if (byte === XML_SLASH) {
            selfClosing = true;
            index += 1;
          } else if (byte === XML_TAG_OPEN) {
            commitActiveTag();
            state = 'open';
            index += 1;
          } else if (isNameStartByte(byte)) {
            selfClosing = false;
            state = 'attr-name';
            attrLocalName = byte === 0x3a ? '' : String.fromCharCode(byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte);
            index += 1;
          } else {
            if (!isXmlWhitespace(byte)) selfClosing = false;
            index += 1;
          }
          continue;
        }
        if (state === 'attr-name') {
          if (!isNameByte(byte)) {
            if (activeTag === 'ods-row' && attrLocalName === ODS_NUMBER_ROWS_REPEATED) {
              captureKind = 'row-repeat';
            } else if (activeTag === 'ods-cell' && attrLocalName === ODS_NUMBER_COLUMNS_REPEATED) {
              captureKind = 'col-repeat';
            } else if (activeTag === 'html-cell' && attrLocalName === 'colspan') {
              captureKind = 'html-colspan';
            } else if (activeTag === 'html-cell' && attrLocalName === 'rowspan') {
              captureKind = 'html-rowspan';
            } else {
              captureKind = 'none';
            }
            attrLocalName = '';
            state = 'attr-eq';
            continue;
          }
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
        if (quoteByte !== 0) {
          if (byte === quoteByte) {
            applyCapturedAttr();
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
          if (byte === XML_AMPERSAND) {
            // Character/entity references inside numeric repeat counts fail closed.
            attrOverflow = true;
          } else if (!(attrValue.length === 0 && (isXmlWhitespace(byte) || byte === 0x30))) {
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

export interface XlsxResourceGuardOptions {
  signal?: AbortSignal;
  maxXmlNodes?: number;
  maxRows?: number;
  maxCells?: number;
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
 * packages (`mimetype` + `content.xml`) are bounded on `table-row`/`table-cell` repeat-expanded
 * counts, while other OpenDocument/Numbers packages and UTF-16 parts are refused. Non-ZIP input
 * is admitted only for bounded CFBF/BIFF `.xls` binaries or UTF-8 XML/FODS/SpreadsheetML/HTML
 * workbooks that pass the same XML/row/cell admission ceilings.
 */
export async function assertXlsxArchiveWithinLimits(
  source: ArrayBuffer,
  maxEntries = DEFAULT_MAX_XLSX_ENTRIES,
  maxUncompressedBytes = DEFAULT_MAX_XLSX_UNCOMPRESSED_BYTES,
  options: XlsxResourceGuardOptions = {},
): Promise<void> {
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
        throw new LyraResourceLimitError('The spreadsheet archive is not a supported workbook.');
      }
      if (name === 'meta-inf/manifest.xml') hasManifest = true;
      else if (name === 'content.xml') hasOdsContent = true;
      else if (name === 'xl/workbook.xml' || name === 'xl/workbook.bin') hasOoxmlWorkbook = true;
      const inspector = inspectXml(entry)!;
      if (name === 'mimetype') {
        if (entry.uncompressedBytes > MAX_ODS_MIMETYPE_BYTES) return inspector;
        const chunks: Uint8Array[] = [];
        let seen = 0;
        return {
          write(chunk) {
            inspector.write(chunk);
            seen += chunk.byteLength;
            chunks.push(chunk.slice());
          },
          close() {
            inspector.close();
            const combined = new Uint8Array(seen);
            let offset = 0;
            for (const part of chunks) {
              combined.set(part, offset);
              offset += part.byteLength;
            }
            if (new TextDecoder().decode(combined).trim() === ODS_MIMETYPE) {
              hasOdsMimetype = true;
            }
          },
        };
      }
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
    throw new LyraResourceLimitError('The spreadsheet archive is not a supported workbook.');
  }
  if (isZip) return;

  if (options.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }
  if (source.byteLength > maxUncompressedBytes) {
    throw new LyraResourceLimitError('The expanded spreadsheet archive is too large.');
  }
  const bytes = new Uint8Array(source);
  if (isBoundedLegacyBinaryXls(bytes)) return;
  if (isUtf8MarkupSpreadsheet(bytes)) {
    const xmlInspector = inspectXml({
      name: 'workbook.xml',
      compressedBytes: bytes.byteLength,
      uncompressedBytes: bytes.byteLength,
    })!;
    const markupInspector = createOdsComplexityInspector(maxRows, maxCells, true);
    for (let offset = 0; offset < bytes.byteLength; offset += NON_ZIP_SLICE_BYTES) {
      if (options.signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      const slice = bytes.subarray(offset, Math.min(offset + NON_ZIP_SLICE_BYTES, bytes.byteLength));
      xmlInspector.write(slice);
      markupInspector.write(slice);
    }
    xmlInspector.close();
    markupInspector.close();
    return;
  }
  throw new LyraResourceLimitError('The spreadsheet format is not supported.');
}
