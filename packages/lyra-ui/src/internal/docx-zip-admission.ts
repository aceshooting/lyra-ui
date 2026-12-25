import { parseZipStructure, ZipStructureError } from './zip-resource-guard-parser.js';

/** Shared admission ceilings for DOCX rendering and editing. */
export const DOCX_ZIP_LIMITS = Object.freeze({
  input: 16 * 1024 * 1024,
  entries: 2048,
  entry: 16 * 1024 * 1024,
  expanded: 64 * 1024 * 1024,
  xml: 16 * 1024 * 1024,
  nodes: 250_000,
  depth: 128,
});

export class DocxZipAdmissionError extends Error {
  constructor(readonly code: 'invalid-document' | 'resource-limit' | 'aborted') { super(code); }
}

function fail(code: DocxZipAdmissionError['code'] = 'invalid-document'): never {
  throw new DocxZipAdmissionError(code);
}

export interface DocxZipEntry { name: string; size: number; packed: number; crc: number; method: number; flags: number; offset: number; start: number; end: number }
export function validDocxZipName(name: string): boolean {
  return name.length > 0 && name.length <= 512 && !/[\\%\x00-\x20\x7f:?#]/.test(name) &&
    !name.startsWith('/') && name.split('/').every((part, i, all) => part !== '.' && part !== '..' && (part !== '' || i === all.length - 1));
}

export function inspectDocxZip(bytes: Uint8Array, signal?: AbortSignal, requireParts = true): DocxZipEntry[] {
  if (signal?.aborted) fail('aborted');
  if (bytes.length > DOCX_ZIP_LIMITS.input) fail('resource-limit');
  let parsed;
  try {
    parsed = parseZipStructure(bytes, {
      maxEntries: DOCX_ZIP_LIMITS.entries,
      maxEntryBytes: DOCX_ZIP_LIMITS.entry,
      maxUncompressedBytes: DOCX_ZIP_LIMITS.expanded,
      ...(signal ? { signal } : {}),
      duplicateNames: 'case-insensitive',
      strictAdmission: true,
      validateName: validDocxZipName,
    });
  } catch (error) {
    if (error instanceof ZipStructureError) {
      if (error.code === 'aborted') fail('aborted');
      if (error.code === 'too-many-entries' || error.code === 'oversized-entry' || error.code === 'too-large') {
        fail('resource-limit');
      }
    }
    fail('invalid-document');
  }
  if (!parsed) fail();
  const entries: DocxZipEntry[] = parsed.entries.map((entry) => ({
    name: entry.name,
    flags: entry.flags,
    size: entry.uncompressedBytes,
    packed: entry.compressedBytes,
    crc: entry.crc,
    method: entry.compression,
    offset: entry.localOffset,
    start: entry.dataOffset,
    end: entry.recordEnd,
  }));
  if (requireParts) {
    for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml']) {
      if (!entries.some((entry) => entry.name === name)) fail();
    }
  }
  return entries;
}
