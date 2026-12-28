import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

/** A markup tool offered by `lr-image-editor`. */
export type LyraImageEditorTool = 'pen' | 'rect' | 'arrow' | 'redact';

/** One markup shape. Each point is an `[x, y]` pair in the natural pixels of the source image,
 * before rotation, flips, straightening and crop, so it follows those edits. Pen strokes are
 * polylines; rectangles, arrows and redactions use exactly a start and an end point. */
export interface LyraImageEditorAnnotation {
  readonly tool: LyraImageEditorTool;
  readonly points: readonly (readonly [number, number])[];
}

/** Detail of `lr-annotation-change`: the complete, frozen markup after the change. */
export interface LyraImageEditorAnnotationChangeDetail {
  readonly annotations: readonly LyraImageEditorAnnotation[];
}

/** Concrete canvas colours for one paint. `outline` edges redactions in forced-colors previews. */
export interface EditorMarkupPaint {
  readonly stroke: string;
  readonly redact: string;
  readonly outline?: string | undefined;
}

export interface EditorMarkup {
  readonly annotations: readonly LyraImageEditorAnnotation[];
  readonly paint: EditorMarkupPaint;
  /** Source-image pixels per annotation unit, when exporting a differently sized original. */
  readonly scaleX?: number;
  readonly scaleY?: number;
}

/** Far above any drawn document. A longer list is refused as a whole: keeping a part of it could
 *  drop a redaction without a trace. */
const maxAnnotations = 100_000;
const maxPenPoints = 4096;
const coordinateLimit = 1e7;

function isEditorMarkupTool(value: unknown): value is LyraImageEditorTool {
  return value === 'pen' || value === 'rect' || value === 'arrow' || value === 'redact';
}

/** Distinct known tools in the caller's order. Strings are whitespace-separated token lists. */
export function normalizeEditorTools(value: unknown): readonly LyraImageEditorTool[] {
  const tokens: unknown[] = typeof value === 'string' ? value.trim().split(/\s+/) : [];
  if (isRuntimeArray(value)) {
    const length = Math.min(readOwnArrayLength(value) ?? 0, 16);
    for (let index = 0; index < length; index++) tokens.push(readOwnDataValue(value, index));
  }
  const tools: LyraImageEditorTool[] = [];
  for (const token of tokens) if (isEditorMarkupTool(token) && !tools.includes(token)) tools.push(token);
  return Object.freeze(tools);
}

function point(input: unknown): readonly [number, number] | undefined {
  if (!isRuntimeArray(input) || readOwnArrayLength(input) !== 2) return undefined;
  const x = readOwnDataValue(input, 0), y = readOwnDataValue(input, 1);
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) ||
    Math.abs(x) > coordinateLimit || Math.abs(y) > coordinateLimit) return undefined;
  return Object.freeze([x, y] as const);
}

/** Copies plain annotation data, dropping malformed shapes, and deeply freezes the result.
 *  @throws RangeError for a list longer than the limit. */
export function snapshotEditorAnnotations(input: unknown): readonly LyraImageEditorAnnotation[] {
  const result: LyraImageEditorAnnotation[] = [];
  if (!isRuntimeArray(input)) return Object.freeze(result);
  const length = readOwnArrayLength(input) ?? 0;
  if (length > maxAnnotations) throw new RangeError(`lr-image-editor accepts at most ${maxAnnotations} annotations.`);
  for (let index = 0; index < length; index++) {
    const item = readOwnDataValue(input, index);
    if (item === null || typeof item !== 'object') continue;
    const tool = readOwnDataValue(item, 'tool');
    const rawPoints = readOwnDataValue(item, 'points');
    if (!isEditorMarkupTool(tool) || !isRuntimeArray(rawPoints)) continue;
    const count = Math.min(readOwnArrayLength(rawPoints) ?? 0, maxPenPoints);
    const points: (readonly [number, number])[] = [];
    for (let at = 0; at < count; at++) {
      const next = point(readOwnDataValue(rawPoints, at));
      if (next) points.push(next);
    }
    if (tool === 'pen' ? points.length < 1 : points.length < 2) continue;
    const kept = tool === 'pen' ? points : [points[0]!, points[points.length - 1]!];
    result.push(Object.freeze({ tool, points: Object.freeze(kept) }));
  }
  return Object.freeze(result);
}

