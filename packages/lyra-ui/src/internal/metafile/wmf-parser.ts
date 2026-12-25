import { BinaryFormatError, BinaryReader } from '../binary-reader.js';
import { LyraResourceLimitError } from '../resource-loader.js';
import {
  brushObject,
  colorAt,
  fontObject,
  MetafileCanvas,
  patternObject,
  penObject,
  type MetafileObject,
} from './metafile-canvas.js';
import { MetafileBudget } from './metafile-budget.js';
import { characterAdvances, decodeFontText } from './metafile-text.js';
import type { Point } from './vector-drawing.js';

const PLACEABLE_KEY = 0x9ac6cdd7;
const PLACEABLE_BYTES = 22;
/** Live objects; finding a free slot is a scan, so this also bounds the work. */
const MAX_OBJECTS = 4_096;
const byteText = new TextDecoder('windows-1252');

/** Device-dependent bitmap, fill and region records that would have drawn something. */
const UNSUPPORTED_DRAWING = new Set([0x0922, 0x0b23, 0x0419, 0x0548, 0x0228, 0x012a, 0x012b, 0x0429, 0x041f]);

/** Parameters are 16-bit and stored last to first, so most points read y, then x. */
function reversedPoint(record: BinaryReader, offset: number): Point {
  return [record.i16(offset + 2), record.i16(offset)];
}

function points(canvas: MetafileCanvas, record: BinaryReader, offset: number, count: number): Point[] {
  if (!record.has(offset, count * 4)) throw new BinaryFormatError('A metafile point list is truncated.');
  canvas.points.spend(count + 1);
  return Array.from({ length: count }, (_value, index): Point =>
    [record.i16(offset + index * 4), record.i16(offset + index * 4 + 2)]);
}

function drawExtendedText(canvas: MetafileCanvas, record: BinaryReader): void {
  const count = record.u16(10);
  const options = record.u16(12);
  // A rectangle is only stored for clipped or opaque text.
  const boxed = (options & 0x6) !== 0;
  const start = boxed ? 22 : 14;
  const box = boxed ? [record.i16(14), record.i16(16), record.i16(18), record.i16(20)] as const : null;
  const bytes = record.slice(start, count);
  canvas.textCharacters.spend(count);
  const advances = start + count + (count & 1);
  const spacing = record.has(advances, count * 2)
    ? Array.from({ length: count }, (_value, index) => record.i16(advances + index * 2))
    : [];
  const { encoding } = canvas.state.font;
  canvas.text(decodeFontText(encoding, bytes), reversedPoint(record, 6), characterAdvances(encoding, bytes, spacing), options & 0x2 ? box : null);
}

/** The bitmap records; boxes are stored height first. */
function drawBitmap(canvas: MetafileCanvas, record: BinaryReader, type: number): void {
  const size = (offset: number): [number, number] => [record.i16(offset + 2), record.i16(offset)];
  if (type === 0x0d33) {
    const [rows, first] = [record.u16(8), record.u16(10)];
    const [fromX, fromY] = size(12);
    const box = size(16);
    canvas.bitmap(record, {
      at: { header: 24, bits: null, rows, paletteIndexes: record.u16(6) === 1 }, operation: 0xcc0020, unscaled: true, fromBottom: true,
      to: [...size(20), ...box], from: [fromX, fromY - first, ...box],
    });
    return;
  }
  const operation = record.u32(6);
  if (type === 0x0f43) {
    canvas.bitmap(record, {
      at: { header: 28, bits: null, paletteIndexes: record.u16(10) === 1 }, operation, fromBottom: true,
      to: [...size(24), ...size(20)], from: [...size(16), ...size(12)],
    });
    return;
  }
  const stretched = type === 0x0b41;
  const bare = record.length === ((type >> 8) + 3) * 2;
  // Without a bitmap, an unused word precedes the target box.
  const target = (stretched ? 18 : 14) + (bare ? 2 : 0);
  const [[width, height], [x, y]] = [size(target), size(target + 4)];
  if (bare) canvas.patternBlock(operation & 0xffffff, x, y, width, height);
  else {
    canvas.bitmap(record, {
      at: { header: target + 8, bits: null }, operation, to: [x, y, width, height],
      from: stretched ? [...size(14), ...size(10)] : [...size(10), width, height],
    });
  }
}

function createObject(canvas: MetafileCanvas, record: BinaryReader, type: number): MetafileObject {
  switch (type) {
    case 0x02fa: return penObject(record.u16(6), record.i16(8), colorAt(record, 12));
    case 0x02fc: return brushObject(record.u16(6), colorAt(record, 8));
    case 0x02fb: {
      const face = byteText.decode(record.slice(24, Math.min(32, record.length - 24))).split('\0', 1)[0]!;
      return fontObject({
        height: record.i16(6), escapement: record.i16(10), weight: record.i16(14),
        italic: record.u8(16) !== 0, underline: record.u8(17) !== 0, charset: record.u8(19), face,
      });
    }
    case 0x01f9: return brushObject(3, '#c0c0c0');
    // Style 3 is a pattern without colours of its own.
    case 0x0142:
      return patternObject(record, { header: 10, bits: null, paletteIndexes: record.u16(8) === 1 }, canvas.budget, record.u16(6) === 3);
    default: return { kind: 'other' };
  }
}

/**
 * Draws a Windows Metafile as SVG, with or without a placeable header. The same drawing records as for
 * Enhanced Metafiles are supported; device-dependent bitmaps, flood fills, regions and clipping are left out.
 */
