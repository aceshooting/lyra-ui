import { BinaryFormatError, BinaryWorkBudget, type BinaryReader } from '../binary-reader.js';
import { pictureDataUrl } from '../office-art.js';
import { cropPixels, decodeDib, finishedPicture, type DibLocation } from './dib-decoder.js';
import type { MetafileBudget } from './metafile-budget.js';
import { fontEncoding } from './metafile-text.js';
import type { PixelImage } from './png-encoder.js';
import {
  appendArc,
  IDENTITY_MATRIX,
  mapPoint,
  matrixScale,
  MAX_POINTS,
  MAX_TEXT_CHARACTERS,
  multiply,
  VectorDrawing,
  type Matrix,
  type Point,
  type VectorPath,
} from './vector-drawing.js';

const MAX_METAFILE_RECORDS = 500_000;
const MAX_SAVED_STATES = 256;

export type MetafileObject =
  | { readonly kind: 'pen'; readonly color: string | null; readonly width: number; readonly dashed: boolean }
  | { readonly kind: 'brush'; readonly color: string | null; readonly opacity: number;
      /** Share of background colour in a two-colour pattern that takes the colours of the text. */
      readonly mix?: number }
  | {
      readonly kind: 'font';
      readonly height: number;
      /** Tenths of a degree, counterclockwise. */
      readonly escapement: number;
      readonly bold: boolean;
      readonly italic: boolean;
      readonly underline: boolean;
      readonly family: 'sans-serif' | 'serif' | 'monospace';
      readonly encoding: string;
    }
  /** Palettes, regions and anything else that only takes up a handle. */
  | { readonly kind: 'other' };

type Pen = Extract<MetafileObject, { kind: 'pen' }>;
type Brush = Extract<MetafileObject, { kind: 'brush' }>;
type Font = Extract<MetafileObject, { kind: 'font' }>;

/** The drawing state that a save record keeps. */
interface DeviceState {
  mapMode: number;
  windowOrigin: Point;
  windowExtent: Point;
  viewportOrigin: Point;
  viewportExtent: Point;
  world: Matrix;
  pen: Pen;
  brush: Brush;
  font: Font;
  textColor: string;
  backgroundColor: string;
  textAlign: number;
  winding: boolean;
  clockwise: boolean;
  position: Point;
}

const BLACK_PEN: Pen = { kind: 'pen', color: '#000000', width: 0, dashed: false };
const NO_PEN: Pen = { ...BLACK_PEN, color: null };
const WHITE_BRUSH: Brush = { kind: 'brush', color: '#ffffff', opacity: 1 };
const DEFAULT_FONT: Font = {
  kind: 'font', height: 0, escapement: 0, bold: false, italic: false, underline: false, family: 'sans-serif', encoding: 'windows-1252',
};

const solid = (color: string | null): Brush => ({ kind: 'brush', color, opacity: 1 });

/** Built-in objects, by stock number. */
export const STOCK_OBJECTS: Readonly<Record<number, MetafileObject>> = {
  0: WHITE_BRUSH, 1: solid('#c0c0c0'), 2: solid('#808080'), 3: solid('#404040'), 4: solid('#000000'), 5: solid(null),
  6: { ...BLACK_PEN, color: '#ffffff' }, 7: BLACK_PEN, 8: NO_PEN,
  10: DEFAULT_FONT, 11: DEFAULT_FONT, 12: DEFAULT_FONT, 13: DEFAULT_FONT, 14: DEFAULT_FONT, 16: DEFAULT_FONT, 17: DEFAULT_FONT,
};

/** Millimetres per logical unit of the fixed map modes. */
const FIXED_MODES: Readonly<Record<number, number>> = { 2: 0.1, 3: 0.01, 4: 0.254, 5: 0.0254, 6: 25.4 / 1_440 };
const ISOTROPIC = 7;
const ANISOTROPIC = 8;

const ALIGN_UPDATE = 1;
const ALIGN_HORIZONTAL = 6;
const ALIGN_VERTICAL = 24;

