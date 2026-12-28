import { BinaryFormatError, BinaryWorkBudget } from '../../../internal/binary-reader.js';
import { assertOoxmlPartsWithinLimits, type VerifiedZipEntry } from '../../../internal/ooxml-part-guard.js';
import { verifyZipEntries } from '../../../internal/zip-resource-guard.js';
import {
  directoryOf,
  parseXml,
  relationshipsIn,
  relationshipsPathOf,
  resolveTarget,
  ZipPartReader,
  type OoxmlRelationship,
} from '../../../internal/zip-part-reader.js';
import { appendArc, mapPoint, matrixScale, MAX_TEXT_CHARACTERS, multiply, VectorDrawing, type Matrix, type Point, type VectorPath } from '../../../internal/metafile/vector-drawing.js';

const MAX_ENTRIES = 2_000;
const MAX_EXPANDED_BYTES = 100 * 1024 * 1024;
const MAX_PART_BYTES = 8 * 1024 * 1024;
const MAX_READ_BYTES = 32 * 1024 * 1024;
const MAX_XML_NODES = 500_000;
const MAX_PAGES = 200;
const MAX_SHAPES = 20_000;
const MAX_DEPTH = 32;
const MAX_GEOMETRY_ROWS = 200_000;
const MAX_CELL_READS = 5_000_000;
/** Visio lengths are inches. */
const PIXELS_PER_INCH = 96;
const MAX_PAGE_INCHES = 2_000;
const PAGE_GAP = 24;

const PACKAGE_RELATIONSHIPS = '_rels/.rels';
const DOCUMENT_PART = 'visio/document.xml';
const XML_PART_TYPE = /\/(?:document|pages|page|masters|master|windows|theme)$/;

type Cells = ReadonlyMap<string, string>;

interface GeometryRow {
  readonly type: string;
  readonly deleted: boolean;
  readonly cells: Cells;
}

interface Section {
  readonly deleted: boolean;
  readonly cells: Cells;
  readonly rows: ReadonlyMap<string, GeometryRow>;
}

type StyleKind = 'LineStyle' | 'FillStyle' | 'TextStyle';

/**
 * One shape, page or style element. A master is used by many shapes, so everything they ask of its
 * element is read once: walking its children or attributes again would multiply its size by its uses.
 */
interface Sheet {
  readonly cells: Cells;
  readonly sections: ReadonlyMap<string, Section>;
  readonly styles: Readonly<Record<StyleKind, string | null>>;
  readonly master: string | null;
  readonly masterShape: string | null;
  readonly deleted: boolean;
  /** Member shapes, or `null` without a list of them. */
  readonly members: readonly Element[] | null;
  readonly text: string | null;
}

/** A shape's own values over those of its master and styles. */
interface ResolvedShape {
  readonly own: Sheet;
  readonly master: Sheet | null;
  /** The master whose shapes this shape's children refer to. */
  readonly source: ReadonlyMap<string, Element> | null;
}

interface PageSource {
  readonly id: string;
  readonly background: boolean;
  readonly backPage: string | null;
  /** Paper inches. */
  readonly width: number;
  readonly height: number;
  /** Paper inches per drawing inch. */
  readonly scale: number;
  readonly content: Element;
}

function childrenOf(element: Element, name: string): Element[] {
  const found: Element[] = [];
  for (let child = element.firstElementChild; child; child = child.nextElementSibling) {
    if (child.localName === name) found.push(child);
  }
  return found;
}

function readCells(element: Element): Cells {
  const cells = new Map<string, string>();
  for (const cell of childrenOf(element, 'Cell')) cells.set(cell.getAttribute('N') ?? '', cell.getAttribute('V') ?? '');
  return cells;
}

