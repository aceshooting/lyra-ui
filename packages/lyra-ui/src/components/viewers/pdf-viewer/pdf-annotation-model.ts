import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

/** A kind of annotation `lr-pdf-viewer` creates and paints. */
export type LyraPdfAnnotationKind = 'highlight' | 'ink' | 'rect' | 'note' | 'signature';
/** The active annotation tool: `select` picks existing annotations, the others create their kind. */
export type LyraPdfAnnotationTool = 'select' | LyraPdfAnnotationKind;
/** `[x, y]` in PDF user space: points, origin at the page's bottom-left, before the page's own rotation. */
export type LyraPdfPoint = readonly [number, number];
/** `[x1, y1, x2, y2]` in PDF user space with `x1 <= x2` and `y1 <= y2`. */
export type LyraPdfRect = readonly [number, number, number, number];

/**
 * One viewer annotation. Plain, JSON-serializable data: coordinates are PDF user space on the
 * 1-based `page`, so they are independent of zoom, fit and the page's intrinsic rotation.
 * `highlight` uses `rects`; `rect` and `signature` use `rect`; `note` uses `point`; `ink` uses
 * `strokes` in user space, and `signature` uses `strokes` normalized to 0-1 inside `rect`
 * (origin top-left, as `lr-signature-pad` reports them). `text` is the note body, comment or
 * highlighted quote; `field` names the signature form field a signature was placed into.
 */
export interface LyraPdfAnnotation {
  readonly id: string;
  readonly kind: LyraPdfAnnotationKind;
  readonly page: number;
  readonly text?: string | undefined;
  readonly rects?: readonly LyraPdfRect[] | undefined;
  readonly rect?: LyraPdfRect | undefined;
  readonly point?: LyraPdfPoint | undefined;
  readonly strokes?: readonly (readonly LyraPdfPoint[])[] | undefined;
  readonly field?: string | undefined;
}

/** A form field value: text and single choices are strings, checkboxes booleans, multi-selects string lists. */
export type LyraPdfFormValue = string | boolean | readonly string[];
/** Form values keyed by the PDF field name (a null-prototype record). */
export type LyraPdfFormValues = Readonly<Record<string, LyraPdfFormValue>>;

export const PDF_ANNOTATION_LIMITS = Object.freeze({
  annotations: 1000,
  rects: 64,
  strokes: 256,
  points: 4096,
  text: 4096,
  id: 256,
  history: 100,
  formFields: 500,
  options: 500,
  fieldText: 1024,
});

/** Largest accepted coordinate magnitude (PDF user space never legitimately exceeds 14,400 units). */
const COORDINATE_LIMIT = 1e6;
const KINDS: readonly LyraPdfAnnotationKind[] = ['highlight', 'ink', 'rect', 'note', 'signature'];

function isPdfAnnotationKind(value: unknown): value is LyraPdfAnnotationKind {
  return typeof value === 'string' && (KINDS as readonly string[]).includes(value);
}

export function isPdfAnnotationTool(value: unknown): value is LyraPdfAnnotationTool {
  return value === 'select' || isPdfAnnotationKind(value);
}

function finiteCoordinate(value: unknown, limit = COORDINATE_LIMIT): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : undefined;
}

function readList(value: unknown, cap: number): unknown[] | undefined {
  if (!isRuntimeArray(value)) return undefined;
  const length = Math.min(readOwnArrayLength(value) ?? 0, cap);
  const items: unknown[] = [];
  for (let index = 0; index < length; index++) items.push(readOwnDataValue(value, index));
  return items;
}

function snapshotPoint(value: unknown, limit = COORDINATE_LIMIT): LyraPdfPoint | undefined {
  const items = readList(value, 3);
  if (!items || items.length !== 2) return undefined;
  const x = finiteCoordinate(items[0], limit), y = finiteCoordinate(items[1], limit);
  return x === undefined || y === undefined ? undefined : Object.freeze([x, y] as const);
}

/** Normalizes `[x1, y1, x2, y2]` into min/max order; rejects non-finite or empty input. */
export function snapshotPdfRect(value: unknown): LyraPdfRect | undefined {
  const items = readList(value, 5);
  if (!items || items.length !== 4) return undefined;
  const [a, b, c, d] = items.map((item) => finiteCoordinate(item));
  if (a === undefined || b === undefined || c === undefined || d === undefined) return undefined;
  return Object.freeze([Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)] as const);
}

function snapshotStrokes(value: unknown, normalized: boolean): readonly (readonly LyraPdfPoint[])[] | undefined {
  const strokes = readList(value, PDF_ANNOTATION_LIMITS.strokes);
  if (!strokes) return undefined;
  const result: (readonly LyraPdfPoint[])[] = [];
  for (const stroke of strokes) {
    const points = readList(stroke, PDF_ANNOTATION_LIMITS.points);
    if (!points) continue;
    const kept: LyraPdfPoint[] = [];
    for (const raw of points) {
      const point = snapshotPoint(raw);
      if (!point) continue;
      kept.push(normalized
        ? Object.freeze([Math.min(1, Math.max(0, point[0])), Math.min(1, Math.max(0, point[1]))] as const)
        : point);
    }
    if (kept.length) result.push(Object.freeze(kept));
  }
  return result.length ? Object.freeze(result) : undefined;
}