/** Pen styles, low four bits: five is invisible, one to four are dashed. */
export function penObject(style: number, width: number, color: string): MetafileObject {
  const pattern = style & 0xf;
  return { kind: 'pen', color: pattern === 5 ? null : color, width: Math.abs(width), dashed: pattern >= 1 && pattern <= 4 };
}

/** Brush styles: solid, none, hatched (shown as a tint) and unreadable patterns (shown as grey). */
export function brushObject(style: number, color: string): MetafileObject {
  if (style === 0) return solid(color);
  if (style === 1) return solid(null);
  return style === 2 ? { kind: 'brush', color, opacity: 0.5 } : solid('#c0c0c0');
}

const hex = (value: number): string => Math.round(value).toString(16).padStart(2, '0');

/**
 * A pattern brush, shown as the average colour of its bitmap. `inherits` marks a two-colour pattern
 * without colours of its own.
 */
export function patternObject(record: BinaryReader, at: DibLocation, budget: MetafileBudget, inherits: boolean): MetafileObject {
  const content = decodeDib(record, at, budget, { monochrome: inherits })?.content;
  if (!content || !('rgba' in content)) return brushObject(3, '');
  const { rgba } = content;
  const sums = [0, 0, 0];
  for (let pixel = 0; pixel < rgba.length; pixel += 4) {
    for (let channel = 0; channel < 3; channel += 1) sums[channel]! += rgba[pixel + channel]!;
  }
  const average = sums.map((sum) => sum * 4 / rgba.length);
  if (inherits) return { ...solid('#000000'), mix: average[0]! / 255 };
  return solid(`#${average.map(hex).join('')}`);
}

/** The colour `share` of the way from one `#rrggbb` colour to another. */
function mixColors(from: string, to: string, share: number): string {
  return `#${[1, 3, 5].map((at) => {
    const [start, end] = [from, to].map((color) => Number.parseInt(color.slice(at, at + 2), 16)) as [number, number];
    return hex(start + (end - start) * share);
  }).join('')}`;
}

export function fontObject(
  font: Omit<Font, 'kind' | 'family' | 'bold' | 'encoding'> & { weight: number; face: string; charset: number },
): MetafileObject {
  const { weight, face, charset, ...rest } = font;
  const family = /cour|mono|consolas|terminal/i.test(face)
    ? 'monospace'
    : /times|roman|georgia|garamond|cambria|symbol|(^|\s)serif/i.test(face) ? 'serif' : 'sans-serif';
  return { kind: 'font', ...rest, bold: weight >= 600, family, encoding: fontEncoding(charset, face) };
}

/** A stored colour: red in the low byte. */
export function colorAt(reader: BinaryReader, offset: number): string {
  return `#${[0, 1, 2].map((index) => reader.u8(offset + index).toString(16).padStart(2, '0')).join('')}`;
}

/** Raster operations on a bitmap that can be shown; the others combine it with what lies below. */
const COPY = 0xcc0020;
const COPY_INVERTED = 0x330008;
const AND = 0x8800c6;
const OR = 0xee0086;
const XOR = 0x660046;
const UNCHANGED = 0xaa0029;

/** A bitmap to draw: boxes are x, y, width and height, and negative sizes mirror. */
export interface BitmapBlock {
  readonly at: DibLocation;
  readonly operation: number;
  readonly to: readonly [number, number, number, number];
  readonly from: readonly [number, number, number, number];
  /** Whether `from` counts rows from the bottom of a bitmap stored bottom row first. */
  readonly fromBottom?: boolean;
  /** Whether the size of `to` is in device pixels, whatever the mapping. */
  readonly unscaled?: boolean;
  readonly opacity?: number;
  readonly alpha?: boolean;
  /** `#rrggbb` of the pixels to leave out. */
  readonly transparent?: string;
}