function readSheet(element: Element): Sheet {
  const sections = new Map<string, Section>();
  for (const section of childrenOf(element, 'Section')) {
    const rows = new Map<string, GeometryRow>();
    for (const row of childrenOf(section, 'Row')) {
      rows.set(row.getAttribute('IX') ?? row.getAttribute('N') ?? String(rows.size), {
        type: row.getAttribute('T') ?? '',
        deleted: row.getAttribute('Del') === '1',
        cells: readCells(row),
      });
    }
    sections.set(`${section.getAttribute('N') ?? ''}:${section.getAttribute('IX') ?? '0'}`, {
      deleted: section.getAttribute('Del') === '1',
      cells: readCells(section),
      rows,
    });
  }
  const lists = childrenOf(element, 'Shapes');
  return {
    cells: readCells(element),
    sections,
    styles: {
      LineStyle: element.getAttribute('LineStyle'),
      FillStyle: element.getAttribute('FillStyle'),
      TextStyle: element.getAttribute('TextStyle'),
    },
    master: element.getAttribute('Master'),
    masterShape: element.getAttribute('MasterShape'),
    deleted: element.getAttribute('Del') === '1',
    members: lists.length > 0 ? lists.flatMap((list) => childrenOf(list, 'Shape')) : null,
    text: childrenOf(element, 'Text')[0]?.textContent ?? null,
  };
}

function relationshipId(element: Element): string {
  const reference = childrenOf(element, 'Rel')[0];
  return Array.from(reference?.attributes ?? []).find((attribute) => attribute.localName === 'id')?.value ?? '';
}

/** Lines of a shape's text; field and formatting markers only contribute their text. */
function textLines(content: string): string[] {
  const text = content.replace(/\r\n?|\u2028/g, '\n').replace(/\n$/, '');
  return text.trim() ? text.split('\n') : [];
}

/** Breaks lines at spaces using an average letter width, as no font is measured. */
function wrap(lines: readonly string[], columns: number): string[] {
  const wrapped: string[] = [];
  for (const line of lines) {
    let current = '';
    for (const word of line.split(' ')) {
      if (current && current.length + word.length + 1 > columns) {
        wrapped.push(current);
        current = word;
      } else current = current ? `${current} ${word}` : word;
    }
    wrapped.push(current);
  }
  return wrapped;
}

/** The circle through three points, or `null` when they lie on a line. */
function circleThrough(a: Point, b: Point, c: Point): { center: Point; radius: number } | null {
  const [bx, by] = [b[0] - a[0], b[1] - a[1]];
  const [cx, cy] = [c[0] - a[0], c[1] - a[1]];
  const cross = 2 * (bx * cy - by * cx);
  const [b2, c2] = [bx * bx + by * by, cx * cx + cy * cy];
  const x = (cy * b2 - by * c2) / cross;
  const y = (bx * c2 - cx * b2) / cross;
  const radius = Math.hypot(x, y);
  return Number.isFinite(radius) && radius < 1e6 ? { center: [a[0] + x, a[1] + y], radius } : null;
}

/** An arc from `from` through `through` to `to`, on an ellipse turned by `angle` and stretched by `ratio`. */
function arcThrough(
  path: VectorPath,
  matrix: Matrix,
  [from, through, to]: readonly [Point, Point, Point],
  angle = 0,
  ratio = 1,
): void {
  const stretch = ratio > 0 ? ratio : 1;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const circular = ([x, y]: Point): Point => [(x * cos + y * sin) / stretch, y * cos - x * sin];
  const [start, middle, end] = [circular(from), circular(through), circular(to)];
  const circle = circleThrough(start, middle, end);
  if (!circle) {
    path.line(mapPoint(matrix, to));
    return;
  }
  const { center, radius } = circle;
  const angleOf = ([x, y]: Point): number => Math.atan2(y - center[1], x - center[0]);
  const turn = 2 * Math.PI;
  const first = angleOf(start);
  const toMiddle = ((angleOf(middle) - first) % turn + turn) % turn;
  const toEnd = ((angleOf(end) - first) % turn + turn) % turn;
  appendArc(path, ([x, y]) => {
    const [px, py] = [(center[0] + x * radius) * stretch, center[1] + y * radius];
    return mapPoint(matrix, [px * cos - py * sin, px * sin + py * cos]);
  }, first, toMiddle <= toEnd ? toEnd : toEnd - turn);
}

/** Turns about the origin, then moves the origin to `pin`. */
function turnTo(pin: Point, angle: number): Matrix {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [cos, sin, -sin, cos, pin[0], pin[1]];
}

