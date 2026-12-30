import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { sanitizePassiveMarkupFragment } from '../../../internal/passive-markup.js';
import { decodeText, yieldViewerTask } from '../../../internal/resource-loader.js';
import { parseXml, ZipPartReader } from '../../../internal/zip-part-reader.js';
import { assertZipArchiveMetadataWithinLimits, type VerifiedZipEntry } from '../../../internal/zip-resource-guard.js';
import { zipEntryLookupNames } from '../../../internal/zip-resource-guard-parser.js';
import { claimPartName, replaceParts, type NewPart } from './pptx-archive-writer.js';
import { EmbeddedFontAdmission } from './pptx-embedded-fonts.js';
import type { PptxRendererModule } from './pptx-loader.js';
import { PPTX_ARCHIVE_ENTRY_LIMIT, PPTX_ARCHIVE_EXPANSION_LIMIT } from './pptx-resource-guard.js';

const CHART_PART = /^ppt\/charts\/[^/]+\.xml$/i;
const DRAWING_PART = /^ppt\/media\/[^]*\.svg$/i;
const FONT_PART = /^ppt\/fonts\/[^/]+\.fntdata$/i;

/** Decodes `%2E` and the like as the renderer does: a segment that cannot be decoded stays as it is. */
function decodeSegments(path: string): string {
  return path.split('/').map((segment) => {
    try { return decodeURIComponent(segment); } catch { return segment; }
  }).join('/');
}

/** Whether the renderer can find an entry under a name that matches. */
function isPart(name: string, pattern: RegExp): boolean {
  return zipEntryLookupNames(name).map((lookup) => lookup.replace(/\\/g, '/'))
    .some((lookup) => pattern.test(lookup) || pattern.test(decodeSegments(lookup)));
}

/** A character reference as HTML reads it: these names, and numbers, also work without a semicolon. */
const REFERENCE = new RegExp(String.raw`&(?=#(?:\d|x[\da-f])|\w+;|$|(?:[aeiou](?:acute|circ|grave|uml)|y(?:acute|uml)|[ano]tilde|aring|ccedil|oslash|(?:ae|sz)lig`
  + '|eth|thorn|[lg]t|amp|quot|copy|reg|acute|brvbar|cedil|cent|curren|deg|divide|frac(?:12|14|34)|iexcl|iquest|[lr]aquo|macr|micro|middot'
  + '|nbsp|not|ord[fm]|para|plusmn|pound|sect|shy|sup[123]|times|uml|yen))', 'gi');

/**
 * The renderer writes some chart names into its hover box as HTML and into canvas labels as text. An
 * invisible word joiner after each character that would start a tag or a reference reads the same in both.
 */
function chartNamesAsText(bytes: Uint8Array, view: Window & typeof globalThis): Uint8Array | null {
  if (!/&|<!/.test(decodeText(bytes))) return null;
  const xml = parseXml(bytes, new view.DOMParser());
  if (!xml) return new TextEncoder().encode('<chartSpace/>');
  let changed = false;
  for (const tag of ['v', 't']) {
    for (const element of xml.getElementsByTagNameNS('*', tag)) {
      const text = element.textContent ?? '';
      // A name can be joined from several runs, so one that ends in such a character counts too.
      const plain = text.replace(/<(?=[a-z/!?]|$)/gi, '$&\u2060').replace(REFERENCE, '$&\u2060');
      if (plain === text) continue;
      element.textContent = plain;
      changed = true;
    }
  }
  return changed ? new TextEncoder().encode(new view.XMLSerializer().serializeToString(xml)) : null;
}

/**
 * Prepares a checked presentation for the renderer: names in charts stay text, and SVG pictures pass
 * the sanitizer of the other viewers. A picture that cannot pass gets the renderer's own placeholder
 * for a missing one. An embedded font that declares more than it holds is left out, so its text uses a
 * replacement. Returns the source itself when nothing has to change.
 */
export async function preparePptxContent(
  source: ArrayBuffer,
  document: Document,
  limits: PptxRendererModule['RECOMMENDED_ZIP_LIMITS'],
  isStale: () => boolean = () => false,
  signal?: AbortSignal,
  loadSanitizer: typeof loadDompurify = loadDompurify,
  verifiedEntries?: readonly VerifiedZipEntry[],
): Promise<ArrayBuffer> {
  const options = { description: 'PPTX', maxEntries: PPTX_ARCHIVE_ENTRY_LIMIT, maxUncompressedBytes: PPTX_ARCHIVE_EXPANSION_LIMIT };
  const names = (verifiedEntries ?? assertZipArchiveMetadataWithinLimits(source, options)?.entries ?? []).map(({ name }) => name);
  const drawings = new Set(names.filter((name) => isPart(name, DRAWING_PART)));
  const fonts = new Set(names.filter((name) => isPart(name, FONT_PART)));
  const wanted = new Set([...drawings, ...fonts, ...names.filter((name) => isPart(name, CHART_PART))]);
  const view = document.defaultView;
  if (wanted.size === 0 || !view) return source;
  const sanitizer = drawings.size > 0 ? await loadSanitizer() : null;
  const parts = await new ZipPartReader(source, {
    ...options,
    ...(verifiedEntries ? { verifiedEntries } : {}),
    maxPartBytes: limits.maxEntryUncompressedBytes,
    maxTotalBytes: PPTX_ARCHIVE_EXPANSION_LIMIT,
    signal,
    throwOnLimit: true,
  }).read(wanted);
  const replacements = new Map<string, NewPart>();
  const fontAdmission = new EmbeddedFontAdmission();
  const taken = new Set(names.flatMap(zipEntryLookupNames).map((name) => name.toLowerCase()));
  let copy = 0;
  const leaveOut = (name: string): void => {
    while (!claimPartName(taken, `left-out/${copy}`)) copy++;
    replacements.set(name, { name: `left-out/${copy}`, bytes: new Uint8Array() });
  };
  for (const [name, bytes] of parts) {
    if (fonts.has(name)) {
      if (!fontAdmission.admits(bytes)) leaveOut(name);
      await yieldViewerTask(view, () => !isStale() && !signal?.aborted);
      continue;
    }
    if (!drawings.has(name)) {
      const chart = chartNamesAsText(bytes, view);
      if (chart) replacements.set(name, { name, bytes: chart });
      continue;
    }
    let drawing: Element | null = null;
    try {
      drawing = sanitizer && sanitizePassiveMarkupFragment(sanitizer, decodeText(bytes), document, 'passive-svg').querySelector('svg');
    } catch { /* A drawing past the sanitizer's limits is left out. */ }
    if (drawing) replacements.set(name, { name, bytes: new TextEncoder().encode(new view.XMLSerializer().serializeToString(drawing)) });
    else leaveOut(name);
  }
  if (replacements.size === 0) return source;
  const prepared = replaceParts(source, replacements);
  if (!prepared) throw new Error('The PPTX archive could not be prepared.');
  return prepared;
}
