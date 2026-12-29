import { strToU8 } from 'fflate';

const be = (size: number, ...values: number[]): number[] =>
  values.flatMap(value => Array.from({ length: size }, (_, index) => Math.floor(value / 256 ** (size - 1 - index)) % 256));
export const u16 = (...values: number[]): number[] => be(2, ...values);
const u32 = (...values: number[]): number[] => be(4, ...values);
export type Token = number | readonly [distance: number, count: number];

/** The writing side of the adaptive tree in the format description. */
function symbolWriter(size: number, bits: number[]): (symbol: number) => void {
  const nodes = Array.from({ length: 2 * size }, (_, index) => ({ up: index >> 1, left: index < size ? 2 * index : 0, symbol: index - size, weight: 1 }));
  for (let index = size - 1; index > 0; index--) nodes[index]!.weight = nodes[2 * index]!.weight + nodes[2 * index + 1]!.weight;
  nodes[0]!.weight = Infinity;
  const find = (symbol: number): number => nodes.findIndex((node, index) => index > 0 && node.left === 0 && node.symbol === symbol);
  const adopt = (index: number): void => { const { left } = nodes[index]!; if (left) nodes[left]!.up = nodes[left + 1]!.up = index; };
  const count = (start: number): void => {
    let index = start;
    for (; index > 1; index = nodes[index]!.up) {
      const first = nodes.findIndex(node => node.weight === nodes[index]!.weight);
      if (first !== index) {
        const [a, b] = [nodes[first]!, nodes[index]!];
        nodes[first] = { ...b, up: a.up };
        nodes[index] = { ...a, up: b.up };
        adopt(first);
        adopt(index);
        index = first;
      }
      nodes[index]!.weight++;
    }
    nodes[1]!.weight++;
  };
  if (size > 256) [256, 257, ...Array<number>(12).fill(size - 3), ...Array<number>(6).fill(size - 2)].forEach(symbol => count(find(symbol)));
  else for (let index = 0; index < 2 * size; index++) count(find(index % size));
  return symbol => {
    const path: number[] = [];
    const leaf = find(symbol);
    for (let index = leaf; index > 1; index = nodes[index]!.up) path.unshift(index - nodes[nodes[index]!.up]!.left);
    bits.push(...path);
    count(leaf);
  };
}

/** Packs bytes, copies `[distance, count]` of what ends that far back and, with `runs`, a stream that already holds run markers. */
export function pack(tokens: readonly Token[], { runs = false, size = tokens.reduce<number>((sum, token) => sum + (typeof token === 'number' ? 1 : token[1]), 0) } = {}): number[] {
  const bits = [Number(runs)];
  const distances = symbolWriter(8, bits);
  const lengths = symbolWriter(8, bits);
  for (let bit = 23; bit >= 0; bit--) bits.push((size >> bit) & 1);
  let ranges = 1;
  while (8 ** ranges < size) ranges++;
  const symbols = symbolWriter(256 + 8 * ranges + 3, bits);
  const digits = (value: number, base: number): number[] => [...value.toString(base)].map(Number);
  for (const token of tokens) {
    if (typeof token === 'number') { symbols(token); continue; }
    const far = digits(token[0] - 1, 8);
    const groups = digits(token[1] - (token[0] >= 512 ? 3 : 2), 4).map((digit, index, all) => digit + (index < all.length - 1 ? 4 : 0));
    symbols(256 + 8 * (far.length - 1) + groups[0]!);
    groups.slice(1).forEach(lengths);
    far.forEach(distances);
  }
  return Array.from({ length: Math.ceil(bits.length / 8) }, (_, index) =>
    Array.from({ length: 8 }, (_bit, bit) => bits[index * 8 + bit] ?? 0).reduce((byte, bit) => byte * 2 + bit, 0));
}

export function eot(block: readonly number[], { flags = 4, version = 0x20002 } = {}): Uint8Array {
  const rest = pack([0]);
  let font = [3, ...be(3, 1000, 10 + block.length, 10 + block.length + rest.length), ...block, ...rest, ...rest];
  if (flags & 0x10000000) font = font.map(byte => byte ^ 0x50);
  const texts = Array<number>(version >= 0x20002 ? 38 : version >= 0x20001 ? 18 : 14).fill(0);
  const bytes = new Uint8Array(82 + texts.length + font.length);
  bytes.set(font, 82 + texts.length);
  const view = new DataView(bytes.buffer);
  [bytes.length, font.length, version, flags].forEach((value, index) => view.setUint32(index * 4, value, true));
  view.setUint16(34, 0x504c, true);
  return bytes;
}

export const TRIANGLE = [...u16(1), 2, 1, 90, 121, 5, 6, 7, 8, 9, 10, 0, 0];
export const COMPOSITE = [...u16(0xffff, 0, 0, 9, 9), ...u16(0x21, 0, 1, 1), ...u16(0x108, 0), 1, 1, ...u16(0x4000), 0, 0];

interface Outline { glyphs?: number; data?: number[]; size?: number; tables?: number; twice?: boolean; outlines?: string }
/** The first block of a font: its table directory, then `head`, `maxp`, `test` and the outlines, under another tag with `outlines`. */
export function fontBlock({ glyphs = 1, data = TRIANGLE, size = 40, tables = 4, twice = false, outlines = 'glyf' }: Outline = {}): number[] {
  const parts: [tag: string, bytes: number[], size?: number][] = [
    ['head', Array<number>(54).fill(0)], ['maxp', [...u32(0x5000), ...u16(glyphs)]], [twice ? 'head' : 'test', Array<number>(40).fill(7), size], [outlines, data],
  ];
  let offset = 12 + 16 * parts.length;
  const directory = parts.flatMap(([tag, bytes, declared]) => {
    const entry = [...strToU8(tag), ...u32(0, offset, declared ?? bytes.length)];
    offset += bytes.length;
    return entry;
  });
  return [...u32(0x10000), ...u16(tables, 0, 0, 0), ...directory, ...parts.flatMap(([, bytes]) => bytes)];
}