const MAX_CURVE_DEGREE = 9;
const CURVE_STEPS = 16;

/** Points along a weighted B-spline: control points as x, y and weight, by de Boor's recurrence. */
function splinePoints(controls: readonly (readonly [number, number, number])[], knots: readonly number[], degree: number): Point[] {
  const points: Point[] = [];
  for (let span = degree; span < controls.length; span += 1) {
    const [from, to] = [knots[span]!, knots[span + 1]!];
    if (!(to > from)) continue;
    for (let step = 1; step <= CURVE_STEPS; step += 1) {
      const at = from + (to - from) * step / CURVE_STEPS;
      const work = controls.slice(span - degree, span + 1).map(([x, y, weight]) => [x * weight, y * weight, weight]);
      for (let level = 1; level <= degree; level += 1) {
        for (let index = degree; index >= level; index -= 1) {
          const low = knots[index + span - degree]!;
          const range = knots[index + 1 + span - level]! - low;
          const share = range > 0 ? (at - low) / range : 0;
          work[index] = work[index]!.map((value, axis) => work[index - 1]![axis]! * (1 - share) + value * share);
        }
      }
      const [x, y, weight] = work[degree]!;
      points.push([x! / weight!, y! / weight!]);
    }
  }
  return points.every((point) => point.every(Number.isFinite)) ? points : [];
}

class VisioRenderer {
  readonly drawing: VectorDrawing;
  private readonly sheets = new WeakMap<Element, Sheet>();
  private readonly shapes = new BinaryWorkBudget(MAX_SHAPES, 'The Visio drawing contains too many shapes.');
  private readonly rows = new BinaryWorkBudget(MAX_GEOMETRY_ROWS, 'The Visio drawing contains too many geometry rows.');
  private readonly textWork = new BinaryWorkBudget(MAX_TEXT_CHARACTERS, 'The Visio drawing contains too much text.');
  private readonly reads = new BinaryWorkBudget(MAX_CELL_READS, 'The Visio drawing is too complex.');

  constructor(
    document: Document,
    private readonly styles: ReadonlyMap<string, Element>,
    private readonly masters: ReadonlyMap<string, ReadonlyMap<string, Element>>,
  ) {
    this.drawing = new VectorDrawing(document);
  }

  private sheet(element: Element): Sheet {
    let sheet = this.sheets.get(element);
    if (!sheet) {
      sheet = readSheet(element);
      this.sheets.set(element, sheet);
    }
    return sheet;
  }

  private resolve(element: Element, source: ReadonlyMap<string, Element> | null): ResolvedShape {
    const own = this.sheet(element);
    const { master: masterId, masterShape: shapeId } = own;
    const master = masterId === null ? source : this.masters.get(masterId) ?? null;
    // An instance takes the master's first shape; its members name theirs.
    const inherited = shapeId !== null
      ? master?.get(shapeId)
      : masterId !== null ? master?.values().next().value : undefined;
    return {
      own,
      master: inherited && inherited !== element ? this.sheet(inherited) : null,
      source: master,
    };
  }

  private cell(shape: ResolvedShape, name: string): string | undefined {
    this.reads.spend();
    return shape.own.cells.get(name) ?? shape.master?.cells.get(name);
  }

  private number(shape: ResolvedShape, name: string, fallback: number): number {
    const value = Number.parseFloat(this.cell(shape, name) ?? '');
    return Number.isFinite(value) ? value : fallback;
  }

  /** A line or fill value: the shape's, its master's, then its style's chain. */
  private styled(shape: ResolvedShape, name: string, kind: StyleKind): string | undefined {
    const direct = this.cell(shape, name);
    if (direct !== undefined) return direct;
    let id = shape.own.styles[kind] ?? shape.master?.styles[kind];
    for (let depth = 0; depth < MAX_DEPTH && id; depth += 1) {
      const element = this.styles.get(id);
      if (!element) return undefined;
      this.reads.spend();
      const style = this.sheet(element);
      const value = style.cells.get(name);
      if (value !== undefined) return value;
      id = style.styles[kind];
    }
    return undefined;
  }

