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
const ODS_TABLE_ROW = 'table-row';
const ODS_TABLE_CELL = 'table-cell';
const ODS_COVERED_TABLE_CELL = 'covered-table-cell';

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

/** Streaming byte-level counter for OpenDocument `table-row` and `table-cell` elements. */
function createOdsComplexityInspector(maxRows: number, maxCells: number): ZipEntryInspector {
  let state: 'text' | 'open' | 'name' = 'text';
  let localName = '';
  let rows = 0;
  let cells = 0;

  const finishName = (): void => {
    state = 'text';
    if (localName === ODS_TABLE_ROW) {
      rows += 1;
      if (rows > maxRows) {
        throw new LyraResourceLimitError('The spreadsheet archive contains too many rows.');
      }
    } else if (localName === ODS_TABLE_CELL || localName === ODS_COVERED_TABLE_CELL) {
      cells += 1;
      if (cells > maxCells) {
        throw new LyraResourceLimitError('The spreadsheet archive contains too many cells.');
      }
    }
    localName = '';
  };

  return {
    write(chunk) {
      let index = 0;
      while (index < chunk.length) {
        if (state === 'name') {
          const byte = chunk[index]!;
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
        if (state === 'open') {
          const byte = chunk[index]!;
          if (isNameStartByte(byte)) {
            state = 'name';
            localName = byte === 0x3a ? '' : String.fromCharCode(byte >= 0x41 && byte <= 0x5a ? byte | 0x20 : byte);
            index += 1;
          } else {
            state = 'text';
          }
          continue;
        }
        const openAt = chunk.indexOf(XML_TAG_OPEN, index);
        if (openAt < 0) return;
        state = 'open';
        index = openAt + 1;
      }
    },
    close() {
      if (state === 'name') finishName();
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
 * packages (`mimetype` + `content.xml`) are bounded on `table-row`/`table-cell` counts, while
 * other OpenDocument/Numbers packages and UTF-16 parts are refused. Legacy binary XLS input is
 * not ZIP-based and passes through to the parser.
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
}
