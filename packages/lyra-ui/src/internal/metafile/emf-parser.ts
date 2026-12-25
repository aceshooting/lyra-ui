import { BinaryFormatError, BinaryReader } from '../binary-reader.js';
import {
  brushObject,
  colorAt,
  fontObject,
  MetafileCanvas,
  patternObject,
  penObject,
  STOCK_OBJECTS,
  type MetafileObject,
} from './metafile-canvas.js';
import { drawEmfPlusImages } from './emf-plus.js';
import { MetafileBudget } from './metafile-budget.js';
import { decodeFontText, symbolText } from './metafile-text.js';
import { IDENTITY_MATRIX, multiply, type Matrix, type Point } from './vector-drawing.js';

const END_OF_FILE = 14;
const STOCK_FLAG = 0x80000000;
const COMMENT = 70;
const EMF_PLUS_COMMENT = 0x2b464d45;
const wideText = new TextDecoder('utf-16le', { ignoreBOM: true });

/** The bit that lets a pen scale; without it the pen is one pixel wide. */
const PEN_GEOMETRIC = 0x10000;

const TEXT_OPAQUE = 0x2;
const TEXT_GLYPHS = 0x10;
const TEXT_VERTICAL_ADVANCES = 0x2000;

/** Gradient, region-painting, masked bitmap and similar records that would have drawn something. */
const UNSUPPORTED_DRAWING = new Set([
  15, 41, 53, 56, 71, 72, 73, 74, 78, 79, 92, 96, 97, 108, 118,
]);

function points(canvas: MetafileCanvas, record: BinaryReader, offset: number, count: number, wide: boolean): Point[] {
  const size = wide ? 8 : 4;
  // The whole array must fit before anything is allocated for it.
  if (!record.has(offset, count * size)) throw new BinaryFormatError('A metafile point list is truncated.');
  canvas.points.spend(count + 1);
  return Array.from({ length: count }, (_value, index): Point => {
    const at = offset + index * size;
    return wide ? [record.i32(at), record.i32(at + 4)] : [record.i16(at), record.i16(at + 2)];
  });
}

function point(record: BinaryReader, offset: number): Point {
  return [record.i32(offset), record.i32(offset + 4)];
}

function matrixAt(record: BinaryReader, offset: number): Matrix {
  const value = (index: number): number => {
    const read = record.f32(offset + index * 4);
    if (!Number.isFinite(read)) throw new BinaryFormatError('A metafile transform is invalid.');
    return read;
  };
  return [value(0), value(1), value(2), value(3), value(4), value(5)];
}

/** The point-list records: a bounding box, a count and points of either width. */
function drawPoints(canvas: MetafileCanvas, record: BinaryReader, type: number): void {
  const wide = type <= 8;
  // The 16-bit records repeat the order of the 32-bit ones.
  const kind = wide ? type : type - 83;
  if (kind === 7 || kind === 8) {
    const figures = record.u32(24);
    const start = 32 + figures * 4;
    if (!record.has(32, figures * 4)) throw new BinaryFormatError('A metafile figure list is truncated.');
    let offset = start;
    canvas.polygons(Array.from({ length: figures }, (_value, index) => {
      const count = record.u32(32 + index * 4);
      const figure = points(canvas, record, offset, count, wide);
      offset += count * (wide ? 8 : 4);
      return figure;
    }), kind === 8);
    return;
  }
  const list = points(canvas, record, 28, record.u32(24), wide);
  switch (kind) {
    case 2: canvas.bezier(list, false); break;
    case 3: canvas.polygons([list], true); break;
    case 4: canvas.polyline(list); break;
    case 5: canvas.bezier(list, true); break;
    default: canvas.polylineTo(list);
  }
}

function drawText(canvas: MetafileCanvas, record: BinaryReader, wide: boolean): void {
  const count = record.u32(44);
  const options = record.u32(52);
  const start = record.u32(48);
  // The rectangle is optional; text that starts inside its place shows that it was left out.
  const boxed = start === 0 || start >= 76;
  const background = boxed && options & TEXT_OPAQUE
    ? [record.i32(56), record.i32(60), record.i32(64), record.i32(68)] as const
    : null;
  const bytes = record.slice(start, count * (wide ? 2 : 1));
  if (options & TEXT_GLYPHS) {
    canvas.skipped += 1;
    canvas.text('', point(record, 36), [], background);
    return;
  }
  canvas.textCharacters.spend(count);
  const { encoding } = canvas.state.font;
  const wideContent = wide ? wideText.decode(bytes) : '';
  const content = !wide
    ? decodeFontText(encoding, bytes)
    : encoding === 'symbol' ? symbolText(wideContent) : wideContent;
  const advances = record.u32(boxed ? 72 : 56);
  const spacing = advances > 0 && !(options & TEXT_VERTICAL_ADVANCES) && record.has(advances, count * 4)
    ? Array.from({ length: count }, (_value, index) => record.u32(advances + index * 4))
    : [];
  canvas.text(content, point(record, 36), spacing, background);
}