  private color(value: string | undefined, fallback: string): string {
    const color = value?.trim().toLowerCase() ?? '';
    // Theme colours are not evaluated, so they take the fallback.
    return /^#[0-9a-f]{6}$/.test(color) ? color : color === '0' ? '#000000' : color === '1' ? '#ffffff' : fallback;
  }

  /** Shape coordinates to those of its parent. */
  private placement(shape: ResolvedShape, width: number, height: number): Matrix {
    const pin: Point = [this.number(shape, 'LocPinX', width / 2), this.number(shape, 'LocPinY', height / 2)];
    const flipX = this.cell(shape, 'FlipX') === '1' ? -1 : 1;
    const flipY = this.cell(shape, 'FlipY') === '1' ? -1 : 1;
    return multiply(
      [flipX, 0, 0, flipY, -pin[0] * flipX, -pin[1] * flipY],
      turnTo([this.number(shape, 'PinX', 0), this.number(shape, 'PinY', 0)], this.number(shape, 'Angle', 0)),
    );
  }

  /** Draws the shapes of a page. */
  page(content: Element, matrix: Matrix): void {
    this.members(this.sheet(content), null, matrix, 0);
  }

  private members(sheet: Sheet, source: ReadonlyMap<string, Element> | null, matrix: Matrix, depth: number): void {
    if (depth >= MAX_DEPTH) throw new BinaryFormatError('Visio shapes are nested too deeply.');
    for (const element of sheet.members ?? []) this.shape(element, source, matrix, depth);
  }

  private shape(element: Element, source: ReadonlyMap<string, Element> | null, parent: Matrix, depth: number): void {
    this.shapes.spend();
    const shape = this.resolve(element, source);
    if (shape.own.deleted) return;
    const width = this.number(shape, 'Width', 0);
    const height = this.number(shape, 'Height', 0);
    const matrix = multiply(this.placement(shape, width, height), parent);
    this.geometry(shape, width, height, matrix);
    const owner = shape.own.members ? shape.own : shape.master;
    if (owner) this.members(owner, shape.source, matrix, depth + 1);
    this.text(shape, width, height, matrix);
  }

  private geometry(shape: ResolvedShape, width: number, height: number, matrix: Matrix): void {
    // Hidden and unrelated sections are walked too, so they are charged before the walk.
    this.reads.spend((shape.master?.sections.size ?? 0) + shape.own.sections.size);
    const names = new Set([...shape.master?.sections.keys() ?? [], ...shape.own.sections.keys()]);
    for (const name of names) {
      if (!name.startsWith('Geometry:')) continue;
      const own = shape.own.sections.get(name);
      const base = shape.master?.sections.get(name);
      if (own?.deleted) continue;
      const flag = (cell: string): boolean => (own?.cells.get(cell) ?? base?.cells.get(cell)) === '1';
      if (flag('NoShow')) continue;
      const path = this.outline(own, base, width, height, matrix);
      const fillPattern = this.styled(shape, 'FillPattern', 'FillStyle') ?? '1';
      const linePattern = this.styled(shape, 'LinePattern', 'LineStyle') ?? '1';
      const weight = Number.parseFloat(this.styled(shape, 'LineWeight', 'LineStyle') ?? '');
      this.drawing.draw(path, {
        // Visio never fills an open outline.
        fill: !path.closed || flag('NoFill') || fillPattern === '0'
          ? null
          : this.color(this.styled(shape, 'FillForegnd', 'FillStyle'), '#ffffff'),
        evenOdd: true,
        stroke: flag('NoLine') || linePattern === '0'
          ? null
          : this.color(this.styled(shape, 'LineColor', 'LineStyle'), '#000000'),
        // Line weights and letter sizes are paper measures: the drawing scale leaves them alone.
        strokeWidth: (weight >= 0 && weight < 10 ? weight : 0.01) * PIXELS_PER_INCH,
        dashed: Number(linePattern) > 1,
      });
    }
  }

