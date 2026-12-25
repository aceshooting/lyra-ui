import { BinaryFormatError, BinaryReader } from '../binary-reader.js';
import type { RasterPicture } from '../office-art.js';
import { budgetedRasterPicture, restoreAlpha } from './dib-decoder.js';
import type { MetafileCanvas } from './metafile-canvas.js';
import { MAX_BITMAP_PIXELS, type MetafileBudget } from './metafile-budget.js';
import { encodePng } from './png-encoder.js';
import { IDENTITY_MATRIX, mapPoint, multiply, type Matrix, type Point } from './vector-drawing.js';

const OBJECT = 0x4008;
const DRAW_IMAGE = 0x401a;
const DRAW_IMAGE_POINTS = 0x401b;
const SAVE = 0x4025;
const RESTORE = 0x4026;
const SET_TRANSFORM = 0x402a;
const RESET_TRANSFORM = 0x402b;
const MULTIPLY_TRANSFORM = 0x402c;
const TRANSLATE = 0x402d;
const SCALE = 0x402e;

const CONTINUED = 0x8000;
const COMPRESSED = 0x4000;
const APPENDED = 0x2000;
const RELATIVE = 0x0800;
const IMAGE_OBJECT = 5;
const BITMAP_IMAGE = 1;
const RECORD_HEADER_BYTES = 12;
const MAX_OBJECT_BYTES = 64 * 1024 * 1024;

/** Bytes and alpha of the uncompressed pixel formats. */
const PIXEL_FORMATS: Readonly<Record<number, { readonly bytes: 3 | 4; readonly alpha: 'none' | 'straight' | 'multiplied' }>> = {
  0x21808: { bytes: 3, alpha: 'none' },
  0x22009: { bytes: 4, alpha: 'none' },
  0x26200a: { bytes: 4, alpha: 'straight' },
  0xe200b: { bytes: 4, alpha: 'multiplied' },
};

/** The bitmap of an image object: raw pixels, top row first, or a PNG or JPEG file. */
function readImage(object: BinaryReader, budget: MetafileBudget): RasterPicture | null {
  if (!object.has(0, 28) || object.u32(4) !== BITMAP_IMAGE) return null;
  const [width, height, stride] = [object.i32(8), object.i32(12), object.i32(16)];
  const start = 28;
  if (object.u32(24) === 1) {
    const picture = budgetedRasterPicture(object.slice(start, object.length - start), budget);
    if (picture) budget.output.spend(picture.bytes.length);
    return picture;
  }
  const format = PIXEL_FORMATS[object.u32(20)];
  if (!format || !(width > 0 && height > 0 && width <= 0xffff && height <= 0xffff) || width * height > MAX_BITMAP_PIXELS) return null;
  if (stride < width * format.bytes || !object.has(start, stride * (height - 1) + width * format.bytes)) return null;
  budget.bitmaps.spend();
  budget.pixels.spend(width * height);
  budget.checkTime();
  const { bytes } = object;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = start + y * stride + x * format.bytes;
      const to = (y * width + x) * 4;
      // Colours are stored blue first.
      for (let channel = 0; channel < 3; channel += 1) rgba[to + channel] = bytes[from + 2 - channel]!;
      if (format.alpha === 'multiplied') restoreAlpha(rgba, to, bytes[from + 3]!);
      else rgba[to + 3] = format.alpha === 'straight' ? bytes[from + 3]! : 255;
    }
  }
  return { mimeType: 'image/png', bytes: encodePng({ width, height, rgba }, budget) };
}

/**
 * Draws the bitmaps of EMF+ records, for a file without plain drawing records. Everything else those
 * records draw is left out. Returns the box that the bitmaps cover, or `null` without any.
 */