/** A mask drawn on its own; the bitmap drawn next into the same box takes its transparency from it. */
interface PendingMask {
  readonly image: PixelImage;
  readonly box: string;
  readonly element: SVGImageElement;
  /** Shapes in the drawing right after the mask. */
  readonly shapes: number;
}

/** Whole pixels of a bitmap, and where they begin and end as shares of the range that asked for them. */
export interface Overlap { readonly start: number; readonly size: number; readonly before: number; readonly after: number }

/** Overlap of a source range with the bitmap, as whole pixels and as shares of the range. */
export function overlap(start: number, size: number, limit: number): Overlap | null {
  const low = Math.max(0, start);
  const high = Math.min(limit, start + size);
  if (high <= low) return null;
  return { start: low, size: high - low, before: (low - start) / size, after: (high - start) / size };
}

/** Replays drawing calls of either metafile format into a `VectorDrawing`, in device coordinates. */
export class MetafileCanvas {
  readonly drawing: VectorDrawing;
  private readonly records = new BinaryWorkBudget(MAX_METAFILE_RECORDS, 'The metafile contains too many records.');
  /** Charged before a point list is read; one record can otherwise fill memory with points that draw nothing. */
  readonly points = new BinaryWorkBudget(MAX_POINTS, 'The metafile contains too many points.');
  /** Charged before a text record is decoded or its advance array is allocated. */
  readonly textCharacters = new BinaryWorkBudget(MAX_TEXT_CHARACTERS, 'The metafile contains too much text.');
  /** Device units a displayed pixel covers; thinner pens still draw one pixel wide. */
  hairline = 1;
  /** Drawing records the reader does not support, so an empty result can be told from a blank picture. */
  skipped = 0;
  readonly state: DeviceState = {
    mapMode: 1, windowOrigin: [0, 0], windowExtent: [1, 1], viewportOrigin: [0, 0], viewportExtent: [1, 1],
    world: IDENTITY_MATRIX, pen: BLACK_PEN, brush: WHITE_BRUSH, font: DEFAULT_FONT, textColor: '#000000',
    backgroundColor: '#ffffff', textAlign: 0, winding: false, clockwise: false, position: [0, 0],
  };
  private readonly saved: DeviceState[] = [];
  private bracket: VectorPath | null = null;
  private bracketOpen = false;
  private steps = 0;
  private mask: PendingMask | null = null;

  /** `pixelsPerMillimetre` places the fixed map modes. */
  constructor(document: Document, private readonly pixelsPerMillimetre: Point, readonly budget: MetafileBudget) {
    this.drawing = new VectorDrawing(document);
  }

  /** Counts one record, and looks at the clock now and then. */
  step(): void {
    this.records.spend();
    this.steps += 1;
    if (this.steps % 4_096 === 0) this.budget.checkTime();
  }

  save(): void {
    if (this.saved.length >= MAX_SAVED_STATES) throw new BinaryFormatError('Metafile states are nested too deeply.');
    this.saved.push({ ...this.state });
  }

  /** Restores a state: negative counts back from the newest, positive names one from the oldest. */
  restore(index: number): void {
    const target = index < 0 ? this.saved.length + index : index - 1;
    const state = this.saved[target];
    if (!state) return;
    this.saved.length = target;
    Object.assign(this.state, state);
  }

  select(object: MetafileObject | undefined): void {
    if (object?.kind === 'pen') this.state.pen = object;
    else if (object?.kind === 'brush') this.state.brush = object;
    else if (object?.kind === 'font') this.state.font = object;
  }

