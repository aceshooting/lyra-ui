import {
  assertZipArchiveWithinLimits,
  zipEntryLookupNames,
  type ZipEntryInfo,
  type ZipEntryInspector,
} from '../../../internal/zip-resource-guard.js';
import { PPTX_ARCHIVE_ENTRY_LIMIT, PPTX_ARCHIVE_EXPANSION_LIMIT } from './pptx-resource-guard.js';

const RELATIONSHIP = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PRESENTATION_PART = 'ppt/presentation.xml';
const PRESENTATION_RELS = 'ppt/_rels/presentation.xml.rels';
/** Largest single part (presentation, relationships, notes) read for speaker notes. */
const MAX_NOTES_PART_BYTES = 1024 * 1024;
/** Combined ceiling for every part read for speaker notes. */
const MAX_NOTES_TOTAL_BYTES = 8 * 1024 * 1024;

/**
 * Plain-text speaker notes per slide part. `order` is the presentation's slide order (slide-list
 * entries whose part is missing are omitted, as the renderer omits them). A slide without notes maps
 * to `''`; notes that could not be read within the limits, or whose part is malformed, map to `null`.
 */
export interface PptxSpeakerNotes {
  readonly order: readonly string[];
  readonly bySlidePath: ReadonlyMap<string, string | null>;
}

export interface PptxSpeakerNotesOptions {
  signal?: AbortSignal | undefined;
}

interface Relationship {
  id: string;
  type: string;
  target: string;
  external: boolean;
}

/** Resolves `.`/`..` segments of an archive path. */
function normalizePath(path: string): string {
  if (
    path.length > 0
    && !path.startsWith('/')
    && !path.endsWith('/')
    && !path.startsWith('.')
    && !path.includes('//')
    && !path.includes('/.')
  ) {
    return path;
  }
  const resolved: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') resolved.pop();
    else resolved.push(segment);
  }
  return resolved.join('/');
}

function directoryOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** OOXML target resolution: a relationship target is a URI reference, so its query and fragment
 *  are dropped, `\` reads as `/` and each segment is percent-decoded; an absolute target is
 *  package-rooted and a relative one joins the source part's directory. */
function resolveTarget(base: string, target: string): string {
  const path = target.replace(/[?#].*$/s, '').replace(/\\/g, '/').split('/').map(decodeSegment).join('/');
  return normalizePath(path.startsWith('/') ? path : `${base}/${path}`);
}

function relationshipsPathOf(part: string): string {
  const directory = directoryOf(part);
  const name = part.slice(directory.length ? directory.length + 1 : 0);
  return `${directory ? `${directory}/` : ''}_rels/${name}.rels`;
}

const DECODERS: Partial<Record<'utf-8' | 'utf-16le' | 'utf-16be', TextDecoder>> = {};

function decode(bytes: Uint8Array): string {
  const label = bytes[0] === 0xff && bytes[1] === 0xfe
    ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return (DECODERS[label] ??= new TextDecoder(label)).decode(bytes);
}

/** Parses an XML part without a document type; `null` for malformed input or a missing parser. */
function parseXml(bytes: Uint8Array | null | undefined, parser: DOMParser | null): Document | null {
  if (!bytes || !parser) return null;
  const text = decode(bytes);
  // Entity declarations can expand far beyond the measured bytes; OOXML never needs them.
  if (/<!DOCTYPE/i.test(text)) return null;
  let doc: Document;
  try {
    doc = parser.parseFromString(text, 'application/xml');
  } catch {
    return null;
  }
  if (doc.documentElement.localName === 'parsererror' || doc.getElementsByTagName('parsererror').length > 0) return null;
  return doc;
}

function relationshipsIn(doc: Document | null): Relationship[] {
  if (!doc) return [];
  const elements = doc.getElementsByTagNameNS('*', 'Relationship');
  const results = new Array<Relationship>(elements.length);
  for (let index = 0; index < elements.length; index++) {
    const element = elements[index]!;
    results[index] = {
      id: element.getAttribute('Id') ?? '',
      type: element.getAttribute('Type') ?? '',
      target: element.getAttribute('Target') ?? '',
      external: element.getAttribute('TargetMode') === 'External',
    };
  }
  return results;
}

function isType(relationship: Relationship, kind: string): boolean {
  return relationship.type.endsWith(`/${kind}`) && !relationship.external && relationship.target !== '';
}

/** Slide part paths in presentation order, mirroring the renderer's own resolution. */
function slideOrder(presentation: Document | null, relationships: Relationship[]): string[] {
  const byId = new Map(relationships.map((relationship) => [relationship.id, relationship]));
  const order: string[] = [];
  const list = presentation?.getElementsByTagNameNS('*', 'sldIdLst')[0];
  for (const slide of list ? [...list.children] : []) {
    if (slide.localName !== 'sldId') continue;
    const id = slide.getAttributeNS(RELATIONSHIP, 'id') ?? slide.getAttribute('r:id');
    const relationship = id ? byId.get(id) : undefined;
    if (relationship && !relationship.external) order.push(resolveTarget('ppt', relationship.target));
  }
  if (order.length > 0) return order;
  const digits = (id: string): number => Number.parseInt(id.replace(/\D/g, ''), 10) || 0;
  return relationships
    .filter((relationship) => isType(relationship, 'slide'))
    .sort((left, right) => digits(left.id) - digits(right.id))
    .map((relationship) => resolveTarget('ppt', relationship.target));
}

/** Nesting read inside one paragraph; a file nesting deeper is hostile, and its deeper text is dropped. */
const MAX_PARAGRAPH_DEPTH = 256;

/** Text of one DrawingML paragraph: runs and fields, with line breaks. */
function paragraphText(paragraph: Element): string {
  let text = '';
  // Iterative, in document order: a hostile part nesting thousands of levels cannot overflow the stack.
  const stack: Array<{ node: Element | null; depth: number }> = [{ node: paragraph.firstElementChild, depth: 1 }];
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]!;
    const child = frame.node;
    if (!child) {
      stack.pop();
      continue;
    }
    frame.node = child.nextElementSibling;
    if (child.namespaceURI === DRAWING && child.localName === 't') text += child.textContent;
    else if (child.namespaceURI === DRAWING && child.localName === 'br') text += '\n';
    else if (frame.depth < MAX_PARAGRAPH_DEPTH) stack.push({ node: child.firstElementChild, depth: frame.depth + 1 });
  }
  return text;
}

/** Plain text of the notes slide's body placeholders; slide image, number and header shapes are skipped. */
function notesText(doc: Document): string {
  const bodies: string[] = [];
  const shapes = doc.getElementsByTagNameNS('*', 'sp');
  for (let shapeIndex = 0; shapeIndex < shapes.length; shapeIndex++) {
    const shape = shapes[shapeIndex]!;
    const placeholder = shape.getElementsByTagNameNS('*', 'ph')[0];
    if (placeholder?.getAttribute('type') !== 'body') continue;
    let body: Element | undefined;
    for (let child = shape.firstElementChild; child; child = child.nextElementSibling) {
      if (child.localName === 'txBody') { body = child; break; }
    }
    if (!body) continue;
    const paragraphs = body.getElementsByTagNameNS(DRAWING, 'p');
    const lines = new Array<string>(paragraphs.length);
    for (let paragraphIndex = 0; paragraphIndex < paragraphs.length; paragraphIndex++) {
      lines[paragraphIndex] = paragraphText(paragraphs[paragraphIndex]!);
    }
    bodies.push(lines.join('\n'));
  }
  return bodies.join('\n').trim();
}

/** Byte-capped reader of selected archive parts, sharing one total budget across passes. */
class PartReader {
  private total = 0;
  private namesCollected = false;
  private readonly lookupCache = new Map<string, readonly string[]>();
  readonly names = new Set<string>();

  constructor(private readonly source: ArrayBuffer, private readonly signal: AbortSignal | undefined) {}

  /** Reads the wanted parts; a part over a ceiling, or absent, is missing from the result. */
  async read(wanted: ReadonlySet<string>): Promise<Map<string, Uint8Array>> {
    const parts = new Map<string, Uint8Array>();
    if (wanted.size === 0 && this.namesCollected) return parts;
    await assertZipArchiveWithinLimits(this.source, {
      description: 'PPTX',
      maxEntries: PPTX_ARCHIVE_ENTRY_LIMIT,
      maxUncompressedBytes: PPTX_ARCHIVE_EXPANSION_LIMIT,
      signal: this.signal,
      inspectOnlySelected: true,
      createInspector: (entry) => this.inspect(entry, wanted, parts),
    });
    this.namesCollected = true;
    return parts;
  }

  private inspect(entry: ZipEntryInfo, wanted: ReadonlySet<string>, parts: Map<string, Uint8Array>): ZipEntryInspector | undefined {
    let lookups = this.lookupCache.get(entry.name);
    if (!lookups) {
      lookups = zipEntryLookupNames(entry.name);
      this.lookupCache.set(entry.name, lookups);
    }
    if (!this.namesCollected) {
      for (const name of lookups) this.names.add(name);
    }
    const name = lookups.find((lookup) => wanted.has(lookup));
    if (name === undefined || parts.has(name) || entry.uncompressedBytes > MAX_NOTES_PART_BYTES) return undefined;
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    let fits = true;
    return {
      write: (chunk) => {
        if (!fits) return;
        bytes += chunk.byteLength;
        this.total += chunk.byteLength;
        if (bytes > MAX_NOTES_PART_BYTES || this.total > MAX_NOTES_TOTAL_BYTES) {
          fits = false;
          chunks.length = 0;
          return;
        }
        chunks.push(chunk.slice());
      },
      close: () => {
        if (!fits) return;
        if (chunks.length === 1) {
          parts.set(name, chunks[0]!);
          return;
        }
        const joined = new Uint8Array(bytes);
        let offset = 0;
        for (const chunk of chunks) {
          joined.set(chunk, offset);
          offset += chunk.byteLength;
        }
        parts.set(name, joined);
      },
    };
  }
}

/**
 * Reads every slide's speaker notes as plain text from a PPTX archive that already passed
 * `assertPptxArchiveWithinLimits()`. Only the presentation part, slide relationships and the
 * referenced notes parts are inflated, each capped at 1 MiB and 8 MiB in total. Rejects only on
 * abort or an archive the guard rejects.
 */
export async function readPptxSpeakerNotes(
  source: ArrayBuffer,
  options: PptxSpeakerNotesOptions = {},
): Promise<PptxSpeakerNotes> {
  const Parser = globalThis.DOMParser;
  const parser = typeof Parser === 'function' ? new Parser() : null;
  const reader = new PartReader(source, options.signal);
  const root = await reader.read(new Set([PRESENTATION_PART, PRESENTATION_RELS]));
  const order = slideOrder(
    parseXml(root.get(PRESENTATION_PART), parser),
    relationshipsIn(parseXml(root.get(PRESENTATION_RELS), parser)),
  ).filter((path) => reader.names.has(path));
  const wantedRels = new Set<string>();
  for (const slide of order) {
    const relsPath = relationshipsPathOf(slide);
    if (reader.names.has(relsPath)) wantedRels.add(relsPath);
  }
  const slideRels = await reader.read(wantedRels);
  // Per slide: the notes part path, '' for a slide without notes, or null when that is unknowable.
  const notesPathBySlide = new Map<string, string | null>();
  for (const slide of new Set(order)) {
    const relsPath = relationshipsPathOf(slide);
    if (!reader.names.has(relsPath)) {
      notesPathBySlide.set(slide, '');
      continue;
    }
    const relsDoc = parseXml(slideRels.get(relsPath), parser);
    if (!relsDoc) {
      notesPathBySlide.set(slide, null);
      continue;
    }
    const notes = relationshipsIn(relsDoc).find((relationship) => isType(relationship, 'notesSlide'));
    notesPathBySlide.set(slide, notes ? resolveTarget(directoryOf(slide), notes.target) : '');
  }
  const wantedNotes = new Set<string>();
  for (const path of notesPathBySlide.values()) {
    if (path) wantedNotes.add(path);
  }
  const notesParts = await reader.read(wantedNotes);
  const textByPart = new Map<string, string | null>();
  for (const [path, bytes] of notesParts) {
    const doc = parseXml(bytes, parser);
    textByPart.set(path, doc ? notesText(doc) : null);
  }
  const bySlidePath = new Map<string, string | null>();
  for (const [slide, path] of notesPathBySlide) {
    bySlidePath.set(slide, path ? textByPart.get(path) ?? null : path);
  }
  return { order, bySlidePath };
}

/**
 * Notes for each renderer slide index. Aligns by the renderer's slide part paths when it exposes
 * them, otherwise by presentation order when the slide counts agree; `null` when neither aligns.
 */
export function alignPptxSpeakerNotes(
  notes: PptxSpeakerNotes,
  slidePaths: readonly string[] | null,
  slideCount: number,
): (string | null)[] | null {
  if (slidePaths && slidePaths.length === slideCount) {
    return slidePaths.map((path) => {
      const text = notes.bySlidePath.get(normalizePath(path));
      return text === undefined ? null : text;
    });
  }
  if (notes.order.length !== slideCount) return null;
  return notes.order.map((path) => notes.bySlidePath.get(path) ?? null);
}
