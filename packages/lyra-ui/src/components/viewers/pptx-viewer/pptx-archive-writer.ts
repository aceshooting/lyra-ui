import { crc32 } from '../../../internal/crc32.js';
import {
  parseZipStructure,
  ZIP_CENTRAL_FILE_SIGNATURE,
  ZIP_END_SIGNATURE,
  ZIP_EOCD_BYTES,
  ZIP_FLAG_UTF8,
  ZIP_LOCAL_FILE_SIGNATURE,
  zipEntryLookupNames,
} from '../../../internal/zip-resource-guard-parser.js';
import { PPTX_ARCHIVE_ENTRY_LIMIT, PPTX_ARCHIVE_EXPANSION_LIMIT } from './pptx-resource-guard.js';

const MAX_ZIP32_OFFSET = 0xffffffff;

export interface NewPart {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** Adds a name to the taken ones (in lower case), unless a peer could confuse it with one of them. */
export function claimPartName(taken: Set<string>, name: string): boolean {
  const lookups = zipEntryLookupNames(name).map((lookup) => lookup.toLowerCase());
  if (lookups.some((lookup) => taken.has(lookup))) return false;
  for (const lookup of lookups) taken.add(lookup);
  return true;
}

function record(length: number, name: Uint8Array, write: (view: DataView) => void): Uint8Array {
  const bytes = new Uint8Array(length + name.length);
  write(new DataView(bytes.buffer));
  bytes.set(name, length);
  return bytes;
}

/** Exchanges entries of a checked archive. The result has no gaps, so it passes the same checks again. */
export function replaceParts(source: ArrayBuffer, replacements: ReadonlyMap<string, NewPart>): ArrayBuffer | null {
  let parsed;
  try {
    parsed = parseZipStructure(new Uint8Array(source), {
      maxEntries: PPTX_ARCHIVE_ENTRY_LIMIT,
      maxUncompressedBytes: PPTX_ARCHIVE_EXPANSION_LIMIT,
      duplicateNames: 'strict',
    });
  } catch {
    return null;
  }
  if (!parsed) return null;
  const count = parsed.entries.length;
  const starts = parsed.entries.map(({ localOffset }) => localOffset).sort((left, right) => left - right);
  const ends = new Map(starts.map((start, index) => [start, starts[index + 1] ?? parsed.directoryOffset]));
  const encoder = new TextEncoder();
  const remaining = new Map(replacements);
  const local: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let position = 0;
  for (const entry of parsed.entries) {
    const part = remaining.get(entry.name);
    const localOffset = position;
    if (localOffset >= MAX_ZIP32_OFFSET) return null;
    if (part) {
      remaining.delete(entry.name);
      const name = encoder.encode(part.name);
      if (part.bytes.length >= MAX_ZIP32_OFFSET || name.length > 0xffff) return null;
      const crc = crc32(part.bytes);
      const sizes = (header: DataView, at: number): void => {
        header.setUint16(at, 20, true);
        header.setUint16(at + 2, ZIP_FLAG_UTF8, true);
        // The date field counts from 1980-01-01, whose parts are one.
        header.setUint16(at + 8, 0x21, true);
        header.setUint32(at + 10, crc, true);
        header.setUint32(at + 14, part.bytes.length, true);
        header.setUint32(at + 18, part.bytes.length, true);
        header.setUint16(at + 22, name.length, true);
      };
      const header = record(30, name, (fields) => {
        fields.setUint32(0, ZIP_LOCAL_FILE_SIGNATURE, true);
        sizes(fields, 4);
      });
      position += header.length + part.bytes.length;
      local.push(header, part.bytes);
      directory.push(record(46, name, (fields) => {
        fields.setUint32(0, ZIP_CENTRAL_FILE_SIGNATURE, true);
        fields.setUint16(4, 20, true);
        sizes(fields, 6);
        fields.setUint32(42, localOffset, true);
      }));
    } else {
      const stored = new Uint8Array(source, entry.localOffset, ends.get(entry.localOffset)! - entry.localOffset);
      position += stored.length;
      local.push(stored);
      const fields = new Uint8Array(source, entry.centralOffset, entry.centralLength).slice();
      new DataView(fields.buffer).setUint32(42, localOffset, true);
      directory.push(fields);
    }
  }
  const directoryBytes = directory.reduce((sum, entry) => sum + entry.length, 0);
  const totalBytes = position + directoryBytes + ZIP_EOCD_BYTES;
  if (position >= MAX_ZIP32_OFFSET || directoryBytes >= MAX_ZIP32_OFFSET || totalBytes >= MAX_ZIP32_OFFSET) return null;
  const output = new Uint8Array(totalBytes);
  let at = 0;
  for (const part of [...local, ...directory]) {
    output.set(part, at);
    at += part.length;
  }
  const tail = new DataView(output.buffer, at);
  tail.setUint32(0, ZIP_END_SIGNATURE, true);
  tail.setUint16(8, count, true);
  tail.setUint16(10, count, true);
  tail.setUint32(12, directoryBytes, true);
  tail.setUint32(16, position, true);
  return output.buffer;
}
