import { BinaryFormatError, BinaryWorkBudget } from '../binary-reader.js';
import { pictureDataUrl, type RasterPicture } from '../office-art.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** Coordinates past this are clamped: they lie far outside any drawing the viewers accept. */
const MAX_COORDINATE = 10_000_000;
const MAX_SHAPES = 50_000;
export const MAX_POINTS = 1_000_000;
const MAX_PATH_CHARACTERS = 8_000_000;
export const MAX_TEXT_CHARACTERS = 1_000_000;

export type Point = readonly [x: number, y: number];

/** A 2 x 3 affine matrix: `x' = a x + c y + e`, `y' = b x + d y + f`. */
export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

export const IDENTITY_MATRIX: Matrix = [1, 0, 0, 1, 0, 0];

/** Applies `first`, then `second`. */
export function multiply(first: Matrix, second: Matrix): Matrix {
  const [a, b, c, d, e, f] = first;
  const [a2, b2, c2, d2, e2, f2] = second;
  return [
    a * a2 + b * c2, a * b2 + b * d2,
    c * a2 + d * c2, c * b2 + d * d2,
    e * a2 + f * c2 + e2, e * b2 + f * d2 + f2,
  ];
}

export function mapPoint(matrix: Matrix, [x, y]: Point): Point {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
}

/** The factor by which `matrix` scales lengths, averaged over both axes. */
export function matrixScale(matrix: Matrix): number {
  return Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
}

function coordinate(value: number): string {
  if (!Number.isFinite(value)) throw new BinaryFormatError('The drawing contains an invalid coordinate.');
  return String(Math.round(Math.min(MAX_COORDINATE, Math.max(-MAX_COORDINATE, value)) * 1_000) / 1_000);
}

/** Path data under construction, in drawing coordinates. */
export class VectorPath {
  private readonly parts: string[] = [];
  private started = false;
  private figureClosed = false;

  constructor(private readonly points: BinaryWorkBudget, private readonly characters: BinaryWorkBudget) {}

  get empty(): boolean {
    return !this.started;
  }

  /** Whether any figure returns to its start. */
  get closed(): boolean {
    return this.figureClosed;
  }

  private push(command: string, ...points: readonly Point[]): void {
    this.points.spend(points.length || 1);
    const part = command + points.map(([x, y]) => `${coordinate(x)} ${coordinate(y)}`).join(' ');
    this.characters.spend(part.length);
    this.parts.push(part);
  }

  move(to: Point): void {
    this.push('M', to);
  }

  /** Drawing before any move starts the path at the target. */
  line(to: Point): void {
    if (this.parts.length === 0) this.move(to);
    this.push('L', to);
    this.started = true;
  }

  curve(control1: Point, control2: Point, to: Point): void {
    if (this.parts.length === 0) this.move(control1);
    this.push('C', control1, control2, to);
    this.started = true;
  }

  close(): void {
    if (!this.started) return;
    this.push('Z');
    this.figureClosed = true;
  }

  toString(): string {
    return this.parts.join('');
  }
}

/** Adds a unit-circle arc, placed by `map`, as curves of at most a quarter turn. */
export function appendArc(path: VectorPath, map: (point: Point) => Point, start: number, sweep: number): void {
  const turn = Math.min(2 * Math.PI, Math.max(-2 * Math.PI, sweep));
  const count = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9));
  const step = turn / count;
  const handle = 4 / 3 * Math.tan(step / 4);
  for (let index = 0; index < count; index += 1) {
    const from = start + index * step;
    const to = from + step;
    path.curve(
      map([Math.cos(from) - handle * Math.sin(from), Math.sin(from) + handle * Math.cos(from)]),
      map([Math.cos(to) + handle * Math.sin(to), Math.sin(to) - handle * Math.cos(to)]),
      map([Math.cos(to), Math.sin(to)]),
    );
  }
}

export interface VectorPaint {
  /** `#rrggbb`, or `null` for none. */
  readonly fill: string | null;
  readonly fillOpacity?: number;
  readonly evenOdd?: boolean;
  readonly stroke: string | null;
  /** In drawing units; zero draws a hairline. */
  readonly strokeWidth?: number;
  readonly dashed?: boolean;
}

export interface VectorText {
  readonly size: number;
  readonly color: string;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly family?: 'sans-serif' | 'serif' | 'monospace';
  readonly anchor?: 'start' | 'middle' | 'end';
  /** Clockwise degrees about the position. */
  readonly angle?: number;
  /** Baseline shift along the rotated vertical axis, in drawing units. */
  readonly shift?: number;
  /** Width the text was laid out to, in drawing units. */
  readonly length?: number;
}

const COLOR = /^#[0-9a-f]{6}$/;

/**
 * Collects shapes into one inert SVG element. Every node comes from a fixed set of element and
 * attribute names, colours are checked, and document text only becomes text nodes.
 */
export class VectorDrawing {
  private readonly root: SVGSVGElement;
  private readonly shapes = new BinaryWorkBudget(MAX_SHAPES, 'The drawing contains too many shapes.');
  private readonly points = new BinaryWorkBudget(MAX_POINTS, 'The drawing contains too many points.');
  private readonly pathCharacters = new BinaryWorkBudget(MAX_PATH_CHARACTERS, 'The drawing contains too much path data.');
  private readonly textCharacters = new BinaryWorkBudget(MAX_TEXT_CHARACTERS, 'The drawing contains too much text.');
  private drawn = 0;

