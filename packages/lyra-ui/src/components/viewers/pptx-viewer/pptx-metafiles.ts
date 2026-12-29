import { metafileKind } from '../../../internal/file-signatures.js';
import { drawStoredPictures } from '../../../internal/metafile/office-pictures.js';
import { MAX_METAFILE_BYTES, type StoredPicture } from '../../../internal/office-art.js';
import { directoryOf, parseXml, resolveTarget, ZipPartReader } from '../../../internal/zip-part-reader.js';
import { zipEntryLookupNames } from '../../../internal/zip-resource-guard-parser.js';
import type { ZipArchiveMetadata } from '../../../internal/zip-resource-guard.js';
import { replaceParts, type NewPart } from './pptx-archive-writer.js';
import type { PptxRendererModule } from './pptx-loader.js';
import { PPTX_ARCHIVE_ENTRY_LIMIT, PPTX_ARCHIVE_EXPANSION_LIMIT, PPTX_METAFILE_PART } from './pptx-resource-guard.js';

const RELATIONSHIPS = /^ppt\/(?:.*\/)?_rels\/[^/]+\.rels$/i;
const MAX_PART_BYTES = 128 * 1024 * 1024;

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
