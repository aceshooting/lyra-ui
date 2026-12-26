import { crc32 } from '../../../internal/crc32.js';
import { metafileKind } from '../../../internal/file-signatures.js';
import { drawStoredPictures } from '../../../internal/metafile/office-pictures.js';
import { MAX_METAFILE_BYTES, type StoredPicture } from '../../../internal/office-art.js';
import { directoryOf, parseXml, resolveTarget, ZipPartReader } from '../../../internal/zip-part-reader.js';
import {
  parseZipStructure,
  ZIP_CENTRAL_FILE_SIGNATURE,
  ZIP_END_SIGNATURE,
  ZIP_EOCD_BYTES,
  ZIP_FLAG_UTF8,
  ZIP_LOCAL_FILE_SIGNATURE,
  zipEntryLookupNames,
} from '../../../internal/zip-resource-guard-parser.js';
import type { ZipArchiveMetadata } from '../../../internal/zip-resource-guard.js';
import type { PptxRendererModule } from './pptx-loader.js';
import { PPTX_ARCHIVE_ENTRY_LIMIT, PPTX_ARCHIVE_EXPANSION_LIMIT, PPTX_METAFILE_PART } from './pptx-resource-guard.js';

const RELATIONSHIPS = /^ppt\/(?:.*\/)?_rels\/[^/]+\.rels$/i;
const MAX_PART_BYTES = 128 * 1024 * 1024;
const MAX_ZIP32_OFFSET = 0xffffffff;

interface NewPart {
  readonly name: string;
  readonly bytes: Uint8Array;
}

function record(length: number, name: Uint8Array, write: (view: DataView) => void): Uint8Array {
  const bytes = new Uint8Array(length + name.length);
  write(new DataView(bytes.buffer));
  bytes.set(name, length);
  return bytes;
}

/**
 * Exchanges entries of a checked archive: the new ones are stored after the old ones, followed by a new
 * directory. Replaced bytes stay in the file, where no reader looks for them.
 */
