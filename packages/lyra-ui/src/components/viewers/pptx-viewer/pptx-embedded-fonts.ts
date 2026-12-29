const MIB = 1024 * 1024;
/** What is checked in one presentation; the renderer itself loads at most 16 fonts for a slide. */
const FONT_LIMIT = 64;
const PRESENTATION_LIMIT = 16 * MIB;
/** The declared length of the blocks of one font. The renderer drops a font that takes it over 250 ms. */
const FONT_BLOCKS_LIMIT = 2 * MIB;
/** The renderer refuses a font that expands past this. */
const EXPANDED_LIMIT = 16 * MIB;
const TABLE_LIMIT = 64;
const [GLYF, LOCA, HDMX, VDMX, MAXP] = [0x676c7966, 0x6c6f6361, 0x68646d78, 0x56444d58, 0x6d617870] as const;
/** The bytes that every packed block may refer back to before its own first byte. */
const HISTORY = Uint8Array.from({ length: 7168 }, (_, index) =>
  index >= 6144 ? (index - 6144) >> 2 : index % 2 ? (index >> 1) % 96 : Math.floor(index / 192));

/** Adaptive Huffman tree: nodes in order of falling weight from the root 1, siblings side by side. */
class SymbolTree {
  readonly #readBit: () => number;
  readonly #parent: Uint16Array;
  /** The left child of a node, 0 for a leaf. */
  readonly #child: Uint16Array;
  readonly #symbol: Uint16Array;
  readonly #weight: Uint32Array;
  readonly #leaf: Uint16Array;

  constructor(size: number, readBit: () => number) {
    this.#readBit = readBit;
    this.#parent = Uint16Array.from({ length: 2 * size }, (_, node) => node >> 1);
    this.#child = Uint16Array.from({ length: 2 * size }, (_, node) => (node < size ? 2 * node : 0));
    this.#symbol = Uint16Array.from({ length: 2 * size }, (_, node) => Math.max(0, node - size));
    this.#leaf = Uint16Array.from({ length: size }, (_, symbol) => size + symbol);
    this.#weight = new Uint32Array(2 * size).fill(1);
    for (let node = size - 1; node > 0; node--) this.#weight[node] = this.#weight[2 * node]! + this.#weight[2 * node + 1]!;
    // The format starts with a few symbols counted as if they had occurred.
    const first = size > 256
      ? [256, 257, ...Array<number>(12).fill(size - 3), ...Array<number>(6).fill(size - 2)]
      : Array.from({ length: 2 * size }, (_, index) => index % size);
    for (const symbol of first) this.#count(this.#leaf[symbol]!);
  }