export function drawEmfPlusImages(
  comments: readonly Uint8Array[],
  canvas: MetafileCanvas,
): readonly [x: number, y: number, width: number, height: number] | null {
  const objects = new Map<number, BinaryReader>();
  const images = new Map<BinaryReader, RasterPicture | null>();
  const saved: Matrix[] = [];
  let partial: { slot: number; bytes: Uint8Array; filled: number } | null = null;
  let world = IDENTITY_MATRIX;
  const corners: Point[] = [];
  const total = comments.reduce((sum, comment) => sum + comment.length, 0);

  const apply = (matrix: Matrix, flags: number): void => {
    world = flags & APPENDED ? multiply(world, matrix) : multiply(matrix, world);
  };
  const draw = (slot: number, points: readonly [Point, Point, Point]): void => {
    const object = objects.get(slot);
    if (!object) return;
    const cached = images.has(object);
    let picture = images.get(object);
    if (!cached) images.set(object, picture = readImage(object, canvas.budget));
    if (!picture) return;
    // The first draw was charged when encoding or reading the image; every repetition writes it again.
    if (cached) canvas.budget.output.spend(picture.bytes.length);
    const [origin, right, bottom] = points.map((point) => mapPoint(world, point)) as [Point, Point, Point];
    canvas.drawing.image(picture, [origin, right, bottom]);
    corners.push(origin, right, bottom, [right[0] + bottom[0] - origin[0], right[1] + bottom[1] - origin[1]]);
  };
  const store = (slot: number, data: BinaryReader, continued: boolean): void => {
    if (!continued) {
      if (partial?.slot !== slot) {
        objects.set(slot, data);
        return;
      }
    } else if (partial?.slot !== slot) {
      const size = data.u32(0);
      // The pieces come from the file, so their sum bounds what may be reserved.
      if (size > Math.min(MAX_OBJECT_BYTES, total)) {
        throw new BinaryFormatError('A metafile object declares an invalid size.');
      }
      canvas.budget.output.spend(size);
      partial = { slot, bytes: new Uint8Array(size), filled: 0 };
    }
    const piece = continued ? data.slice(4, data.length - 4) : data.bytes;
    const fitting = piece.subarray(0, partial.bytes.length - partial.filled);
    partial.bytes.set(fitting, partial.filled);
    partial.filled += fitting.length;
    if (partial.filled < partial.bytes.length) return;
    objects.set(slot, new BinaryReader(partial.bytes));
    partial = null;
  };

  for (const comment of comments) {
    const file = new BinaryReader(comment);
    let offset = 0;
    while (file.has(offset, RECORD_HEADER_BYTES)) {
      canvas.step();
      const type = file.u16(offset);
      const flags = file.u16(offset + 2);
      const size = file.u32(offset + 4);
      if (size < RECORD_HEADER_BYTES) throw new BinaryFormatError('A metafile record has an invalid length.');
      const data = file.sub(offset + RECORD_HEADER_BYTES, Math.min(file.u32(offset + 8), size - RECORD_HEADER_BYTES));
      offset += size;
      const number = (index: number): number => {
        const value = data.f32(index * 4);
        if (!Number.isFinite(value)) throw new BinaryFormatError('A metafile coordinate is invalid.');
        return value;
      };
      const coordinate = (start: number, index: number): number =>
        flags & COMPRESSED ? data.i16(start + index * 2) : number(start / 4 + index);
      switch (type) {
        case OBJECT:
          if ((flags >> 8 & 0x7f) === IMAGE_OBJECT) store(flags & 0xff, data, (flags & CONTINUED) !== 0);
          break;
        case DRAW_IMAGE: {
          const [x, y, width, height] = [0, 1, 2, 3].map((index) => coordinate(24, index)) as [number, number, number, number];
          draw(flags & 0xff, [[x, y], [x + width, y], [x, y + height]]);
          break;
        }
        case DRAW_IMAGE_POINTS:
          if (flags & RELATIVE || data.u32(24) !== 3) break;
          draw(flags & 0xff, [0, 1, 2].map((index): Point => [coordinate(28, index * 2), coordinate(28, index * 2 + 1)]) as [Point, Point, Point]);
          break;
        case SAVE:
          if (saved.length >= 256) throw new BinaryFormatError('Metafile states are nested too deeply.');
          saved.push(world);
          break;
        case RESTORE: world = saved.pop() ?? world; break;
        case RESET_TRANSFORM: world = IDENTITY_MATRIX; break;
        case SET_TRANSFORM:
        case MULTIPLY_TRANSFORM:
          if (type === SET_TRANSFORM) world = IDENTITY_MATRIX;
          apply([number(0), number(1), number(2), number(3), number(4), number(5)], flags);
          break;
        case TRANSLATE: apply([1, 0, 0, 1, number(0), number(1)], flags); break;
        case SCALE: apply([number(0), 0, 0, number(1), 0, 0], flags); break;
        default:
      }
    }
  }
  if (corners.length === 0) return null;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of corners) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return [left, top, right - left, bottom - top];
}