/** The bitmap records: 76 and 77 copy, 80 and 81 bring their own pixels, 114 blends, 116 leaves out a colour. */
function drawBitmap(canvas: MetafileCanvas, record: BinaryReader, type: number): void {
  if (type === 80 || type === 81) {
    const [fromX, fromY, fromWidth, fromHeight] = [record.i32(32), record.i32(36), record.i32(40), record.i32(44)];
    const [x, y] = point(record, 24);
    const shared = { header: record.u32(48), bits: record.u32(56), bitsLength: record.u32(60), paletteIndexes: record.u32(64) === 1 };
    if (type === 81) {
      canvas.bitmap(record, {
        at: shared, operation: record.u32(68), to: [x, y, record.i32(72), record.i32(76)],
        from: [fromX, fromY, fromWidth, fromHeight], fromBottom: true,
      });
      return;
    }
    // A strip of rows counted from the start of the source box, which is the bottom of the picture.
    const [first, rows] = [record.u32(68), record.u32(72)];
    canvas.bitmap(record, {
      at: { ...shared, rows }, operation: 0xcc0020, unscaled: true, fromBottom: true,
      to: [x, y, fromWidth, fromHeight], from: [fromX, fromY - first, fromWidth, fromHeight],
    });
    return;
  }
  const [x, y, width, height] = [record.i32(24), record.i32(28), record.i32(32), record.i32(36)];
  // Without pixels a copy only paints its box.
  if (!record.has(84, 16) || record.u32(88) === 0) {
    canvas.patternBlock(record.u32(40) & 0xffffff, x, y, width, height);
    return;
  }
  const [fromX, fromY] = point(record, 44);
  canvas.bitmap(record, {
    at: { header: record.u32(84), bits: record.u32(92), bitsLength: record.u32(96), paletteIndexes: record.u32(80) === 1 },
    operation: type > 77 ? 0xcc0020 : record.u32(40),
    to: [x, y, width, height],
    from: [fromX, fromY, ...(type === 76 ? [width, height] as const : point(record, 100))],
    ...(type === 114 ? { opacity: record.u8(42) / 255, alpha: record.u8(43) === 1 } : {}),
    ...(type === 116 ? { transparent: colorAt(record, 40) } : {}),
  });
}

function createObject(canvas: MetafileCanvas, record: BinaryReader, type: number): MetafileObject {
  switch (type) {
    case 38: return penObject(record.u32(12), record.i32(16), colorAt(record, 24));
    case 39: return brushObject(record.u32(12), colorAt(record, 16));
    case 95: return penObject(record.u32(28), record.u32(28) & PEN_GEOMETRIC ? record.u32(32) : 0, colorAt(record, 40));
    case 82: {
      const face = wideText.decode(record.slice(40, 64)).split('\0', 1)[0]!;
      return fontObject({
        height: record.i32(12), escapement: record.i32(20), weight: record.i32(28),
        italic: record.u8(32) !== 0, underline: record.u8(33) !== 0, charset: record.u8(35), face,
      });
    }
    case 93:
    case 94: return patternObject(record, {
      header: record.u32(16), bits: record.u32(24), bitsLength: record.u32(28), paletteIndexes: record.u32(12) === 1,
    }, canvas.budget, type === 93);
    default: return { kind: 'other' };
  }
}

/**
 * Draws an Enhanced Metafile as SVG: lines, curves, polygons, ellipses, arcs, paths and text with
 * pens, brushes and fonts, and bitmaps with the usual raster operations. Gradients, clipping and other
 * raster operations are left out. EMF+ records only count when there are no plain ones, and then only
 * their bitmaps. `budget` is shared by all metafiles of a document.
 */
