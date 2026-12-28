import type { BinaryReader } from '../binary-reader.js';
import { rasterPicture, type RasterPicture } from '../office-art.js';
import { LyraResourceLimitError } from '../resource-loader.js';
import { MAX_BITMAP_PIXELS, type MetafileBudget } from './metafile-budget.js';
import { encodePng, type PixelImage } from './png-encoder.js';

const CORE_HEADER_BYTES = 12;
const INFO_HEADER_BYTES = 40;
/** From this size on, the header itself holds the colour masks. */
const MASKED_HEADER_BYTES = 52;
/** From this size on, a mask for the alpha follows them. */
const ALPHA_MASK_HEADER_BYTES = 56;
const MAX_HEADER_BYTES = 4_096;
const MAX_SIDE = 0xffff;
const RLE8 = 1;
const RLE4 = 2;
const BIT_FIELDS = 3;
const JPEG = 4;
const PNG = 5;
const ALPHA_BIT_FIELDS = 6;

/** Where a device-independent bitmap lies in its record. */
export interface DibLocation {
  readonly header: number;
  /** Offset of the pixels; `null` when they follow the palette. */
  readonly bits: number | null;
  /** Bytes from the header, or from `bits`, that belong to the bitmap; the rest of the record when absent. */
  readonly bitsLength?: number;
  /** Rows stored, when the record holds only a strip of the bitmap. */
  readonly rows?: number;
  /** Whether the palette holds indexes into a palette that is not in the file. */
  readonly paletteIndexes?: boolean;
}

export interface DibOptions {
  /** Keeps the fourth byte of 32-bit pixels, by which their colours are already multiplied. */
  readonly alpha?: boolean;
  /** Reads a two-colour bitmap as black and white, whatever its palette says. */
  readonly monochrome?: boolean;
}

export interface Dib {
  readonly width: number;
  readonly height: number;
  readonly topDown: boolean;
  /** Pixels, or the complete PNG or JPEG file the bitmap holds. */
  readonly content: PixelImage | RasterPicture;
}

/** The value of a masked field, spread over one byte. */
function field(mask: number): (pixel: number) => number {
  if (mask === 0) return () => 0;
  const shift = 31 - Math.clz32(mask & -mask);
  const largest = mask >>> shift;
  return (pixel) => Math.round(((pixel & mask) >>> shift) * 255 / largest);
}

/** Validates an embedded PNG or JPEG against the bitmap pixel ceiling and charges the shared metafile budget. */
export function budgetedRasterPicture(
  bytes: Uint8Array,
  budget: MetafileBudget,
  declaredPixels = 0,
  onSize?: (width: number, height: number) => void,
): RasterPicture | null {
  let pixels = 0;
  const picture = rasterPicture(bytes, MAX_BITMAP_PIXELS, (width, height) => {
    pixels = width * height;
    onSize?.(width, height);
  });
  if (!picture) return null;
  budget.bitmaps.spend();
  budget.pixels.spend(Math.max(declaredPixels, pixels));
  return picture;
}

/** Expands run-length encoded rows into one palette index per pixel, bottom row first. */
function expandRuns(
  source: Uint8Array,
  width: number,
  height: number,
  nibbles: boolean,
  budget: MetafileBudget,
): Uint8Array {
  const indexes = new Uint8Array(width * height);
  const maxSteps = width * height * 2 + height * 2 + 1_024;
  let x = 0;
  let y = 0;
  let at = 0;
  let steps = 0;
  // Every step reads two bytes; offscreen runs clamp in O(1) and steps are capped against the bitmap size.
  while (at + 1 < source.length && y < height) {
    steps += 1;
    if (steps > maxSteps) throw new LyraResourceLimitError('The bitmap run-length encoding contains too many steps.');
    if ((steps & 0xfff) === 0) budget.checkTime();
    const count = source[at]!;
    const value = source[at + 1]!;
    at += 2;
    if (count > 0) {
      const writable = Math.min(count, Math.max(0, width - x));
      if (writable > 0) {
        const base = y * width + x;
        if (!nibbles) {
          indexes.fill(value, base, base + writable);
        } else {
          const high = value >> 4;
          const low = value & 15;
          for (let index = 0; index < writable; index += 1) {
            indexes[base + index] = (index & 1) === 0 ? high : low;
          }
        }
      }
      x = Math.min(width, x + count);
    } else if (value === 0) {
      x = 0;
      y += 1;
    } else if (value === 1) break;
    else if (value === 2) {
      x = Math.min(width, x + (source[at] ?? 0));
      y += source[at + 1] ?? 0;
      at += 2;
    } else {
      const writable = Math.min(value, Math.max(0, width - x));
      if (writable > 0) {
        const base = y * width + x;
        for (let index = 0; index < writable; index += 1) {
          const byte = source[at + (nibbles ? index >> 1 : index)] ?? 0;
          indexes[base + index] = !nibbles ? byte : (index & 1) === 0 ? byte >> 4 : byte & 15;
        }
      }
      x = Math.min(width, x + value);
      // Literal pixels are padded to an even number of bytes.
      const bytes = nibbles ? Math.ceil(value / 2) : value;
      at += bytes + (bytes & 1);
    }
  }
  return indexes;
}

