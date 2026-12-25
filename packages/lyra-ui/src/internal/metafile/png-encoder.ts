import { crc32 } from '../crc32.js';
import type { MetafileBudget } from './metafile-budget.js';

/** Decoded pixels, top row first, four bytes each: red, green, blue, alpha. */
export interface PixelImage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const IHDR_TAG = [0x49, 0x48, 0x44, 0x52] as const;
const IDAT_HEADER = [0x49, 0x44, 0x41, 0x54, 0x78, 0x01] as const;
const IEND_TAG = [0x49, 0x45, 0x4e, 0x44] as const;
/** Signature (8) + IHDR (25) + IDAT length/tag (8) + zlib header (2). */
const IDAT_DATA_OFFSET = 43;
/** Adler-32 (4) + IDAT CRC (4) + IEND chunk (12). */
const TRAILING_BYTES = 20;
const FIXED_PNG_OVERHEAD = IDAT_DATA_OFFSET + TRAILING_BYTES;
const WINDOW = 32_768;
const HASH_BITS = 15;
const MIN_MATCH = 4;
const MAX_MATCH = 258;

/** Base value and extra-bit count of each deflate length or distance symbol. */
function ranges(count: number, base: number, extraBits: (index: number) => number): readonly (readonly [base: number, extra: number])[] {
  let next = base;
  return Array.from({ length: count }, (_value, index) => {
    const extra = extraBits(index);
    const range = [next, extra] as const;
    next += 2 ** extra;
    return range;
  });
}
const LENGTHS = ranges(28, 3, (index) => Math.max(0, (index >> 2) - 1));
const DISTANCES = ranges(30, 1, (index) => Math.max(0, (index >> 1) - 1));

function reversed(value: number, bits: number): number {
  let result = 0;
  for (let bit = 0; bit < bits; bit += 1) result |= (value >>> bit & 1) << (bits - 1 - bit);
  return result;
}

/** The fixed code of a literal or length symbol, as its value and bit count. */
const SYMBOLS = Array.from({ length: 288 }, (_value, symbol): readonly [number, number] => {
  if (symbol < 144) return [reversed(0x30 + symbol, 8), 8];
  if (symbol < 256) return [reversed(0x190 + symbol - 144, 9), 9];
  return symbol < 280 ? [reversed(symbol - 256, 7), 7] : [reversed(0xc0 + symbol - 280, 8), 8];
});
/** The whole bit sequence of each match length. */
const LENGTH_CODES: (readonly [number, number])[] = [];
LENGTHS.forEach(([base, extra], index) => {
  const [code, bits] = SYMBOLS[257 + index]!;
  for (let value = 0; value < 2 ** extra; value += 1) LENGTH_CODES[base + value] = [code | value << bits, bits + extra];
});
LENGTH_CODES[MAX_MATCH] = SYMBOLS[285]!;

/**
 * Writes the pixels as a PNG, without an alpha channel when every pixel is opaque. Streams filtered
 * rows through a sliding window directly into the PNG output buffer so large bitmaps avoid extra
 * full-frame copies, and enforces `budget.output` and `budget.checkTime()` during encoding.
 */