function replaceParts(source: ArrayBuffer, replacements: ReadonlyMap<string, NewPart>): ArrayBuffer | null {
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
  const start = parsed.directoryOffset;
  const count = parsed.entries.length;
  const encoder = new TextEncoder();
  const remaining = new Map(replacements);
  const added: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let position = start;
  for (const entry of parsed.entries) {
    const part = remaining.get(entry.name);
    if (part) {
      remaining.delete(entry.name);
      const name = encoder.encode(part.name);
      if (part.bytes.length >= MAX_ZIP32_OFFSET || name.length > 0xffff) return null;
      const localOffset = position;
      if (localOffset >= MAX_ZIP32_OFFSET) return null;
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
      const local = record(30, name, (header) => {
        header.setUint32(0, ZIP_LOCAL_FILE_SIGNATURE, true);
        sizes(header, 4);
      });
      position += local.length + part.bytes.length;
      if (position >= MAX_ZIP32_OFFSET) return null;
      added.push(local, part.bytes);
      directory.push(record(46, name, (header) => {
        header.setUint32(0, ZIP_CENTRAL_FILE_SIGNATURE, true);
        header.setUint16(4, 20, true);
        sizes(header, 6);
        header.setUint32(42, localOffset, true);
      }));
    } else {
      directory.push(new Uint8Array(source, entry.centralOffset, entry.centralLength));
    }
  }
  const directoryBytes = directory.reduce((sum, entry) => sum + entry.length, 0);
  const totalBytes = position + directoryBytes + ZIP_EOCD_BYTES;
  if (position >= MAX_ZIP32_OFFSET || directoryBytes >= MAX_ZIP32_OFFSET || totalBytes >= MAX_ZIP32_OFFSET) return null;
  const output = new Uint8Array(totalBytes);
  output.set(new Uint8Array(source, 0, start));
  let at = start;
  for (const part of [...added, ...directory]) {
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

/**
 * Replaces the EMF and WMF pictures of a checked presentation with SVG drawings, which the renderer
 * shows like any other picture. The source comes back unchanged when nothing could be drawn, or when
 * the result would pass a limit of the renderer.
 */
export async function drawPptxMetafiles(
  source: ArrayBuffer,
  archive: ZipArchiveMetadata,
  document: Document,
  limits: PptxRendererModule['RECOMMENDED_ZIP_LIMITS'],
  stale: () => boolean,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  if (stale()) return source;
  const seenNames = new Set<string>();
  const takenTargets = new Set<string>();
  for (const { name } of archive.entries) {
    const lookups = zipEntryLookupNames(name).filter((lookup) => lookup.length > 0);
    if (lookups.some((lookup) => seenNames.has(lookup))) return source;
    for (const lookup of lookups) {
      seenNames.add(lookup);
      takenTargets.add(lookup.toLowerCase());
    }
  }
  const reader = new ZipPartReader(source, {
    description: 'PPTX',
    maxEntries: PPTX_ARCHIVE_ENTRY_LIMIT,
    maxUncompressedBytes: PPTX_ARCHIVE_EXPANSION_LIMIT,
    maxPartBytes: MAX_METAFILE_BYTES,
    maxTotalBytes: MAX_PART_BYTES,
    signal,
  });
  const names = archive.entries.map(({ name }) => name);
  const parts = await reader.read(new Set(names.filter((name) => PPTX_METAFILE_PART.test(name))));
  if (stale()) return source;
  const pictures = new Map<string, StoredPicture>();
  for (const [name, bytes] of parts) {
    const format = metafileKind(bytes);
    if (format) pictures.set(name, { format, bytes, size: 0, drawn: null });
  }
  await drawStoredPictures([...pictures.values()], document, stale);
  if (stale()) return source;

  const replacements = new Map<string, NewPart>();
  let growth = 0;
  for (const [name, { bytes, drawn }] of pictures) {
    if (!drawn || drawn.bytes.length > limits.maxEntryUncompressedBytes) continue;
    const svgName = `${name}.svg`;
    const svgLookups = zipEntryLookupNames(svgName).map((lookup) => lookup.toLowerCase());
    if (svgLookups.some((lookup) => takenTargets.has(lookup))) continue;
    for (const lookup of svgLookups) takenTargets.add(lookup);
    replacements.set(name, { name: svgName, bytes: drawn.bytes });
    growth += Math.max(0, drawn.bytes.length - bytes.length);
  }
  if (replacements.size === 0) return source;
  const view = document.defaultView;
  const Parser = view?.DOMParser ?? globalThis.DOMParser;
  const Serializer = view?.XMLSerializer ?? globalThis.XMLSerializer;
  if (typeof Parser !== 'function' || typeof Serializer !== 'function') return source;
  const drawnNames = new Set(replacements.keys());
  const parser = new Parser();
  const serializer = new Serializer();
  const relationships = await reader.read(new Set(names.filter((name) => RELATIONSHIPS.test(name))));
  if (stale()) return source;
  for (const [name, bytes] of relationships) {
    const xml = parseXml(bytes, parser);
    let changed = false;
    for (const element of xml?.getElementsByTagNameNS('*', 'Relationship') ?? []) {
      const target = element.getAttribute('Target') ?? '';
      if (element.getAttribute('TargetMode') === 'External' || !drawnNames.has(resolveTarget(directoryOf(directoryOf(name)), target))) continue;
      element.setAttribute('Target', `${target.replace(/[?#].*$/s, '')}.svg`);
      changed = true;
    }
    if (!xml || !changed) continue;
    const rewritten = new TextEncoder().encode(serializer.serializeToString(xml));
    if (rewritten.length > limits.maxEntryUncompressedBytes) return source;
    replacements.set(name, { name, bytes: rewritten });
    growth += rewritten.length;
  }
  const media = archive.entries.reduce((sum, { name, uncompressedBytes }) => sum + (name.startsWith('ppt/media/') ? uncompressedBytes : 0), 0);
  if (media + growth > limits.maxMediaBytes || archive.totalUncompressedBytes + growth > limits.maxTotalUncompressedBytes) return source;
  return replaceParts(source, replacements) ?? source;
}
