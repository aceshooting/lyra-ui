import { crc32 } from '../crc32.js';

/** Decoded pixels, top row first, four bytes each: red, green, blue, alpha. */
export interface PixelImage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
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

/** One fixed-code deflate block: quick, and small for the flat colours that drawings are made of. */
function deflate(data: Uint8Array): Uint8Array {
  const output = new Uint8Array(Math.ceil(data.length * 9 / 8) + 16);
  let written = 0;
  let pending = 0;
  let count = 0;
  const put = (value: number, bits: number): void => {
    pending |= value << count;
    count += bits;
    while (count >= 8) {
      output[written] = pending;
      written += 1;
      pending >>>= 8;
      count -= 8;
    }
  };
  put(0b011, 3);
  const heads = new Int32Array(1 << HASH_BITS).fill(-WINDOW - 1);
  const last = data.length - MIN_MATCH;
  let at = 0;
  while (at < data.length) {
    let length = 0;
    let distance = 0;
    if (at <= last) {
      const key = data[at]! | data[at + 1]! << 8 | data[at + 2]! << 16 | data[at + 3]! << 24;
      const slot = Math.imul(key, 0x9e3779b1) >>> (32 - HASH_BITS);
      distance = at - heads[slot]!;
      heads[slot] = at;
      if (distance <= WINDOW) {
        const limit = Math.min(MAX_MATCH, data.length - at);
        while (length < limit && data[at + length] === data[at + length - distance]) length += 1;
      }
    }
    if (length < MIN_MATCH) {
      const [code, bits] = SYMBOLS[data[at]!]!;
      put(code, bits);
      at += 1;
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
  }
  put(0, 7);
  put(0, 7);
  return output.subarray(0, written);
}

function adler32(data: Uint8Array): number {
  let low = 1;
  let high = 0;
  for (let start = 0; start < data.length; start += 5_552) {
    for (const byte of data.subarray(start, start + 5_552)) {
      low += byte;
      high += low;
    }
    low %= 65_521;
    high %= 65_521;
  }
  return high * 65_536 + low;
}

/** Writes the pixels as a PNG, without an alpha channel when every pixel is opaque. */
export function encodePng({ width, height, rgba }: PixelImage): Uint8Array {
  let opaque = true;
  for (let at = 3; opaque && at < rgba.length; at += 4) opaque = rgba[at] === 255;
  const channels = opaque ? 3 : 4;
  // Every row starts with its filter type, zero for none.
  const rows = new Uint8Array((width * channels + 1) * height);
  let to = 0;
  for (let from = 0; from < rgba.length; from += 4) {
    if (from % (width * 4) === 0) to += 1;
    for (let channel = 0; channel < channels; channel += 1) rows[to + channel] = rgba[from + channel]!;
    to += channels;
  }
  const packed = deflate(rows);
  const file = new Uint8Array(packed.length + 63);
  const view = new DataView(file.buffer);
  file.set(SIGNATURE);
  let offset = SIGNATURE.length;
  const chunk = (name: string, length: number, fill: (start: number) => void): void => {
    view.setUint32(offset, length);
    for (let index = 0; index < 4; index += 1) file[offset + 4 + index] = name.charCodeAt(index);
    fill(offset + 8);
    view.setUint32(offset + 8 + length, crc32(file.subarray(offset + 4, offset + 8 + length)));
    offset += length + 12;
  };
  chunk('IHDR', 13, (start) => {
    view.setUint32(start, width);
    view.setUint32(start + 4, height);
    file.set([8, opaque ? 2 : 6, 0, 0, 0], start + 8);
  });
  chunk('IDAT', packed.length + 6, (start) => {
    file.set([0x78, 0x01], start);
    file.set(packed, start + 2);
    view.setUint32(start + 2 + packed.length, adler32(rows));
  });
  chunk('IEND', 0, () => {});
  return file;
}