  /** One geometry section as a path; own rows and cells replace the master's by index and name. */
  private outline(own: Section | undefined, base: Section | undefined, width: number, height: number, matrix: Matrix): VectorPath {
    const path = this.drawing.path();
    const indexes = [...new Set([...base?.rows.keys() ?? [], ...own?.rows.keys() ?? []])]
      .sort((left, right) => Number(left) - Number(right));
    let start: Point | null = null;
    let current: Point = [0, 0];
    for (const index of indexes) {
      this.rows.spend();
      const row = own?.rows.get(index);
      const inherited = base?.rows.get(index);
      if (row?.deleted) continue;
      const type = row?.type || inherited?.type || '';
      const value = (name: string): number => {
        const read = Number.parseFloat(row?.cells.get(name) ?? inherited?.cells.get(name) ?? '');
        return Number.isFinite(read) ? read : 0;
      };
      const relative = type.startsWith('Rel');
      const at = (x: string, y: string): Point => relative ? [value(x) * width, value(y) * height] : [value(x), value(y)];
      const to = at('X', 'Y');
      switch (type) {
        case 'MoveTo':
        case 'RelMoveTo':
          this.closeIfJoined(path, start, current);
          path.move(mapPoint(matrix, to));
          start = to;
          break;
        case 'ArcTo': {
          const chord: Point = [to[0] - current[0], to[1] - current[1]];
          const length = Math.hypot(chord[0], chord[1]) || 1;
          const bow = value('A');
          // A positive bow turns counterclockwise, so the arc bulges to the right of its chord.
          arcThrough(path, matrix, [current, [
            (current[0] + to[0]) / 2 + bow * chord[1] / length,
            (current[1] + to[1]) / 2 - bow * chord[0] / length,
          ], to]);
          break;
        }
        case 'EllipticalArcTo':
        case 'RelEllipticalArcTo':
          arcThrough(path, matrix, [current, at('A', 'B'), to], value('C'), value('D'));
          break;
        case 'RelCubBezTo':
          path.curve(mapPoint(matrix, at('A', 'B')), mapPoint(matrix, at('C', 'D')), mapPoint(matrix, to));
          break;
        case 'RelQuadBezTo': {
          const control = at('A', 'B');
          const toward = (end: Point): Point =>
            [end[0] + (control[0] - end[0]) * 2 / 3, end[1] + (control[1] - end[1]) * 2 / 3];
          path.curve(mapPoint(matrix, toward(current)), mapPoint(matrix, toward(to)), mapPoint(matrix, to));
          break;
        }
        case 'Ellipse': {
          const [major, minor] = [at('A', 'B'), at('C', 'D')];
          const place = ([x, y]: Point): Point => mapPoint(matrix, [
            to[0] + x * (major[0] - to[0]) + y * (minor[0] - to[0]),
            to[1] + x * (major[1] - to[1]) + y * (minor[1] - to[1]),
          ]);
          path.move(place([1, 0]));
          appendArc(path, place, 0, 2 * Math.PI);
          path.close();
          start = null;
          break;
        }
        case 'NURBSTo': {
          const formula = row?.cells.get('E') ?? inherited?.cells.get('E') ?? '';
          for (const point of this.spline(formula, current, to, value, width, height)) path.line(mapPoint(matrix, point));
          path.line(mapPoint(matrix, to));
          break;
        }
        case 'InfiniteLine':
        case '':
          continue;
        default:
          // Lines, and the end points of polylines and of splines in the older row types.
          path.line(mapPoint(matrix, to));
      }
      current = to;
    }
    this.closeIfJoined(path, start, current);
    return path;
  }

  /** The curve of a `NURBS(last knot, degree, x unit, y unit, x, y, knot, weight, ...)` cell; empty when unreadable. */
  private spline(formula: string, from: Point, to: Point, value: (name: string) => number, width: number, height: number): Point[] {
    // Every use of a master reads its formulas again.
    this.reads.spend(formula.length);
    const list = /^\s*NURBS\(([^()]*)\)\s*$/i.exec(formula)?.[1]?.split(',').map(Number);
    if (!list || list.length % 4 !== 0 || !list.every(Number.isFinite)) return [];
    const [lastKnot, degree, unitX, unitY] = list as [number, number, number, number];
    const controls: [number, number, number][] = [[...from, value('D')]];
    const knots = [value('C')];
    for (let index = 4; index < list.length; index += 4) {
      // Unit 0 measures in fractions of the shape.
      controls.push([list[index]! * (unitX === 0 ? width : 1), list[index + 1]! * (unitY === 0 ? height : 1), list[index + 3]!]);
      knots.push(list[index + 2]!);
    }
    controls.push([...to, value('B')]);
    knots.push(value('A'));
    if (!Number.isInteger(degree) || degree < 1 || degree > MAX_CURVE_DEGREE || controls.length <= degree) return [];
    while (knots.length < controls.length + degree + 1) knots.push(lastKnot);
    this.reads.spend(controls.length * CURVE_STEPS * degree * degree);
    return splinePoints(controls, knots, degree);
  }