  /** Logical to device coordinates. */
  private matrix(): Matrix {
    const { mapMode, windowOrigin, windowExtent, viewportOrigin, viewportExtent, world } = this.state;
    let scaleX = 1;
    let scaleY = 1;
    const unit = FIXED_MODES[mapMode];
    if (unit !== undefined) {
      scaleX = unit * this.pixelsPerMillimetre[0];
      scaleY = -unit * this.pixelsPerMillimetre[1];
    } else if (mapMode === ISOTROPIC || mapMode === ANISOTROPIC) {
      scaleX = windowExtent[0] === 0 ? 1 : viewportExtent[0] / windowExtent[0];
      scaleY = windowExtent[1] === 0 ? 1 : viewportExtent[1] / windowExtent[1];
      if (mapMode === ISOTROPIC) {
        const scale = Math.min(Math.abs(scaleX), Math.abs(scaleY));
        scaleX = Math.sign(scaleX) * scale;
        scaleY = Math.sign(scaleY) * scale;
      }
    }
    return multiply(world, [
      scaleX, 0, 0, scaleY,
      viewportOrigin[0] - windowOrigin[0] * scaleX, viewportOrigin[1] - windowOrigin[1] * scaleY,
    ]);
  }

  /** Runs `build` on the open path bracket, or on a new shape painted at once. */
  private shape(filled: boolean, build: (path: VectorPath, matrix: Matrix) => void): void {
    const matrix = this.matrix();
    if (this.bracket && this.bracketOpen) {
      build(this.bracket, matrix);
      return;
    }
    const path = this.drawing.path();
    build(path, matrix);
    this.paint(path, filled, true, matrix);
  }

  private paint(path: VectorPath, filled: boolean, stroked: boolean, matrix = this.matrix()): void {
    const { pen, brush, winding, textColor, backgroundColor } = this.state;
    const color = brush.mix === undefined ? brush.color : mixColors(textColor, backgroundColor, brush.mix);
    const strokeWidth = pen.width * matrixScale(matrix);
    this.drawing.draw(path, {
      fill: filled ? color : null,
      ...(brush.opacity < 1 ? { fillOpacity: brush.opacity } : {}),
      evenOdd: !winding,
      stroke: stroked ? pen.color : null,
      strokeWidth: strokeWidth < this.hairline ? 0 : strokeWidth,
      dashed: pen.dashed,
    });
  }

  beginPath(): void {
    this.bracket = this.drawing.path();
    this.bracketOpen = true;
  }

  endPath(): void {
    this.bracketOpen = false;
  }

  abortPath(): void {
    this.bracket = null;
    this.bracketOpen = false;
  }

  closeFigure(): void {
    if (this.bracketOpen) this.bracket?.close();
  }

  paintPath(filled: boolean, stroked: boolean): void {
    if (this.bracket) this.paint(this.bracket, filled, stroked);
    this.abortPath();
  }

  moveTo(point: Point): void {
    this.state.position = point;
    if (this.bracketOpen) this.bracket?.move(mapPoint(this.matrix(), point));
  }

  lineTo(point: Point): void {
    this.polylineTo([point]);
  }

  /** Lines from the current position, which moves to the last point. */
  polylineTo(points: readonly Point[]): void {
    const last = points[points.length - 1];
    if (!last) return;
    this.shape(false, (path, matrix) => {
      if (!this.bracketOpen || path.empty) path.move(mapPoint(matrix, this.state.position));
      for (const point of points) path.line(mapPoint(matrix, point));
    });
    this.state.position = last;
  }

  polyline(points: readonly Point[]): void {
    this.polygons([points], false);
  }

  /** Figures sharing one paint, so holes work; `closed` also fills them. */
  polygons(figures: readonly (readonly Point[])[], closed: boolean): void {
    this.shape(closed, (path, matrix) => {
      for (const points of figures) {
        if (points.length < 2) continue;
        points.forEach((point, index) => {
          if (index === 0) path.move(mapPoint(matrix, point));
          else path.line(mapPoint(matrix, point));
        });
        if (closed) path.close();
      }
    });
  }

  /** Curves in groups of three points, from the first point or from the current position. */
  bezier(points: readonly Point[], fromPosition: boolean): void {
    const start = fromPosition ? this.state.position : points[0];
    if (!start) return;
    const first = fromPosition ? 0 : 1;
    this.shape(false, (path, matrix) => {
      if (!fromPosition || !this.bracketOpen || path.empty) path.move(mapPoint(matrix, start));
      for (let index = first; index + 2 < points.length; index += 3) {
        path.curve(mapPoint(matrix, points[index]!), mapPoint(matrix, points[index + 1]!), mapPoint(matrix, points[index + 2]!));
      }
    });
    if (fromPosition) this.state.position = points[points.length - 1] ?? start;
  }

