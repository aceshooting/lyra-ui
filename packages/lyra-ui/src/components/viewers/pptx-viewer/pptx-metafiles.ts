import { crc32 } from '../../../internal/crc32.js';
import { metafileKind } from '../../../internal/file-signatures.js';
import { drawStoredPictures } from '../../../internal/metafile/office-pictures.js';
import { MAX_METAFILE_BYTES, type StoredPicture } from '../../../internal/office-art.js';
import { directoryOf, parseXml, resolveTarget, ZipPartReader } from '../../../internal/zip-part-reader.js';
import type { ZipArchiveMetadata } from '../../../internal/zip-resource-guard.js';
import type { PptxRendererModule } from './pptx-loader.js';
import { PPTX_ARCHIVE_ENTRY_LIMIT, PPTX_ARCHIVE_EXPANSION_LIMIT, PPTX_METAFILE_PART } from './pptx-resource-guard.js';

const RELATIONSHIPS = /^ppt\/(?:.*\/)?_rels\/[^/]+\.rels$/i;
const MAX_PART_BYTES = 128 * 1024 * 1024;
const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const END_BYTES = 22;
const UTF8_NAMES = 0x0800;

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
  const view = new DataView(source);
  let end = source.byteLength - END_BYTES;
  while (end >= 0 && !(view.getUint32(end, true) === END_SIGNATURE && end + END_BYTES + view.getUint16(end + 20, true) === source.byteLength)) end -= 1;
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  const start = view.getUint32(end + 16, true);
  const utf8 = new TextDecoder();
  const encoder = new TextEncoder();
  const added: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let position = start;
  let offset = start;
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > end || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) return null;
    const nameLength = view.getUint16(offset + 28, true);
    const length = 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    const part = replacements.get(utf8.decode(new Uint8Array(source, offset + 46, nameLength)));
    if (part) {
      const name = encoder.encode(part.name);
      const crc = crc32(part.bytes);
      const localOffset = position;
      const sizes = (entry: DataView, at: number): void => {
        entry.setUint16(at, 20, true);
        entry.setUint16(at + 2, UTF8_NAMES, true);
        // The date field counts from 1980-01-01, whose parts are one.
        entry.setUint16(at + 8, 0x21, true);
        entry.setUint32(at + 10, crc, true);
        entry.setUint32(at + 14, part.bytes.length, true);
        entry.setUint32(at + 18, part.bytes.length, true);
        entry.setUint16(at + 22, name.length, true);
      };
      const local = record(30, name, (entry) => {
        entry.setUint32(0, LOCAL_SIGNATURE, true);
        sizes(entry, 4);
      });
      added.push(local, part.bytes);
      position += local.length + part.bytes.length;
      directory.push(record(46, name, (entry) => {
        entry.setUint32(0, CENTRAL_SIGNATURE, true);
        entry.setUint16(4, 20, true);
        sizes(entry, 6);
        entry.setUint32(42, localOffset, true);
      }));
    } else directory.push(new Uint8Array(source, offset, length));
    offset += length;
  }
  const directoryBytes = directory.reduce((sum, entry) => sum + entry.length, 0);
  const output = new Uint8Array(position + directoryBytes + END_BYTES);
  output.set(new Uint8Array(source, 0, start));
  let at = start;
  for (const part of [...added, ...directory]) {
    output.set(part, at);
    at += part.length;
  }
  const tail = new DataView(output.buffer, at);
  tail.setUint32(0, END_SIGNATURE, true);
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
    replacements.set(name, { name: `${name}.svg`, bytes: drawn.bytes });
    growth += Math.max(0, drawn.bytes.length - bytes.length);
  }
  if (replacements.size === 0) return source;
  const drawnNames = new Set(replacements.keys());
  const parser = new DOMParser();
  const relationships = await reader.read(new Set(names.filter((name) => RELATIONSHIPS.test(name))));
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
    const rewritten = new TextEncoder().encode(new XMLSerializer().serializeToString(xml));
    replacements.set(name, { name, bytes: rewritten });
    growth += rewritten.length;
  }
  const media = archive.entries.reduce((sum, { name, uncompressedBytes }) => sum + (name.startsWith('ppt/media/') ? uncompressedBytes : 0), 0);
  if (media + growth > limits.maxMediaBytes || archive.totalUncompressedBytes + growth > limits.maxTotalUncompressedBytes) return source;
  return replaceParts(source, replacements) ?? source;
}