function boundedString(value: unknown, limit: number): string | undefined {
  return typeof value === 'string' ? value.slice(0, limit) : undefined;
}

/** Validates one annotation, returning a deeply frozen copy or `undefined` when it is unusable. */
export function snapshotPdfAnnotation(input: unknown): LyraPdfAnnotation | undefined {
  if (input === null || typeof input !== 'object') return undefined;
  const id = boundedString(readOwnDataValue(input, 'id'), PDF_ANNOTATION_LIMITS.id);
  const kind = readOwnDataValue(input, 'kind');
  const page = readOwnDataValue(input, 'page');
  if (!id || !isPdfAnnotationKind(kind) || typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) {
    return undefined;
  }
  const text = boundedString(readOwnDataValue(input, 'text'), PDF_ANNOTATION_LIMITS.text);
  const field = boundedString(readOwnDataValue(input, 'field'), PDF_ANNOTATION_LIMITS.fieldText);
  const base: { -readonly [K in keyof LyraPdfAnnotation]: LyraPdfAnnotation[K] } = { id, kind, page };
  if (text !== undefined) base.text = text;
  switch (kind) {
    case 'highlight': {
      const rects = (readList(readOwnDataValue(input, 'rects'), PDF_ANNOTATION_LIMITS.rects) ?? [])
        .map(snapshotPdfRect).filter((rect): rect is LyraPdfRect => rect !== undefined);
      if (!rects.length) return undefined;
      base.rects = Object.freeze(rects);
      break;
    }
    case 'rect':
    case 'signature': {
      const rect = snapshotPdfRect(readOwnDataValue(input, 'rect'));
      if (!rect) return undefined;
      base.rect = rect;
      if (kind === 'signature') {
        const strokes = snapshotStrokes(readOwnDataValue(input, 'strokes'), true);
        if (!strokes) return undefined;
        base.strokes = strokes;
        if (field !== undefined) base.field = field;
      }
      break;
    }
    case 'note': {
      const point = snapshotPoint(readOwnDataValue(input, 'point'));
      if (!point) return undefined;
      base.point = point;
      break;
    }
    case 'ink': {
      const strokes = snapshotStrokes(readOwnDataValue(input, 'strokes'), false);
      if (!strokes) return undefined;
      base.strokes = strokes;
      break;
    }
  }
  return Object.freeze(base);
}

export interface PdfAnnotationSnapshot {
  readonly annotations: readonly LyraPdfAnnotation[];
  /** Entries dropped for being malformed, duplicated or beyond the admission limit. */
  readonly dropped: number;
}

/** Copies caller annotations through own data descriptors, drops malformed entries and duplicate
 *  ids (first wins), caps the count, and deeply freezes the result. */
export function snapshotPdfAnnotations(input: unknown): PdfAnnotationSnapshot {
  if (!isRuntimeArray(input)) return { annotations: Object.freeze([]), dropped: 0 };
  const total = readOwnArrayLength(input) ?? 0;
  const length = Math.min(total, PDF_ANNOTATION_LIMITS.annotations);
  const seen = new Set<string>();
  const result: LyraPdfAnnotation[] = [];
  for (let index = 0; index < length; index++) {
    const annotation = snapshotPdfAnnotation(readOwnDataValue(input, index));
    if (!annotation || seen.has(annotation.id)) continue;
    seen.add(annotation.id);
    result.push(annotation);
  }
  return { annotations: Object.freeze(result), dropped: total - result.length };
}

/** Copies caller form values into a frozen null-prototype record, keeping only own string keys
 *  with string, boolean or string-list values. */
export function snapshotPdfFormValues(input: unknown): LyraPdfFormValues {
  const result = Object.create(null) as Record<string, LyraPdfFormValue>;
  if (input !== null && typeof input === 'object' && !isRuntimeArray(input)) {
    let keys: string[] = [];
    try { keys = Object.keys(input).slice(0, PDF_ANNOTATION_LIMITS.formFields * 16); } catch { keys = []; }
    for (const key of keys) {
      const value = readOwnDataValue(input, key);
      if (typeof value === 'boolean') result[key] = value;
      else if (typeof value === 'string') result[key] = value.slice(0, PDF_ANNOTATION_LIMITS.fieldText);
      else if (isRuntimeArray(value)) {
        const list = (readList(value, PDF_ANNOTATION_LIMITS.options) ?? [])
          .filter((item): item is string => typeof item === 'string');
        result[key] = Object.freeze(list.map((item) => item.slice(0, PDF_ANNOTATION_LIMITS.fieldText)));
      }
    }
  }
  return Object.freeze(result);
}