  rectangle(left: number, top: number, right: number, bottom: number): void {
    this.polygons([[[left, top], [right, top], [right, bottom], [left, bottom]]], true);
  }

  roundRectangle(left: number, top: number, right: number, bottom: number, width: number, height: number): void {
    const [x1, x2] = [Math.min(left, right), Math.max(left, right)];
    const [y1, y2] = [Math.min(top, bottom), Math.max(top, bottom)];
    const rx = Math.min(Math.abs(width), x2 - x1) / 2;
    const ry = Math.min(Math.abs(height), y2 - y1) / 2;
    if (rx === 0 || ry === 0) {
      this.rectangle(left, top, right, bottom);
      return;
    }
    const corners: readonly Point[] = [[x2 - rx, y2 - ry], [x1 + rx, y2 - ry], [x1 + rx, y1 + ry], [x2 - rx, y1 + ry]];
    this.shape(true, (path, matrix) => {
      path.move(mapPoint(matrix, [x2, y2 - ry]));
      corners.forEach(([x, y], index) => {
        const place = ([px, py]: Point): Point => mapPoint(matrix, [x + px * rx, y + py * ry]);
        const start = index * Math.PI / 2;
        path.line(place([Math.cos(start), Math.sin(start)]));
        appendArc(path, place, start, Math.PI / 2);
      });
      path.close();
    });
  }

  /**
   * A block transfer without a bitmap paints its box: with the brush, black or white. Others depend on
   * what lies below, except the one that changes nothing.
   */
  patternBlock(operation: number, x: number, y: number, width: number, height: number): void {
    const brush = operation === 0xf00021
      ? this.state.brush
      : operation === 0x42 ? solid('#000000') : operation === 0xff0062 ? solid('#ffffff') : null;
    if (!brush) {
      if (operation !== UNCHANGED) this.skipped += 1;
      return;
    }
    const { pen, brush: selected } = this.state;
    Object.assign(this.state, { pen: NO_PEN, brush });
    this.rectangle(x, y, x + width, y + height);
    Object.assign(this.state, { pen, brush: selected });
  }

  /** Draws a bitmap, or counts it as skipped when its format or raster operation is not supported. */
  bitmap(record: BinaryReader, block: BitmapBlock): void {
    const operation = block.operation & 0xffffff;
    if (operation === UNCHANGED) return;
    if (![COPY, COPY_INVERTED, AND, OR, XOR].includes(operation) || !this.drawBitmap(record, block, operation)) this.skipped += 1;
  }

