import { assertOoxmlPartsWithinLimits, OFFICE_RELATIONSHIP } from '../../../internal/ooxml-part-guard.js';
import {
  assertZipArchiveMetadataWithinLimits,
  type VerifiedZipEntry,
  type ZipArchiveMetadata,
} from '../../../internal/zip-resource-guard.js';

/** Default ceiling on ZIP entries in a PPTX archive. */
export const PPTX_ARCHIVE_ENTRY_LIMIT = 4_000;
/** Default ceiling on the measured expansion of a PPTX archive. */
export const PPTX_ARCHIVE_EXPANSION_LIMIT = 256 * 1024 * 1024;
const DEFAULT_MAX_PPTX_XML_NODES = 1_000_000;
/** Relationship types whose targets the renderer parses as XML, whatever the target part is named. */
const PPTX_XML_PART_TYPES = new Set(
  [
    'officeDocument', 'slide', 'slideMaster', 'slideLayout', 'notesSlide', 'notesMaster', 'handoutMaster',
    'theme', 'chart', 'diagramData', 'diagramLayout', 'diagramQuickStyle', 'diagramColors', 'diagramDrawing',
    'tableStyles', 'presProps', 'viewProps', 'commentAuthors', 'comments',
  ].map((kind) => OFFICE_RELATIONSHIP + kind),
);

export interface PptxResourceGuardOptions {
  maxEntries?: number;
  maxUncompressedBytes?: number;
  maxXmlNodes?: number;
  signal?: AbortSignal;
  verifiedEntries?: readonly VerifiedZipEntry[];
}

/** Checks ZIP entry count, measured expansion and XML-node complexity before the PPTX renderer opens an archive. */
export function assertPptxArchiveWithinLimits(
  source: ArrayBuffer,
  options: PptxResourceGuardOptions = {},
): Promise<void> {
  return assertOoxmlPartsWithinLimits(source, {
    guardOptions: {
      description: 'PPTX',
      maxEntries: options.maxEntries ?? PPTX_ARCHIVE_ENTRY_LIMIT,
      maxUncompressedBytes: options.maxUncompressedBytes ?? PPTX_ARCHIVE_EXPANSION_LIMIT,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.verifiedEntries ? { verifiedEntries: options.verifiedEntries } : {}),
    },
    partName: /\.(?:xml|rels)$/i,
    isPartType: (type) => PPTX_XML_PART_TYPES.has(type),
    maxNodes: options.maxXmlNodes ?? DEFAULT_MAX_PPTX_XML_NODES,
  });
}

/** Pictures the renderer cannot show by itself. */
export const PPTX_METAFILE_PART = /^ppt\/media\/.+\.(?:emf|wmf)$/i;

/** The entries of a checked archive when it holds metafile pictures, otherwise `null`. */
export function pptxMetafileEntries(
  source: ArrayBuffer,
  verifiedEntries?: readonly VerifiedZipEntry[],
): ZipArchiveMetadata | null {
  if (verifiedEntries) {
    if (!verifiedEntries.some(({ name }) => PPTX_METAFILE_PART.test(name))) return null;
    let totalUncompressedBytes = 0;
    const entries = verifiedEntries.map((entry) => {
      totalUncompressedBytes += entry.uncompressedBytes;
      return Object.freeze({
        name: entry.name,
        dir: entry.name.endsWith('/'),
        compressedBytes: entry.compressedBytes,
        uncompressedBytes: entry.uncompressedBytes,
      });
    });
    return Object.freeze({
      entries: Object.freeze(entries),
      totalUncompressedBytes,
    });
  }
  const archive = assertZipArchiveMetadataWithinLimits(source, {
    description: 'PPTX', maxEntries: PPTX_ARCHIVE_ENTRY_LIMIT, maxUncompressedBytes: PPTX_ARCHIVE_EXPANSION_LIMIT,
  });
  return archive?.entries.some(({ name }) => PPTX_METAFILE_PART.test(name)) ? archive : null;
}