  constructor(private readonly document: Document) {
    this.root = this.element('svg');
  }

  get shapeCount(): number {
    return this.drawn;
  }

  private element<Name extends 'svg' | 'path' | 'rect' | 'text' | 'image'>(name: Name): SVGElementTagNameMap[Name] {
    return this.document.createElementNS(SVG_NAMESPACE, name);
  }

  path(): VectorPath {
    return new VectorPath(this.points, this.pathCharacters);
  }

  /** Counts a visible shape and appends it. */
  private append(element: SVGElement): void {
    this.shapes.spend();
    this.drawn += 1;
    this.root.append(element);
  }

  private color(value: string): string {
    if (!COLOR.test(value)) throw new BinaryFormatError('The drawing contains an invalid colour.');
    return value;
  }

  draw(path: VectorPath, paint: VectorPaint): void {
    if (path.empty || (!paint.fill && !paint.stroke)) return;
    const element = this.element('path');
    element.setAttribute('d', path.toString());
    element.setAttribute('fill', paint.fill ? this.color(paint.fill) : 'none');
    if (paint.fill && paint.evenOdd) element.setAttribute('fill-rule', 'evenodd');
    if (paint.fill && paint.fillOpacity !== undefined) element.setAttribute('fill-opacity', coordinate(paint.fillOpacity));
    if (paint.stroke) {
      const width = paint.strokeWidth ?? 0;
      element.setAttribute('stroke', this.color(paint.stroke));
      if (width > 0) element.setAttribute('stroke-width', coordinate(width));
      else element.setAttribute('vector-effect', 'non-scaling-stroke');
      const unit = Math.max(width, 1);
      if (paint.dashed) element.setAttribute('stroke-dasharray', `${coordinate(unit * 3)} ${coordinate(unit * 2)}`);
    }
    this.append(element);
  }

  /**
   * A PNG or JPEG picture, stretched over the parallelogram of its top left, top right and bottom left
   * corners. The caller may exchange the picture of the returned element.
   */
  image(picture: RasterPicture, [origin, right, bottom]: readonly [Point, Point, Point], opacity = 1): SVGImageElement {
    const element = this.element('image');
    const upright = right[1] === origin[1] && bottom[0] === origin[0] && right[0] > origin[0] && bottom[1] > origin[1];
    const place = upright ? [...origin, right[0] - origin[0], bottom[1] - origin[1]] : [0, 0, 1, 1];
    ['x', 'y', 'width', 'height'].forEach((name, index) => element.setAttribute(name, coordinate(place[index]!)));
    if (!upright) {
      const matrix = [right[0] - origin[0], right[1] - origin[1], bottom[0] - origin[0], bottom[1] - origin[1], ...origin];
      element.setAttribute('transform', `matrix(${matrix.map(coordinate).join(' ')})`);
    }
    element.setAttribute('preserveAspectRatio', 'none');
    if (opacity < 1) element.setAttribute('opacity', coordinate(opacity));
    element.setAttribute('href', pictureDataUrl(picture));
    this.append(element);
    return element;
  }

  text(content: string, at: Point, style: VectorText): void {
    this.textCharacters.spend(content.length);
    const text = content.replace(/[\x00-\x1f\ufffe\uffff]/g, ' ');
    if (!text.trim() || !(style.size > 0)) return;
    const element = this.element('text');
    const [x, y] = [coordinate(at[0]), coordinate(at[1])];
    element.setAttribute('x', x);
    element.setAttribute('y', y);
    if (style.shift) element.setAttribute('dy', coordinate(style.shift));
    if (style.angle) element.setAttribute('transform', `rotate(${coordinate(style.angle)} ${x} ${y})`);
    element.setAttribute('font-size', coordinate(style.size));
    element.setAttribute('font-family', style.family ?? 'sans-serif');
    element.setAttribute('fill', this.color(style.color));
    if (style.bold) element.setAttribute('font-weight', '700');
    if (style.italic) element.setAttribute('font-style', 'italic');
    if (style.underline) element.setAttribute('text-decoration', 'underline');
    if (style.anchor && style.anchor !== 'start') element.setAttribute('text-anchor', style.anchor);
    if (style.length && style.length > 0) {
      element.setAttribute('textLength', coordinate(style.length));
      element.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
    element.textContent = text;
    this.append(element);
  }

  /** Sizes the drawing and lays it on white, the paper these formats assume. */
  finish(x: number, y: number, width: number, height: number, naturalWidth = width): SVGSVGElement {
    if (!(width > 0 && height > 0 && width <= MAX_COORDINATE && height <= MAX_COORDINATE)) {
      throw new BinaryFormatError('The drawing has an invalid size.');
    }
    const box = [x, y, width, height].map(coordinate);
    this.root.setAttribute('viewBox', box.join(' '));
    this.root.setAttribute('width', coordinate(Math.min(4_096, Math.max(1, naturalWidth))));
    // The width sets the size; the height follows the view box when the viewer is narrower.
    this.root.style.blockSize = 'auto';
    const paper = this.element('rect');
    ['x', 'y', 'width', 'height'].forEach((name, index) => paper.setAttribute(name, box[index]!));
    paper.setAttribute('fill', '#ffffff');
    this.root.prepend(paper);
    return this.root;
  }
}