  private closeIfJoined(path: VectorPath, start: Point | null, current: Point): void {
    if (start && Math.hypot(start[0] - current[0], start[1] - current[1]) < 1e-6) path.close();
  }

  private text(shape: ResolvedShape, width: number, height: number, matrix: Matrix): void {
    const content = shape.own.text ?? shape.master?.text;
    if (!content || this.cell(shape, 'HideText') === '1') return;
    // Blank text and empty lines draw nothing, but every use of a master's text still walks them.
    this.textWork.spend(content.length);
    const lines = textLines(content);
    if (lines.length === 0) return;
    // The first character and paragraph rows format the whole text.
    const first = (section: string, name: string): string | undefined => {
      const key = `${section}:0`;
      return shape.own.sections.get(key)?.rows.get('0')?.cells.get(name)
        ?? shape.master?.sections.get(key)?.rows.get('0')?.cells.get(name);
    };
    const parsed = Number.parseFloat(first('Character', 'Size') ?? '');
    const size = parsed > 0 && parsed < 10 ? parsed : 1 / 9;
    const style = Number.parseInt(first('Character', 'Style') ?? '0', 10);
    const boxWidth = Math.abs(this.number(shape, 'TxtWidth', width));
    const boxHeight = Math.abs(this.number(shape, 'TxtHeight', height));
    const pin: Point = [this.number(shape, 'TxtPinX', width / 2), this.number(shape, 'TxtPinY', height / 2)];
    // Text can be turned inside its shape; the center is measured from the local pin.
    const placed = multiply(turnTo(pin, this.number(shape, 'TxtAngle', 0)), matrix);
    const center: Point = [
      boxWidth / 2 - this.number(shape, 'TxtLocPinX', boxWidth / 2),
      boxHeight / 2 - this.number(shape, 'TxtLocPinY', boxHeight / 2),
    ];
    const align = first('Paragraph', 'HorzAlign');
    const [anchor, offset] = align === '0'
      ? ['start', -boxWidth / 2] as const
      : align === '2' ? ['end', boxWidth / 2] as const : ['middle', 0] as const;
    // Connectors have no width to wrap to.
    const paperWidth = boxWidth * matrixScale(matrix) / PIXELS_PER_INCH;
    const columns = paperWidth > size ? Math.max(4, Math.floor(paperWidth / (size * 0.5))) : Infinity;
    const wrapped = wrap(lines, columns);
    // Letters stay upright: only the turn of the text axis carries over, never a mirroring.
    let angle = Math.atan2(placed[1], placed[0]) * 180 / Math.PI;
    if (placed[0] * placed[3] - placed[1] * placed[2] > 0) angle += 180;
    // Text sits in the middle of its box unless it is aligned to the top (0) or the bottom (2).
    const vertical = this.styled(shape, 'VerticalAlign', 'TextStyle');
    const [edge, firstLine] = vertical === '0'
      ? [boxHeight / 2, 0.95] as const
      : vertical === '2'
        ? [-boxHeight / 2, -0.25 - (wrapped.length - 1) * 1.2] as const
        : [0, 0.35 - (wrapped.length - 1) * 0.6] as const;
    const at = mapPoint(placed, [center[0] + offset, center[1] + edge]);
    wrapped.forEach((line, index) => {
      this.drawing.text(line, at, {
        size: size * PIXELS_PER_INCH,
        color: this.color(first('Character', 'Color'), '#000000'),
        bold: (style & 1) !== 0,
        italic: (style & 2) !== 0,
        underline: (style & 4) !== 0,
        anchor,
        angle: Math.abs(angle) < 0.01 ? 0 : angle,
        shift: (index * 1.2 + firstLine) * size * PIXELS_PER_INCH,
      });
    });
  }
}

