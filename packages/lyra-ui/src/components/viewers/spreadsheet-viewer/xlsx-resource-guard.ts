import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import {
  assertZipArchiveWithinLimits,
  createXmlComplexityInspectorFactory,
  type ZipEntryInspector,
} from '../archive-viewer/zip-resource-guard.js';

const DEFAULT_MAX_XLSX_ENTRIES = 10_000;
const DEFAULT_MAX_XLSX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const DEFAULT_MAX_XLSX_XML_NODES = 1_000_000;
const DEFAULT_MAX_XLSX_ROWS = 10_000;
const DEFAULT_MAX_XLSX_CELLS = 1_000_000;
/** The smallest binary (XLSB) record SheetJS stores as a cell. */
const MIN_BINARY_CELL_BYTES = 7;
/** Parts that make SheetJS read the archive as OpenDocument, Numbers or a nested workbook. */
const FOREIGN_PACKAGE_PART = /^(?:meta-inf\/manifest\.xml|objectdata\.xml|index\/document\.iwa|(?:.*\/)?index\.zip)$/;

/**
 * SheetJS decodes a part that opens with a UTF-16 byte-order mark, whose two-byte code units the
 * byte-oriented XML count cannot see, so such a part is refused before it reaches the parser.
 */
function refusingUtf16(inner: ZipEntryInspector): ZipEntryInspector {
  let first: number | undefined;
  let checked = false;
  return {
    write(chunk) {
      for (let index = 0; !checked && index < chunk.length; index++) {
        const byte = chunk[index]!;
        if (first === undefined) { first = byte; continue; }
        checked = true;
        if ((first === 0xff && byte === 0xfe) || (first === 0xfe && byte === 0xff)) {
          throw new LyraResourceLimitError('The spreadsheet archive contains a UTF-16 part.');
        }
      }
      inner.write(chunk);
    },
    close: () => inner.close(),
  };
}

export interface XlsxResourceGuardOptions {
  signal?: AbortSignal;
  maxXmlNodes?: number;
  maxRows?: number;
  maxCells?: number;
}

/**
 * Checks ZIP expansion plus worksheet row/cell and XML-node complexity before SheetJS expands an
 * XLSX archive. Every part is measured, because SheetJS parses parts by reference whatever their
 * name; `.bin` parts are bounded by size, while OpenDocument or Numbers packages and UTF-16
 * parts are refused. Legacy binary XLS input is not ZIP-based and passes through to the parser.
 */
export function assertXlsxArchiveWithinLimits(
  source: ArrayBuffer,
  maxEntries = DEFAULT_MAX_XLSX_ENTRIES,
  maxUncompressedBytes = DEFAULT_MAX_XLSX_UNCOMPRESSED_BYTES,
  options: XlsxResourceGuardOptions = {},
): Promise<void> {
  const maxCells = options.maxCells ?? DEFAULT_MAX_XLSX_CELLS;
  const inspectXml = createXmlComplexityInspectorFactory({
    includeEntry: () => true,
    maxNodes: options.maxXmlNodes ?? DEFAULT_MAX_XLSX_XML_NODES,
    maxRows: options.maxRows ?? DEFAULT_MAX_XLSX_ROWS,
    maxCells,
  });
  let binaryBytes = 0;
  return assertZipArchiveWithinLimits(source, {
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
      let inspector = inspectXml(entry)!;
      // Match SheetJS's case-sensitive `.bin` check so uppercase `.BIN` parts cannot bypass UTF-16 refusal.
      if (!entry.name.endsWith('.bin')) inspector = refusingUtf16(inspector);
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
}