export function parseWmf(bytes: Uint8Array, document: Document, budget = new MetafileBudget()): SVGSVGElement {
  const file = new BinaryReader(bytes);
  const placeable = file.u32(0) === PLACEABLE_KEY;
  const header = placeable ? PLACEABLE_BYTES : 0;
  if (file.u16(header + 2) !== 9) throw new BinaryFormatError('The metafile header is malformed.');
  const objectCount = file.u16(header + 10);
  const canvas = new MetafileCanvas(document, [96 / 25.4, 96 / 25.4], budget);
  const { state } = canvas;
  // Drawing units are the picture's own; a window record maps onto the declared or first window.
  state.mapMode = 8;
  let extent: Point | null = null;
  let naturalWidth: number | undefined;
  if (placeable) {
    const [left, top, right, bottom] = [file.i16(6), file.i16(8), file.i16(10), file.i16(12)];
    extent = [Math.abs(right - left), Math.abs(bottom - top)];
    state.windowOrigin = [left, top];
    state.windowExtent = [right - left, bottom - top];
    state.viewportExtent = extent;
    const inch = file.u16(14);
    if (inch > 0) {
      naturalWidth = extent[0] / inch * 96;
      canvas.hairline = Math.max(1, inch / 96);
    }
  }
  const objects: (MetafileObject | undefined)[] = [];
  /** No slot below this one is free. */
  let firstFree = 0;
  const addObject = (object: MetafileObject): void => {
    let slot = firstFree;
    while (slot < objects.length && objects[slot]) slot += 1;
    firstFree = slot + 1;
    if (slot >= MAX_OBJECTS) throw new LyraResourceLimitError('The metafile creates too many objects.');
    if (slot >= objectCount) throw new BinaryFormatError('The metafile creates more objects than it declares.');
    objects[slot] = object;
  };

  let offset = header + 18;
  while (true) {
    canvas.step();
    const size = file.u32(offset) * 2;
    const type = file.u16(offset + 4);
    // The minimum size also proves that every step moves forward.
    if (size < 6) throw new BinaryFormatError('A metafile record has an invalid length.');
    if (type === 0) break;
    const record = file.sub(offset, size);
    offset += size;
    switch (type) {
      case 0x020b: state.windowOrigin = reversedPoint(record, 6); break;
      case 0x020c: {
        const next = reversedPoint(record, 6);
        state.windowExtent = next;
        if (!extent && next[0] !== 0 && next[1] !== 0) {
          extent = [Math.abs(next[0]), Math.abs(next[1])];
          state.viewportExtent = extent;
        }
        break;
      }
      case 0x0106: state.winding = record.u16(6) === 2; break;
      case 0x012e: state.textAlign = record.u16(6); break;
      case 0x0209: state.textColor = colorAt(record, 6); break;
      case 0x0201: state.backgroundColor = colorAt(record, 6); break;
      case 0x001e: canvas.save(); break;
      case 0x0127: canvas.restore(record.i16(6)); break;
      case 0x0214: canvas.moveTo(reversedPoint(record, 6)); break;
      case 0x0213: canvas.lineTo(reversedPoint(record, 6)); break;
      case 0x0324: canvas.polygons([points(canvas, record, 8, record.u16(6))], true); break;
      case 0x0325: canvas.polyline(points(canvas, record, 8, record.u16(6))); break;
      case 0x0538: {
        const count = record.u16(6);
        let at = 8 + count * 2;
        canvas.polygons(Array.from({ length: count }, (_value, index) => {
          const length = record.u16(8 + index * 2);
          const figure = points(canvas, record, at, length);
          at += length * 4;
          return figure;
        }), true);
        break;
      }
      case 0x041b: canvas.rectangle(record.i16(12), record.i16(10), record.i16(8), record.i16(6)); break;
      case 0x0418: canvas.ellipse(record.i16(12), record.i16(10), record.i16(8), record.i16(6)); break;
      case 0x061c:
        canvas.roundRectangle(
          record.i16(16), record.i16(14), record.i16(12), record.i16(10), record.i16(8), record.i16(6),
        );
        break;
      case 0x0817: case 0x081a: case 0x0830:
        canvas.arc(
          record.i16(20), record.i16(18), record.i16(16), record.i16(14),
          [reversedPoint(record, 10), reversedPoint(record, 6)],
          type === 0x0817 ? 'arc' : type === 0x081a ? 'pie' : 'chord',
        );
        break;
      case 0x02fa: case 0x02fc: case 0x02fb: case 0x00f7: case 0x01f9: case 0x0142: case 0x06ff:
        addObject(createObject(canvas, record, type));
        break;
      case 0x012d: canvas.select(objects[record.u16(6)]); break;
      case 0x01f0: {
        const slot = record.u16(6);
        if (slot < objects.length) {
          objects[slot] = undefined;
          firstFree = Math.min(firstFree, slot);
        }
        break;
      }
      case 0x0521: {
        const count = record.u16(6);
        const textBytes = record.slice(8, count);
        canvas.textCharacters.spend(count);
        const text = decodeFontText(state.font.encoding, textBytes);
        canvas.text(text, reversedPoint(record, 8 + count + (count & 1)), [], null);
        break;
      }
      case 0x061d: canvas.patternBlock(record.u32(6) & 0xffffff, record.i16(16), record.i16(14), record.i16(12), record.i16(10)); break;
      case 0x0940: case 0x0b41: case 0x0d33: case 0x0f43: drawBitmap(canvas, record, type); break;
      case 0x0a32: drawExtendedText(canvas, record); break;
      default:
        if (UNSUPPORTED_DRAWING.has(type)) canvas.skipped += 1;
    }
  }
  if (!extent) throw new BinaryFormatError('The metafile does not declare a size.');
  return canvas.finish(0, 0, extent[0], extent[1], naturalWidth);
}