class VisioPackage {
  private readonly reader: ZipPartReader;
  private readonly parser: DOMParser | null;

  constructor(
    source: ArrayBuffer,
    document: Document,
    signal: AbortSignal | undefined,
    verifiedEntries: readonly VerifiedZipEntry[] | undefined,
  ) {
    const parser = document.defaultView?.DOMParser ?? globalThis.DOMParser;
    this.parser = typeof parser === 'function' ? new parser() : null;
    this.reader = new ZipPartReader(source, {
      description: 'Visio',
      maxEntries: MAX_ENTRIES,
      maxUncompressedBytes: MAX_EXPANDED_BYTES,
      maxPartBytes: MAX_PART_BYTES,
      maxTotalBytes: MAX_READ_BYTES,
      signal,
      verifiedEntries,
      throwOnLimit: true,
    });
  }

  async read(names: readonly string[]): Promise<Map<string, Document>> {
    const parts = await this.reader.read(new Set(names));
    const documents = new Map<string, Document>();
    for (const [name, bytes] of parts) {
      const document = parseXml(bytes, this.parser);
      if (document) documents.set(name, document);
    }
    return documents;
  }

  /** The parts that `owner`'s relationships of one kind point to, by relationship id. */
  targets(relationships: readonly OoxmlRelationship[], owner: string, kind: string): Map<string, string> {
    return new Map(relationships
      .filter((relationship) => !relationship.external && relationship.type.endsWith(`/${kind}`))
      .map((relationship) => [relationship.id, resolveTarget(directoryOf(owner), relationship.target)]));
  }
}

/** The paper size, and the scale from drawing units (a room measured in feet) to paper. */
function pageSize(sheet: Element | undefined): { width: number; height: number; scale: number } {
  const cells = sheet && readCells(sheet);
  const ratio = Number.parseFloat(cells?.get('PageScale') ?? '') / Number.parseFloat(cells?.get('DrawingScale') ?? '');
  const scale = ratio >= 1e-6 && ratio <= 1e6 ? ratio : 1;
  const size = (name: string, fallback: number): number => {
    const value = Number.parseFloat(cells?.get(name) ?? '') * scale;
    return value > 0 && value <= MAX_PAGE_INCHES ? value : fallback;
  };
  return { width: size('PageWidth', 8.5), height: size('PageHeight', 11), scale };
}

/**
 * Draws a Visio 2013 or later drawing (`.vsdx`, `.vsdm`) as one SVG with its pages stacked: shapes with
 * lines, arcs, splines and ellipses, their colours and line weights, master shapes, groups, background
 * pages and text. Theme colours, embedded pictures, gradients, shadows, arrowheads, rounded corners
 * and layers are left out.
 */