/** A 2D affine transform `[a, b, c, d, e, f]` mapping PDF user space to viewport CSS pixels. */
export type PdfTransform = readonly [number, number, number, number, number, number];

/** The viewport transform pdf.js reports, or the unrotated fallback for a page `height` px tall at `scale`. */
export function pdfViewportTransform(viewport: { width: number; height: number; scale?: number; transform?: unknown }): PdfTransform {
  const raw = viewport.transform;
  if (isRuntimeArray(raw) && raw.length === 6 && raw.every((value) => typeof value === 'number' && Number.isFinite(value))) {
    const [a, b, c, d] = raw as number[];
    if (Math.abs(a! * d! - b! * c!) > 1e-12) return Object.freeze([...(raw as number[])]) as unknown as PdfTransform;
  }
  const scale = Number.isFinite(viewport.scale) && viewport.scale! > 0 ? viewport.scale! : 1;
  const height = Number.isFinite(viewport.height) ? viewport.height : 0;
  return Object.freeze([scale, 0, 0, -scale, 0, height]) as PdfTransform;
}

/** One rendered page's mapping from PDF user space to its CSS pixel box. */
export interface PdfPageGeometry {
  readonly transform: PdfTransform;
  readonly width: number;
  readonly height: number;
}

/** The geometry of a viewport, or `known` itself while nothing changed. */
export function pdfPageGeometry(viewport: Parameters<typeof pdfViewportTransform>[0], known: PdfPageGeometry | undefined): PdfPageGeometry {
  const { width, height } = viewport;
  const transform = pdfViewportTransform(viewport);
  return known?.width === width && known.height === height && known.transform.every((value, index) => value === transform[index])
    ? known
    : Object.freeze({ transform, width, height });
}

export function pdfToViewportPoint(transform: PdfTransform, point: LyraPdfPoint): LyraPdfPoint {
  const [a, b, c, d, e, f] = transform;
  return [a * point[0] + c * point[1] + e, b * point[0] + d * point[1] + f];
}

export function viewportToPdfPoint(transform: PdfTransform, point: LyraPdfPoint): LyraPdfPoint {
  const [a, b, c, d, e, f] = transform;
  const det = a * d - b * c;
  const x = point[0] - e, y = point[1] - f;
  return [(d * x - c * y) / det, (a * y - b * x) / det];
}

/** Axis-aligned viewport box `{ x, y, width, height }` covering a user-space rect. */
export function pdfRectToViewportBox(transform: PdfTransform, rect: LyraPdfRect): { x: number; y: number; width: number; height: number } {
  const corners = [
    pdfToViewportPoint(transform, [rect[0], rect[1]]),
    pdfToViewportPoint(transform, [rect[2], rect[3]]),
    pdfToViewportPoint(transform, [rect[0], rect[3]]),
    pdfToViewportPoint(transform, [rect[2], rect[1]]),
  ];
  const xs = corners.map((corner) => corner[0]), ys = corners.map((corner) => corner[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** User-space rect covering two viewport corners. */
export function viewportBoxToPdfRect(transform: PdfTransform, from: LyraPdfPoint, to: LyraPdfPoint): LyraPdfRect {
  const a = viewportToPdfPoint(transform, from), b = viewportToPdfPoint(transform, to);
  const c = viewportToPdfPoint(transform, [from[0], to[1]]), d = viewportToPdfPoint(transform, [to[0], from[1]]);
  const xs = [a[0], b[0], c[0], d[0]], ys = [a[1], b[1], c[1], d[1]];
  return Object.freeze([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const);
}

/** Bounding user-space rect of any annotation (a note is a zero-size rect at its point). Every
 *  snapshotted kind carries a rect, a point, rects or non-empty strokes, so a box always exists. */
export function pdfAnnotationBounds(annotation: LyraPdfAnnotation): LyraPdfRect {
  if (annotation.rect) return annotation.rect;
  if (annotation.point) return [annotation.point[0], annotation.point[1], annotation.point[0], annotation.point[1]];
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  function include(x: number, y: number): void {
    left = Math.min(left, x);
    bottom = Math.min(bottom, y);
    right = Math.max(right, x);
    top = Math.max(top, y);
  }
  for (const rect of annotation.rects ?? []) {
    include(rect[0], rect[1]);
    include(rect[2], rect[3]);
  }
  for (const stroke of annotation.strokes ?? []) {
    for (const [x, y] of stroke) include(x, y);
  }
  return [left, bottom, right, top];
}

let idCounter = 0;
/** A new annotation id, unique within the page session. */
export function createPdfAnnotationId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  return random ?? `pdf-annotation-${Date.now().toString(36)}-${(++idCounter).toString(36)}`;
}
