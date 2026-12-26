import {
  directoryOf,
  normalizePath,
  parseXml,
  relationshipsIn,
  relationshipsPathOf,
  resolveTarget,
  ZipPartReader,
  type OoxmlRelationship,
} from '../../../internal/zip-part-reader.js';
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
  ownerDocument?: Document | undefined;
}

function isType(relationship: OoxmlRelationship, kind: string): boolean {
  return relationship.type.endsWith(`/${kind}`) && !relationship.external && relationship.target !== '';
}

/** Slide part paths in presentation order, mirroring the renderer's own resolution. */
function slideOrder(presentation: Document | null, relationships: OoxmlRelationship[]): string[] {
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
  const Parser = options.ownerDocument?.defaultView?.DOMParser ?? globalThis.DOMParser;
  const parser = typeof Parser === 'function' ? new Parser() : null;
  const reader = new ZipPartReader(source, {
    description: 'PPTX',
    maxEntries: PPTX_ARCHIVE_ENTRY_LIMIT,
    maxUncompressedBytes: PPTX_ARCHIVE_EXPANSION_LIMIT,
    maxPartBytes: MAX_NOTES_PART_BYTES,
    maxTotalBytes: MAX_NOTES_TOTAL_BYTES,
    signal: options.signal,
  });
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