export function encodePng({ width, height, rgba }: PixelImage, budget?: MetafileBudget): Uint8Array {
  let opaque = true;
  for (let at = 3; opaque && at < rgba.length; at += 4) opaque = rgba[at] === 255;
  const channels = opaque ? 3 : 4;

  let spent = 0;
  const chargeOutput = (total: number): void => {
    if (!budget || total <= spent) return;
    budget.output.spend(total - spent);
    spent = total;
  };
  chargeOutput(FIXED_PNG_OVERHEAD);
  budget?.checkTime();

  let file = new Uint8Array(Math.max(256, Math.min(65_536, FIXED_PNG_OVERHEAD + width * height)));
  let written = 0;
  let nextChargeAt = 512;
  const ensureCapacity = (needed: number): void => {
    if (needed <= file.length) return;
    chargeOutput(FIXED_PNG_OVERHEAD + written);
    let next = file.length;
    while (next < needed) next *= 2;
    const grown = new Uint8Array(next);
    grown.set(file.subarray(0, IDAT_DATA_OFFSET + written));
    file = grown;
  };

  let pending = 0;
  let count = 0;
  const put = (value: number, bits: number): void => {
    pending |= value << count;
    count += bits;
    while (count >= 8) {
      const pos = IDAT_DATA_OFFSET + written;
      if (pos + TRAILING_BYTES >= file.length) ensureCapacity(pos + TRAILING_BYTES + 1);
      file[pos] = pending;
      written += 1;
      if (written >= nextChargeAt) {
        chargeOutput(FIXED_PNG_OVERHEAD + written);
        nextChargeAt = written + 4_096;
      }
      pending >>>= 8;
      count -= 8;
    }
  };

  // Every row starts with its filter type, zero for none, fed into a bounded sliding window.
  const rowBytes = width * channels + 1;
  const buf = new Uint8Array(Math.max(WINDOW * 2, WINDOW + rowBytes + MAX_MATCH));
  const heads = new Int32Array(1 << HASH_BITS).fill(-WINDOW - 1);
  let valid = 0;
  let at = 0;
  let nextRow = 0;
  let adlerLow = 1;
  let adlerHigh = 0;

  const fill = (): void => {
    while (nextRow < height && valid - at < MAX_MATCH) {
      if (buf.length - valid < rowBytes) {
        const shift = at - WINDOW;
        if (shift > 0) {
          buf.copyWithin(0, shift, valid);
          at -= shift;
          valid -= shift;
          for (let slot = 0; slot < heads.length; slot += 1) {
            const head = heads[slot]!;
            heads[slot] = head >= shift ? head - shift : -WINDOW - 1;
          }
        }
      }
      const rowStart = valid;
      buf[valid] = 0;
      valid += 1;
      const srcStart = nextRow * width * 4;
      const srcEnd = srcStart + width * 4;
      if (channels === 4) {
        buf.set(rgba.subarray(srcStart, srcEnd), valid);
        valid += width * 4;
      } else {
        for (let from = srcStart; from < srcEnd; from += 4) {
          buf[valid] = rgba[from]!;
          buf[valid + 1] = rgba[from + 1]!;
          buf[valid + 2] = rgba[from + 2]!;
          valid += 3;
        }
      }
      nextRow += 1;
      for (let pos = rowStart; pos < valid;) {
        const blockEnd = Math.min(valid, pos + 5_552);
        for (; pos < blockEnd; pos += 1) {
          adlerLow += buf[pos]!;
          adlerHigh += adlerLow;
        }
        adlerLow %= 65_521;
        adlerHigh %= 65_521;
      }
    }
  };

  put(0b011, 3);
  let processed = 0;
  let nextTimeCheck = 4_096;
  while (at < valid || nextRow < height) {
    if (valid - at < MAX_MATCH && nextRow < height) fill();
    if (budget && processed >= nextTimeCheck) {
      budget.checkTime();
      nextTimeCheck = processed + 4_096;
    }
    let length = 0;
    let distance = 0;
    if (at + MIN_MATCH <= valid) {
      const key = buf[at]! | buf[at + 1]! << 8 | buf[at + 2]! << 16 | buf[at + 3]! << 24;
      const slot = Math.imul(key, 0x9e3779b1) >>> (32 - HASH_BITS);
      distance = at - heads[slot]!;
      heads[slot] = at;
      if (distance > 0 && distance <= WINDOW) {
        const limit = Math.min(MAX_MATCH, valid - at);
        while (length < limit && buf[at + length] === buf[at + length - distance]) length += 1;
      }
    }
    if (length < MIN_MATCH) {
      const [code, bits] = SYMBOLS[buf[at]!]!;
      put(code, bits);
      at += 1;
      processed += 1;
      continue;
    }
    const [code, bits] = LENGTH_CODES[length]!;
    put(code, bits);
    // The two halves of each power of two have their own distance symbol.
    const high = 31 - Math.clz32(distance - 1 || 1);
    const symbol = distance <= 2 ? distance - 1 : high * 2 + ((distance - 1) >>> (high - 1) & 1);
    put(reversed(symbol, 5), 5);
    put(distance - DISTANCES[symbol]![0], DISTANCES[symbol]![1]);
    at += length;
    processed += length;
  }
  put(0, 7);
  put(0, 7);
  chargeOutput(FIXED_PNG_OVERHEAD + written);

  const totalLength = FIXED_PNG_OVERHEAD + written;
  ensureCapacity(totalLength);
  const view = new DataView(file.buffer, file.byteOffset, totalLength);
  file.set(SIGNATURE, 0);
  view.setUint32(8, 13);
  file.set(IHDR_TAG, 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  file.set([8, opaque ? 2 : 6, 0, 0, 0], 24);
  view.setUint32(29, crc32(file.subarray(12, 29)));
  view.setUint32(33, written + 6);
  file.set(IDAT_HEADER, 37);
  const adlerOffset = IDAT_DATA_OFFSET + written;
  view.setUint32(adlerOffset, adlerHigh * 65_536 + adlerLow);
  view.setUint32(adlerOffset + 4, crc32(file.subarray(37, adlerOffset + 4)));
  const iendOffset = adlerOffset + 8;
  view.setUint32(iendOffset, 0);
  file.set(IEND_TAG, iendOffset + 4);
  view.setUint32(iendOffset + 8, crc32(file.subarray(iendOffset + 4, iendOffset + 8)));
  return file.length > totalLength * 1.5 && file.length > 65_536 ? file.slice(0, totalLength) : file.subarray(0, totalLength);
}