export function sameEditorAnnotations(a: readonly LyraImageEditorAnnotation[], b: readonly LyraImageEditorAnnotation[]): boolean {
  return a === b || (a.length === b.length && a.every((item, index) => {
    const other = b[index]!;
    return item.tool === other.tool && item.points.length === other.points.length &&
      item.points.every(([x, y], at) => other.points[at]![0] === x && other.points[at]![1] === y);
  }));
}

/** Stroke width in source pixels, proportional to the image so previews and exports agree. */
export function editorMarkupLineWidth(sourceWidth: number, sourceHeight: number): number {
  return Math.max(1, Math.max(sourceWidth, sourceHeight) / 200);
}

/**
 * Paints markup through `matrix`, which maps source-image pixels to canvas pixels. Redactions are
 * filled opaquely last, so no stroke can show through them.
 */
export function drawEditorMarkup(context: CanvasRenderingContext2D, matrix: DOMMatrix, markup: EditorMarkup,
  sourceWidth: number, sourceHeight: number): void {
  if (!markup.annotations.length) return;
  const sx = markup.scaleX ?? 1, sy = markup.scaleY ?? 1;
  const width = editorMarkupLineWidth(sourceWidth, sourceHeight);
  context.save();
  context.setTransform(matrix);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = width;
  context.strokeStyle = markup.paint.stroke;
  const redactions: LyraImageEditorAnnotation[] = [];
  for (const annotation of markup.annotations) {
    if (annotation.tool === 'redact') { redactions.push(annotation); continue; }
    const points = annotation.points.map(([x, y]) => [x * sx, y * sy] as const);
    const [startX, startY] = points[0]!;
    const [endX, endY] = points[points.length - 1]!;
    context.beginPath();
    if (annotation.tool === 'pen') {
      if (points.length === 1) {
        context.fillStyle = markup.paint.stroke;
        context.arc(startX, startY, width / 2, 0, 2 * Math.PI);
        context.fill();
        continue;
      }
      context.moveTo(startX, startY);
      for (const [x, y] of points.slice(1)) context.lineTo(x, y);
    } else if (annotation.tool === 'rect') {
      context.rect(Math.min(startX, endX), Math.min(startY, endY), Math.abs(endX - startX), Math.abs(endY - startY));
    } else {
      const angle = Math.atan2(endY - startY, endX - startX);
      const head = width * 4;
      context.moveTo(startX, startY);
      context.lineTo(endX, endY);
      for (const side of [-1, 1]) {
        context.moveTo(endX, endY);
        context.lineTo(endX - head * Math.cos(angle + side * Math.PI / 6), endY - head * Math.sin(angle + side * Math.PI / 6));
      }
    }
    context.stroke();
  }
  for (const annotation of redactions) {
    const [[x0, y0], [x1, y1]] = [annotation.points[0]!, annotation.points[annotation.points.length - 1]!];
    const x = Math.min(x0, x1) * sx, y = Math.min(y0, y1) * sy;
    const w = Math.abs(x1 - x0) * sx, h = Math.abs(y1 - y0) * sy;
    context.fillStyle = markup.paint.redact;
    // Snap the transformed box outward to whole canvas pixels: antialiased edges would leave
    // partially covered pixels that mix in the redacted content.
    context.save();
    context.resetTransform();
    const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([px, py]) => matrix.transformPoint({ x: px!, y: py! }));
    const minX = Math.floor(Math.min(...corners.map(c => c.x))), maxX = Math.ceil(Math.max(...corners.map(c => c.x)));
    const minY = Math.floor(Math.min(...corners.map(c => c.y))), maxY = Math.ceil(Math.max(...corners.map(c => c.y)));
    const axisAligned = Math.abs(matrix.b) < 1e-9 && Math.abs(matrix.c) < 1e-9 || Math.abs(matrix.a) < 1e-9 && Math.abs(matrix.d) < 1e-9;
    context.beginPath();
    if (axisAligned) context.rect(minX, minY, maxX - minX, maxY - minY);
    else {
      // A straightened image keeps the box's rotation; a wide fill stroke covers the edge pixels.
      context.moveTo(corners[0]!.x, corners[0]!.y);
      context.lineTo(corners[1]!.x, corners[1]!.y);
      context.lineTo(corners[3]!.x, corners[3]!.y);
      context.lineTo(corners[2]!.x, corners[2]!.y);
      context.closePath();
      context.strokeStyle = markup.paint.redact;
      context.lineWidth = 2;
      context.stroke();
    }
    context.fill();
    if (markup.paint.outline) {
      context.strokeStyle = markup.paint.outline;
      context.lineWidth = 2;
      context.stroke();
    }
    context.restore();
  }
  context.restore();
}