export async function parseVsdx(source: ArrayBuffer, document: Document, signal?: AbortSignal): Promise<SVGSVGElement> {
  const guardOptions = {
    description: 'Visio',
    maxEntries: MAX_ENTRIES,
    maxUncompressedBytes: MAX_EXPANDED_BYTES,
    signal,
  };
  const verifiedEntries = verifyZipEntries(source, guardOptions) ?? undefined;
  await assertOoxmlPartsWithinLimits(source, {
    guardOptions: { ...guardOptions, verifiedEntries },
    partName: /\.(?:xml|rels)$/i,
    isPartType: (type) => XML_PART_TYPE.test(type),
    maxNodes: MAX_XML_NODES,
  });
  const archive = new VisioPackage(source, document, signal, verifiedEntries);
  const packageParts = await archive.read([PACKAGE_RELATIONSHIPS]);
  const roots = archive.targets(relationshipsIn(packageParts.get(PACKAGE_RELATIONSHIPS) ?? null), '', 'document');
  const documentPart = roots.values().next().value ?? DOCUMENT_PART;
  const documentRelationships = relationshipsPathOf(documentPart);
  const main = await archive.read([documentPart, documentRelationships]);
  const relations = relationshipsIn(main.get(documentRelationships) ?? null);
  const pagesPart = archive.targets(relations, documentPart, 'pages').values().next().value;
  const mastersPart = archive.targets(relations, documentPart, 'masters').values().next().value;
  if (!main.has(documentPart) || !pagesPart) throw new BinaryFormatError('The archive holds no Visio drawing.');

  const indexNames = [pagesPart, relationshipsPathOf(pagesPart)];
  if (mastersPart) indexNames.push(mastersPart, relationshipsPathOf(mastersPart));
  const indexes = await archive.read(indexNames);
  const pageTargets = archive.targets(relationshipsIn(indexes.get(relationshipsPathOf(pagesPart)) ?? null), pagesPart, 'page');
  const masterTargets = mastersPart
    ? archive.targets(relationshipsIn(indexes.get(relationshipsPathOf(mastersPart)) ?? null), mastersPart, 'master')
    : new Map<string, string>();
  const contents = await archive.read([...pageTargets.values(), ...masterTargets.values()]);

  const pageRoot = indexes.get(pagesPart)?.documentElement;
  const pageElements = pageRoot ? childrenOf(pageRoot, 'Page') : [];
  new BinaryWorkBudget(MAX_PAGES, 'The Visio drawing contains too many pages.').spend(pageElements.length);
  const pages = pageElements.map((element): PageSource => {
    const content = contents.get(pageTargets.get(relationshipId(element)) ?? '')?.documentElement;
    // A page dropped for its size or damage must not look like an empty one.
    if (!content) throw new BinaryFormatError('A Visio page is missing or cannot be read.');
    return {
      id: element.getAttribute('ID') ?? '',
      background: element.getAttribute('Background') === '1',
      backPage: element.getAttribute('BackPage'),
      ...pageSize(childrenOf(element, 'PageSheet')[0]),
      content,
    };
  });

  const masterRoot = mastersPart && indexes.get(mastersPart)?.documentElement;
  const masters = new Map<string, ReadonlyMap<string, Element>>();
  /** Masters can share a part, which is then listed once. */
  const listed = new Map<Element, ReadonlyMap<string, Element>>();
  for (const element of masterRoot ? childrenOf(masterRoot, 'Master') : []) {
    const content = contents.get(masterTargets.get(relationshipId(element)) ?? '')?.documentElement;
    if (!content) continue;
    let shapes = listed.get(content);
    if (!shapes) {
      shapes = new Map(Array.from(content.getElementsByTagNameNS('*', 'Shape'), (shape) => [shape.getAttribute('ID') ?? '', shape]));
      listed.set(content, shapes);
    }
    masters.set(element.getAttribute('ID') ?? '', shapes);
  }
  const styles = new Map<string, Element>();
  for (const style of main.get(documentPart)!.getElementsByTagNameNS('*', 'StyleSheet')) {
    styles.set(style.getAttribute('ID') ?? '', style);
  }

  const byId = new Map(pages.map((page) => [page.id, page]));
  const visible = pages.filter((page) => !page.background);
  if (visible.length === 0) throw new BinaryFormatError('The Visio drawing has no pages.');
  const renderer = new VisioRenderer(document, styles, masters);
  let top = 0;
  let widest = 0;
  for (const page of visible) {
    // Backgrounds can have backgrounds; a page met twice ends the chain.
    const layers = new Set<PageSource>();
    for (let layer: PageSource | undefined = page; layer && !layers.has(layer);) {
      layers.add(layer);
      layer = layer.backPage === null ? undefined : byId.get(layer.backPage);
    }
    for (const layer of [...layers].reverse()) {
      // Pages measure upwards from their lower left corner.
      renderer.page(layer.content, [
        PIXELS_PER_INCH * layer.scale, 0, 0, -PIXELS_PER_INCH * layer.scale, 0, top + page.height * PIXELS_PER_INCH,
      ]);
    }
    top += page.height * PIXELS_PER_INCH + PAGE_GAP;
    widest = Math.max(widest, page.width * PIXELS_PER_INCH);
  }
  return renderer.drawing.finish(0, 0, widest, top - PAGE_GAP);
}