  private drawBitmap(record: BinaryReader, block: BitmapBlock, operation: number): boolean {
    let [x, y, width, height] = block.to;
    let [fromX, fromY, fromWidth, fromHeight] = block.from;
    if (fromWidth < 0) [x, width, fromX, fromWidth] = [x + width, -width, fromX + fromWidth, -fromWidth];
    if (fromHeight < 0) [y, height, fromY, fromHeight] = [y + height, -height, fromY + fromHeight, -fromHeight];
    if (width === 0 || height === 0) return true;
    const dib = decodeDib(record, block.at, this.budget, { alpha: block.alpha ?? false });
    if (!dib) return false;
    const columns = overlap(fromX, fromWidth, dib.width);
    const rows = overlap(block.fromBottom && !dib.topDown ? dib.height - fromY - fromHeight : fromY, fromHeight, dib.height);
    // A source box beside the bitmap has nothing to show.
    if (!columns || !rows) return true;
    let { content } = dib;
    if ('rgba' in content) content = cropPixels(content, columns.start, rows.start, columns.size, rows.size);
    // The parts of a PNG or JPEG cannot be told apart without decoding it.
    else if (operation !== COPY || columns.size !== dib.width || rows.size !== dib.height) return false;

    const matrix = this.matrix();
    const origin = mapPoint(matrix, [x, y]);
    const corner = (across: number, down: number): Point => block.unscaled
      ? [origin[0] + across * width, origin[1] + down * height]
      : mapPoint(matrix, [x + across * width, y + down * height]);
    const corners = [
      corner(columns.before, rows.before), corner(columns.after, rows.before), corner(columns.before, rows.after),
    ] as const;
    const box = corners.join(' ');
    const { mask } = this;
    this.mask = null;
    if ('rgba' in content && operation !== COPY) {
      const { rgba } = content;
      const masked = mask && mask.box === box && mask.shapes === this.drawing.shapeCount
        && mask.image.width === content.width && mask.image.height === content.height;
      if ((operation === OR || operation === XOR) && masked) {
        for (let at = 0; at < rgba.length; at += 4) rgba[at + 3] = mask.image.rgba[at + 3]!;
        mask.element.setAttribute('href', pictureDataUrl(finishedPicture(content, this.budget)));
        return true;
      }
      if (operation === XOR) return false;
      for (let at = 0; at < rgba.length; at += 4) {
        const [red, green, blue] = [rgba[at]!, rgba[at + 1]!, rgba[at + 2]!];
        if (operation === COPY_INVERTED) rgba.set([255 - red, 255 - green, 255 - blue], at);
        // White under AND and black under OR leave what lies below as it is.
        else if (red === green && green === blue && red === (operation === AND ? 255 : 0)) rgba[at + 3] = 0;
      }
    } else if ('rgba' in content && block.transparent) {
      const { rgba } = content;
      const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(block.transparent!.slice(at, at + 2), 16));
      for (let at = 0; at < rgba.length; at += 4) {
        if (rgba[at] === red && rgba[at + 1] === green && rgba[at + 2] === blue) rgba[at + 3] = 0;
      }
    }
    const element = this.drawing.image(finishedPicture(content, this.budget), corners, block.opacity);
    if (operation === AND && 'rgba' in content) this.mask = { image: content, box, element, shapes: this.drawing.shapeCount };
    return true;
  }

  ellipse(left: number, top: number, right: number, bottom: number): void {
    this.arc(left, top, right, bottom, null, 'ellipse');
  }

  /** An arc of the ellipse in the box, between the rays through `ends`. */
  arc(
    left: number,
    top: number,
    right: number,
    bottom: number,
    ends: readonly [start: Point, end: Point] | null,
    kind: 'arc' | 'chord' | 'pie' | 'ellipse' | 'arc-to',
  ): void {
    const center: Point = [(left + right) / 2, (top + bottom) / 2];
    const rx = Math.abs(right - left) / 2;
    const ry = Math.abs(bottom - top) / 2;
    if (rx === 0 || ry === 0) return;
    const place = ([x, y]: Point): Point => [center[0] + x * rx, center[1] + y * ry];
    const angleOf = ([x, y]: Point): number => Math.atan2((y - center[1]) / ry, (x - center[0]) / rx);
    const matrix = this.matrix();
    let start = 0;
    let sweep = 2 * Math.PI;
    if (ends) {
      start = angleOf(ends[0]);
      // The direction is the one seen on the page, so a mirrored mapping turns it around.
      const mirrored = matrix[0] * matrix[3] - matrix[1] * matrix[2] < 0;
      const positive = this.state.clockwise !== mirrored;
      const turn = 2 * Math.PI;
      const delta = ((angleOf(ends[1]) - start) % turn + turn) % turn;
      sweep = positive ? delta || turn : delta - turn;
    }
    const first = place([Math.cos(start), Math.sin(start)]);
    this.shape(kind !== 'arc' && kind !== 'arc-to', (path, device) => {
      if (kind === 'arc-to') {
        if (!this.bracketOpen || path.empty) path.move(mapPoint(device, this.state.position));
        path.line(mapPoint(device, first));
      } else if (kind === 'pie') {
        path.move(mapPoint(device, center));
        path.line(mapPoint(device, first));
      } else path.move(mapPoint(device, first));
      appendArc(path, (point) => mapPoint(device, place(point)), start, sweep);
      if (kind !== 'arc' && kind !== 'arc-to') path.close();
    });
    if (kind === 'arc-to') this.state.position = place([Math.cos(start + sweep), Math.sin(start + sweep)]);
  }

  /**
   * Text at `at`, or at the current position when the alignment says so. `advances` holds the distance
   * from each stored character to the next; with one per letter, wide gaps keep their place.
   */
  text(
    content: string,
    at: Point,
    advances: readonly number[],
    background: readonly [number, number, number, number] | null,
  ): void {
    const advance = advances.reduce((sum, value) => sum + value, 0);
    const { font, textAlign, textColor, backgroundColor } = this.state;
    const matrix = this.matrix();
    if (background) {
      const [left, top, right, bottom] = background;
      const path = this.drawing.path();
      ([[left, top], [right, top], [right, bottom], [left, bottom]] as const)
        .forEach((point, index) => {
          if (index === 0) path.move(mapPoint(matrix, point));
          else path.line(mapPoint(matrix, point));
        });
      path.close();
      this.drawing.draw(path, { fill: backgroundColor, stroke: null });
    }
    const scaleY = Math.hypot(matrix[2], matrix[3]);
    // A positive height includes the leading above the letters.
    const size = (font.height < 0 ? -font.height : font.height * 0.85 || 16 / (scaleY || 1)) * scaleY;
    const vertical = textAlign & ALIGN_VERTICAL;
    const horizontal = textAlign & ALIGN_HORIZONTAL;
    const { world } = this.state;
    const origin = textAlign & ALIGN_UPDATE ? this.state.position : at;
    const scaleX = Math.hypot(matrix[0], matrix[1]);
    const draw = (part: string, offset: number, length: number): void => this.drawing.text(part, mapPoint(matrix, [origin[0] + offset, origin[1]]), {
      size,
      color: textColor,
      bold: font.bold,
      italic: font.italic,
      underline: font.underline,
      family: font.family,
      anchor: horizontal === 6 ? 'middle' : horizontal === 2 ? 'end' : 'start',
      angle: Math.atan2(world[1], world[0]) * 180 / Math.PI - font.escapement / 10,
      shift: vertical === 24 ? 0 : vertical === 8 ? -size * 0.2 : size * 0.9,
      length: length * scaleX,
    });
    // Equations space their letters with advances wider than any letter, which must not stretch them.
    const widest = Math.abs(font.height) * 1.5;
    if (widest > 0 && horizontal === 0 && font.escapement === 0 && advances.length === content.length && advances.some((value) => value > widest)) {
      let start = 0;
      let offset = 0;
      let length = 0;
      advances.forEach((value, index) => {
        if (value > widest) {
          if (index > start) draw(content.slice(start, index), offset, length);
          draw(content[index]!, offset + length, 0);
          offset += length + value;
          start = index + 1;
          length = 0;
        } else length += value;
      });
      if (start < content.length) draw(content.slice(start), offset, length);
    } else draw(content, 0, advance);
    // Text drawn at the current position moves it on, so the next text continues the line.
    if (textAlign & ALIGN_UPDATE && horizontal !== 6) {
      const width = advance || content.length * size / (scaleY || 1) * 0.5;
      const [x, y] = this.state.position;
      this.state.position = [horizontal === 2 ? x - width : x + width, y];
    }
  }

  /** The finished picture; one made only of unsupported drawing records fails instead of showing blank. */
  finish(x: number, y: number, width: number, height: number, naturalWidth?: number): SVGSVGElement {
    if (this.drawing.shapeCount === 0 && this.skipped > 0) {
      throw new BinaryFormatError('The metafile only contains unsupported drawing records.');
    }
    return this.drawing.finish(x, y, width, height, naturalWidth);
  }
}