/**
 * Reads a device-independent bitmap: 1, 4, 8, 16, 24 or 32 bits a pixel, plain, with colour masks or
 * run-length encoded, or a whole PNG or JPEG. Returns `null` for other or contradictory bitmaps. Size
 * and stored length are checked, and the pixels charged, before memory is taken for them.
 */
export function decodeDib(reader: BinaryReader, at: DibLocation, budget: MetafileBudget, options: DibOptions = {}): Dib | null {
  const { header } = at;
  if (!reader.has(header, CORE_HEADER_BYTES)) return null;
  const headerBytes = reader.u32(header);
  const core = headerBytes === CORE_HEADER_BYTES;
  if (!core && (headerBytes < INFO_HEADER_BYTES || headerBytes > MAX_HEADER_BYTES)) return null;
  if (!reader.has(header, headerBytes)) return null;
  const width = core ? reader.u16(header + 4) : reader.i32(header + 4);
  const storedHeight = core ? reader.u16(header + 6) : reader.i32(header + 8);
  const depth = reader.u16(header + (core ? 10 : 14));
  const compression = core ? 0 : reader.u32(header + 16);
  const topDown = storedHeight < 0;
  const height = Math.min(Math.abs(storedHeight), at.rows ?? Infinity);
  // Sides this small keep every product below exact.
  if (!(width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE) || width * height > MAX_BITMAP_PIXELS) return null;

  const paletteEntry = core ? 3 : 4;
  const declared = core ? 0 : reader.u32(header + 32);
  // A PNG or JPEG has a depth of zero, and no palette unless it declares one.
  const colors = depth > 8 || depth === 0 ? declared : declared || 2 ** depth;
  const masksAfterHeader = headerBytes >= MASKED_HEADER_BYTES
    ? 0
    : compression === BIT_FIELDS ? 12 : compression === ALPHA_BIT_FIELDS ? 16 : 0;
  const palette = header + headerBytes + masksAfterHeader;
  const start = at.bits ?? palette + colors * (at.paletteIndexes ? 2 : paletteEntry);
  if (!reader.has(start, 0)) return null;
  const available = Math.min(reader.length - start, at.bitsLength ?? Infinity);

  if (compression === JPEG || compression === PNG) {
    const size = reader.u32(header + 20) || available;
    const content = size <= available ? budgetedRasterPicture(reader.slice(start, size), budget, width * height) : null;
    if (!content) return null;
    return { width, height, topDown: true, content };
  }

  const runs = (compression === RLE8 && depth === 8) || (compression === RLE4 && depth === 4);
  const masked = (compression === BIT_FIELDS || compression === ALPHA_BIT_FIELDS) && (depth === 16 || depth === 32);
  if (!(runs || masked || compression === 0) || ![1, 4, 8, 16, 24, 32].includes(depth)) return null;
  // The masks have to be there, and pixels that start on the header or inside them contradict the header.
  if (masked && (!reader.has(header + INFO_HEADER_BYTES, masksAfterHeader || 12) || (start >= header && start < palette))) return null;
  const stride = Math.ceil(width * depth / 32) * 4;
  if (!runs && available < stride * height) return null;
  const indexed = depth <= 8;
  const monochrome = options.monochrome && depth === 1;
  if (indexed && !monochrome && (at.paletteIndexes || colors > 256 || !reader.has(palette, colors * paletteEntry))) return null;
  budget.bitmaps.spend();
  budget.pixels.spend(width * height);
  budget.checkTime();

  const { bytes } = reader;
  const rgba = new Uint8Array(width * height * 4);
  const table = new Uint8Array(256 * 3);
  if (monochrome) table.fill(255, 3, 6);
  else if (indexed) {
    // Colours are stored blue first.
    for (let index = 0; index < colors; index += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        table[index * 3 + channel] = bytes[palette + index * paletteEntry + 2 - channel]!;
      }
    }
  }
  const expanded = runs ? expandRuns(reader.slice(start, available), width, height, depth === 4, budget) : null;
  const masks = masked
    ? [0, 4, 8].map((offset) => reader.u32(header + INFO_HEADER_BYTES + offset))
    : [0x7c00, 0x3e0, 0x1f];
  const [red, green, blue] = masks.map(field) as [ReturnType<typeof field>, ReturnType<typeof field>, ReturnType<typeof field>];
  // A header of 52 bytes ends with the colour masks: the pixels, not a mask for the alpha, follow it.
  const storesAlphaMask = (headerBytes >= ALPHA_MASK_HEADER_BYTES || masksAfterHeader === 16) && reader.has(header + INFO_HEADER_BYTES, 16);
  const ownAlphaMask = options.alpha && masked && storesAlphaMask ? reader.u32(header + INFO_HEADER_BYTES + 12) : 0;
  // Without a mask of its own, the alpha of 32-bit pixels has the bits the colours leave.
  const alphaMask = ownAlphaMask || (options.alpha && masked && depth === 32 ? ~(masks[0]! | masks[1]! | masks[2]!) >>> 0 : 0);
  // The usual 32-bit masks describe the plain layout.
  const direct = depth === 24 || (depth === 32 && (!masked || (
    masks[0] === 0xff0000 && masks[1] === 0xff00 && masks[2] === 0xff && (!options.alpha || alphaMask === 0xff000000)
  )));
  const alpha = alphaMask === 0 ? null : field(alphaMask);
  const pixelBytes = depth / 8;

  for (let row = 0; row < height; row += 1) {
    const line = topDown ? row : height - 1 - row;
    const from = start + line * stride;
    let to = row * width * 4;
    for (let x = 0; x < width; x += 1, to += 4) {
      rgba[to + 3] = 255;
      if (indexed) {
        const bit = x * depth;
        const index = expanded
          ? expanded[line * width + x]!
          : bytes[from + (bit >> 3)]! >> (8 - depth - (bit & 7)) & ((1 << depth) - 1);
        rgba[to] = table[index * 3]!;
        rgba[to + 1] = table[index * 3 + 1]!;
        rgba[to + 2] = table[index * 3 + 2]!;
        continue;
      }
      const pixel = from + x * pixelBytes;
      if (direct) {
        rgba[to] = bytes[pixel + 2]!;
        rgba[to + 1] = bytes[pixel + 1]!;
        rgba[to + 2] = bytes[pixel]!;
        if (options.alpha && depth === 32) restoreAlpha(rgba, to, bytes[pixel + 3]!);
        continue;
      }
      const value = depth === 16
        ? bytes[pixel]! | bytes[pixel + 1]! << 8
        : bytes[pixel]! | bytes[pixel + 1]! << 8 | bytes[pixel + 2]! << 16 | bytes[pixel + 3]! << 24;
      rgba[to] = red(value);
      rgba[to + 1] = green(value);
      rgba[to + 2] = blue(value);
      if (alpha) restoreAlpha(rgba, to, alpha(value));
    }
  }
  return { width, height, topDown, content: { width, height, rgba } };
}

/** Stores the alpha of a pixel and undoes the multiplication of its colours. */
export function restoreAlpha(rgba: Uint8Array, at: number, alpha: number): void {
  rgba[at + 3] = alpha;
  if (alpha === 255) return;
  for (let channel = at; channel < at + 3; channel += 1) {
    rgba[channel] = alpha === 0 ? 0 : Math.min(255, Math.round(rgba[channel]! * 255 / alpha));
  }
}

/** The pixels in a box that lies inside the image. */
export function cropPixels(image: PixelImage, x: number, y: number, width: number, height: number): PixelImage {
  if (width === image.width && height === image.height) return image;
  const rgba = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const from = ((y + row) * image.width + x) * 4;
    rgba.set(image.rgba.subarray(from, from + width * 4), row * width * 4);
  }
  return { width, height, rgba };
}

/** A picture browsers can show, charged to the output of the document. */
export function finishedPicture(content: PixelImage | RasterPicture, budget: MetafileBudget): RasterPicture {
  if ('rgba' in content) return { mimeType: 'image/png', bytes: encodePng(content, budget) };
  budget.output.spend(content.bytes.length);
  return content;
}