  read(): number {
    let node = 1;
    while (this.#child[node]) node = this.#child[node]! + this.#readBit();
    const symbol = this.#symbol[node]!;
    this.#count(node);
    return symbol;
  }

  #count(leaf: number): void {
    const weight = this.#weight;
    let node = leaf;
    for (; node !== 1; node = this.#parent[node]!) {
      let ahead = node;
      while (weight[ahead - 1] === weight[node]) ahead--;
      if (ahead !== node) {
        for (const values of [this.#child, this.#symbol]) [values[node], values[ahead]] = [values[ahead]!, values[node]!];
        this.#attach(node);
        this.#attach(ahead);
        node = ahead;
      }
      weight[node]!++;
    }
    weight[1]!++;
  }

  #attach(node: number): void {
    const child = this.#child[node]!;
    if (child) this.#parent[child] = this.#parent[child + 1] = node;
    else this.#leaf[this.#symbol[node]!] = node;
  }
}

/** Unpacks one LZCOMP block of a MicroType Express font (https://www.w3.org/submissions/MTX/). */
function unpackBlock(block: Uint8Array, version: number): Uint8Array {
  let position = 0;
  const readBit = (): number => {
    const byte = block[position >> 3];
    if (byte === undefined) throw new RangeError('The font block ends early.');
    return (byte >> (7 - (position++ & 7))) & 1;
  };
  const hasRuns = version !== 1 && readBit() === 1;
  const distances = new SymbolTree(8, readBit);
  const lengths = new SymbolTree(8, readBit);
  let size = 0;
  for (let bit = 0; bit < 24; bit++) size = size * 2 + readBit();
  let digits = 1;
  while (8 ** digits < size) digits++;
  const nearCopy = 256 + 8 * digits;
  const symbols = new SymbolTree(nearCopy + 3, readBit);
  const bytes = new Uint8Array(HISTORY.length + size);
  bytes.set(HISTORY);
  for (let at = HISTORY.length; at < bytes.length;) {
    const symbol = symbols.read();
    if (symbol < 256) bytes[at++] = symbol;
    else if (symbol >= nearCopy) { bytes[at] = bytes[at - 2 * (symbol - nearCopy + 1)]!; at++; }
    else {
      let group = symbol - 256;
      let count = group & 3;
      let distance = 0;
      const distanceDigits = (group >> 3) + 1;
      while (group & 4) {
        group = lengths.read();
        count = count * 4 + (group & 3);
      }
      for (let digit = 0; digit < distanceDigits; digit++) distance = distance * 8 + distances.read();
      distance++;
      count += distance >= 512 ? 3 : 2;
      let from = at - distance - count + 1;
      if (from < 0 || count > bytes.length - at) throw new RangeError('The font block refers to missing bytes.');
      while (count-- > 0) bytes[at++] = bytes[from++]!;
    }
  }
  const unpacked = bytes.subarray(HISTORY.length);
  return hasRuns ? expandRuns(unpacked) : unpacked;
}

/** The first byte marks a run: marker, length, value; a length of 0 stands for the marker itself. */
function expandRuns(source: Uint8Array): Uint8Array {
  const [marker] = source;
  const result = new Uint8Array(Math.min(EXPANDED_LIMIT, source.length * 85));
  let size = 0;
  for (let at = 1; at < source.length;) {
    const value = source[at++]!;
    const count = value === marker ? source[at++] ?? 0 : 0;
    const next = size + (count || 1);
    if (next > result.length) throw new RangeError('The font block is too large.');
    result.fill(count ? source[at++]! : value, size, next);
    size = next;
  }
  return result.subarray(0, size);
}

/** The packed font inside an embedded (EOT) one, found the way the renderer finds it. */
function packedFont(bytes: Uint8Array): Uint8Array {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = header.getUint32(8, true);
  let at = 82;
  const skipText = (padding: number): void => { at += 2 + header.getUint16(at, true) + padding; };
  for (const padding of [2, 2, 2, 0]) skipText(padding);
  if (version >= 0x20001) { at += 2; skipText(0); }
  if (version >= 0x20002) { at += 10; skipText(0); at += 8 + header.getUint32(at + 4, true); }
  const font = bytes.subarray(at, at + header.getUint32(4, true));
  return header.getUint32(12, true) & 0x10000000 ? font.map((byte) => byte ^ 0x50) : font;
}

/** Fails when a table or an outline declares more than the unpacked block can hold. */
function assertTablesWithinLimits(block: Uint8Array): void {
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  let at = 0;
  const skip = (count: number): void => {
    at += count;
    if (at > block.length) throw new RangeError('A font table ends early.');
  };
  const u8 = (): number => { skip(1); return block[at - 1]!; };
  const u16 = (): number => { skip(2); return view.getUint16(at - 2); };
  const u32 = (): number => { skip(4); return view.getUint32(at - 4); };
  /** A number of one to three bytes. */
  const short = (): number => {
    const first = u8();
    return first === 253 ? u16() : first === 254 ? 506 + u8() : first === 255 ? 253 + u8() : first;
  };

  skip(4);
  const count = u16();
  skip(6);
  if (count > TABLE_LIMIT) throw new RangeError('The font has too many tables.');
  const tables = new Map<number, number>();
  let total = 0;
  for (let index = 0; index < count; index++) {
    const tag = u32();
    skip(4);
    const offset = u32();
    const size = u32();
    if (tables.has(tag)) throw new RangeError('The font has a table twice.');
    tables.set(tag, offset);
    // The renderer builds the first two anew when there are outlines, and leaves the other two out.
    if (tag !== GLYF && tag !== LOCA && tag !== HDMX && tag !== VDMX) total += size;
  }
  if (total > EXPANDED_LIMIT) throw new RangeError('The font tables are too large.');

  const outlines = tables.get(GLYF);
  if (outlines === undefined) {
    if (tables.has(LOCA)) throw new RangeError('The font has an outline index without outlines.');
    return;
  }
  let glyphs = tables.has(MAXP) ? view.getUint16(tables.get(MAXP)! + 4) : 0;
  at = outlines;
  while (glyphs-- > 0) {
    let contours = u16();
    if (contours === 0x7fff) {
      contours = u16();
      skip(8);
      if (contours >= 0x8000) throw new RangeError('A font outline is malformed.');
    }
    if (contours === 0) continue;
    let hasInstructions = true;
    if (contours < 0x8000) {
      let points = 1;
      while (contours-- > 0) points += short();
      const flags = at;
      skip(points);
      for (let point = flags; point < flags + points; point++) {
        const form = block[point]! & 127;
        skip(form < 84 ? 1 : form < 120 ? 2 : form < 124 ? 3 : 4);
      }
      short();
    } else {
      skip(8);
      let flags: number;
      do {
        flags = u16();
        skip(2 + (flags & 1 ? 4 : 2) + (flags & 128 ? 8 : flags & 64 ? 4 : flags & 8 ? 2 : 0));
      } while (flags & 32);
      hasInstructions = (flags & 256) !== 0;
      if (hasInstructions) short();
    }
    if (hasInstructions) short();
  }
}

/**
 * Decides which embedded fonts of a presentation the renderer gets: those it can unpack without
 * reserving more memory than they fill. It trusts the table sizes and point counts of a compressed font,
 * and those are readable only after unpacking its first block, so this repeats that step within a
 * budget for all fonts together. An uncompressed font is used as it is.
 */
export class EmbeddedFontAdmission {
  #fonts = FONT_LIMIT;
  #packed = PRESENTATION_LIMIT;
  #unpacked = PRESENTATION_LIMIT;

  admits(bytes: Uint8Array): boolean {
    this.#fonts--;
    this.#packed -= bytes.length;
    if (this.#fonts < 0 || this.#packed < 0) return false;
    try {
      if (!(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true) & 4)) return true;
      const font = packedFont(bytes);
      const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
      const version = view.getUint8(0);
      const [second, third] = [view.getUint32(3) & 0xffffff, view.getUint32(6) & 0xffffff];
      let declared = 0;
      // Each block starts with its length in 24 bits, after one bit for the runs in all but the first version.
      for (const start of [10, second, third]) {
        declared += (version === 1 ? view.getUint32(start - 1) : view.getUint32(start) >>> 7) & 0xffffff;
      }
      if (declared > FONT_BLOCKS_LIMIT) return false;
      this.#unpacked -= declared;
      if (this.#unpacked < 0) return false;
      assertTablesWithinLimits(unpackBlock(font.subarray(10, second), version));
      return true;
    } catch (error) {
      if (error instanceof RangeError) return false;
      throw error;
    }
  }
}