export function parseEmf(bytes: Uint8Array, document: Document, budget = new MetafileBudget()): SVGSVGElement {
  const file = new BinaryReader(bytes);
  const headerSize = file.u32(4);
  if (file.u32(0) !== 1 || headerSize < 88) throw new BinaryFormatError('The metafile header is malformed.');
  const device = point(file, 72);
  const millimetres = point(file, 80);
  const scale = (axis: 0 | 1): number => device[axis] > 0 && millimetres[axis] > 0 ? device[axis] / millimetres[axis] : 96 / 25.4;
  const pixels: Point = [scale(0), scale(1)];
  const canvas = new MetafileCanvas(document, pixels, budget);
  const { state } = canvas;
  const objects = new Map<number, MetafileObject>();
  const handles = file.u16(56);
  /** EMF+ records, which most files repeat as plain ones. */
  const plus: Uint8Array[] = [];

  let offset = headerSize;
  let ended = false;
  while (!ended) {
    canvas.step();
    const type = file.u32(offset);
    const size = file.u32(offset + 4);
    // The minimum size also proves that every step moves forward.
    if (size < 8 || size % 4 !== 0) throw new BinaryFormatError('A metafile record has an invalid length.');
    const record = file.sub(offset, size);
    offset += size;
    switch (type) {
      case END_OF_FILE: ended = true; break;
      case 2: case 3: case 4: case 5: case 6: case 7: case 8:
      case 85: case 86: case 87: case 88: case 89: case 90: case 91:
        drawPoints(canvas, record, type);
        break;
      case 9: state.windowExtent = point(record, 8); break;
      case 10: state.windowOrigin = point(record, 8); break;
      case 11: state.viewportExtent = point(record, 8); break;
      case 12: state.viewportOrigin = point(record, 8); break;
      case 17: state.mapMode = record.u32(8); break;
      case 19: state.winding = record.u32(8) === 2; break;
      case 22: state.textAlign = record.u32(8); break;
      case 24: state.textColor = colorAt(record, 8); break;
      case 25: state.backgroundColor = colorAt(record, 8); break;
      case 27: canvas.moveTo(point(record, 8)); break;
      case 33: canvas.save(); break;
      case 34: canvas.restore(record.i32(8)); break;
      case 35: state.world = matrixAt(record, 8); break;
      case 36: {
        const mode = record.u32(32);
        if (mode === 1) state.world = IDENTITY_MATRIX;
        else if (mode === 2) state.world = multiply(matrixAt(record, 8), state.world);
        else if (mode === 3) state.world = multiply(state.world, matrixAt(record, 8));
        else if (mode === 4) state.world = matrixAt(record, 8);
        break;
      }
      case 37: {
        const handle = record.u32(8);
        canvas.select(handle >= STOCK_FLAG ? STOCK_OBJECTS[handle - STOCK_FLAG] : objects.get(handle));
        break;
      }
      case 38: case 39: case 49: case 82: case 93: case 94: case 95: {
        const handle = record.u32(8);
        if (handle === 0 || handle >= Math.max(handles, 1)) throw new BinaryFormatError('A metafile object has an invalid handle.');
        objects.set(handle, createObject(canvas, record, type));
        break;
      }
      case 40: objects.delete(record.u32(8)); break;
      case 42: canvas.ellipse(record.i32(8), record.i32(12), record.i32(16), record.i32(20)); break;
      case 43: canvas.rectangle(record.i32(8), record.i32(12), record.i32(16), record.i32(20)); break;
      case 44:
        canvas.roundRectangle(
          record.i32(8), record.i32(12), record.i32(16), record.i32(20), record.i32(24), record.i32(28),
        );
        break;
      case 45: case 46: case 47: case 55:
        canvas.arc(
          record.i32(8), record.i32(12), record.i32(16), record.i32(20), [point(record, 24), point(record, 32)],
          type === 45 ? 'arc' : type === 46 ? 'chord' : type === 47 ? 'pie' : 'arc-to',
        );
        break;
      case 54: canvas.lineTo(point(record, 8)); break;
      case 57: state.clockwise = record.u32(8) === 2; break;
      case 59: canvas.beginPath(); break;
      case 60: canvas.endPath(); break;
      case 61: canvas.closeFigure(); break;
      case 62: canvas.paintPath(true, false); break;
      case 63: canvas.paintPath(true, true); break;
      case 64: canvas.paintPath(false, true); break;
      case 68: canvas.abortPath(); break;
      case 83: case 84: drawText(canvas, record, type === 84); break;
      case 76: case 77: case 80: case 81: case 114: case 116: drawBitmap(canvas, record, type); break;
      case COMMENT:
        // A file with only EMF+ drawing must not pass for a blank picture.
        if (record.has(12, 4) && record.u32(12) === EMF_PLUS_COMMENT) {
          canvas.skipped += 1;
          plus.push(record.slice(16, Math.min(record.length - 16, Math.max(0, record.u32(8) - 4))));
        }
        break;
      default:
        if (UNSUPPORTED_DRAWING.has(type)) canvas.skipped += 1;
    }
  }

  // The frame is the picture's extent in hundredths of a millimetre; the bounds are what it covers.
  const box = (at: number, unit: Point): readonly [number, number, number, number] => {
    const [left, top, right, bottom] = [file.i32(at), file.i32(at + 4), file.i32(at + 8), file.i32(at + 12)];
    return [left * unit[0], top * unit[1], (right - left) * unit[0], (bottom - top) * unit[1]];
  };
  let [x, y, width, height] = box(24, [pixels[0] / 100, pixels[1] / 100]);
  if (!(width > 0 && height > 0)) [x, y, width, height] = box(8, [1, 1]);
  const naturalWidth = width / pixels[0] * 96 / 25.4;
  const covered = canvas.drawing.shapeCount === 0 && plus.length > 0 ? drawEmfPlusImages(plus, canvas) : null;
  return canvas.finish(...(covered ?? [x, y, width, height] as const), naturalWidth);
}
