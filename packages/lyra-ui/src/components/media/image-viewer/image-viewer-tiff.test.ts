import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { decodeTiffPage, hasTiffMagic, parseTiffDocument, renderTiffPageToObjectUrl } from './tiff-decoder.js';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { IMAGE_VIEWER_HIGHLIGHT_LIMIT, type LyraImageViewer } from '../../lr-image-viewer.js';
import '../../lr-image-viewer.js';

// -- Minimal synthetic TIFF writer supporting LE/BE, multi-page, strips/tiles, and codecs ---------

interface SyntheticIfdTag {
  tag: number;
  type: number; // 1 = BYTE, 3 = SHORT, 4 = LONG, 5 = RATIONAL, 6 = SBYTE, 7 = UNDEFINED, 8 = SSHORT, 9 = SLONG
  values: number[];
  rawCount?: number;
  rawDataOffset?: number;
}

interface SyntheticTiffPage {
  width: number;
  height: number;
  bitsPerSample: number[];
  compression: number;
  photometric: number;
  samplesPerPixel: number;
  planarConfig?: number;
  predictor?: number;
  rowsPerStrip?: number;
  strips?: Uint8Array[];
  tileWidth?: number;
  tileLength?: number;
  tiles?: Uint8Array[];
  colorMap?: number[];
  extraTags?: SyntheticIfdTag[];
  omitBitsPerSample?: boolean;
  widthTagType?: number;
  heightTagType?: number;
  compressionTagType?: number;
  samplesTagType?: number;
}

const SYNTHETIC_TYPE_SIZES: Readonly<Record<number, number>> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
};

function writeSyntheticTagValue(view: DataView, pos: number, type: number, val: number, littleEndian: boolean): void {
  if (type === 1 || type === 2 || type === 7) view.setUint8(pos, val & 0xff);
  else if (type === 6) view.setInt8(pos, val);
  else if (type === 3) view.setUint16(pos, val & 0xffff, littleEndian);
  else if (type === 8) view.setInt16(pos, val, littleEndian);
  else if (type === 4) view.setUint32(pos, val >>> 0, littleEndian);
  else if (type === 9) view.setInt32(pos, val, littleEndian);
  else if (type === 5) {
    view.setUint32(pos, val >>> 0, littleEndian);
    view.setUint32(pos + 4, 1, littleEndian);
  }
}

function buildTiff(pages: SyntheticTiffPage[], littleEndian = true): ArrayBuffer {
  interface BuiltPage {
    tags: SyntheticIfdTag[];
    blocks: Uint8Array[];
    isTiled: boolean;
  }

  const builtPages: BuiltPage[] = pages.map((page) => {
    const isTiled = Boolean(page.tiles && page.tileWidth && page.tileLength);
    const blocks = isTiled ? page.tiles! : (page.strips ?? []);
    const tags: SyntheticIfdTag[] = [
      { tag: 256, type: page.widthTagType ?? 4, values: [page.width] },
      { tag: 257, type: page.heightTagType ?? 4, values: [page.height] },
      { tag: 259, type: page.compressionTagType ?? 3, values: [page.compression] },
      { tag: 262, type: 3, values: [page.photometric] },
      { tag: 277, type: page.samplesTagType ?? 3, values: [page.samplesPerPixel] },
    ];
    if (!page.omitBitsPerSample) tags.push({ tag: 258, type: 3, values: page.bitsPerSample });
    if (page.planarConfig !== undefined) tags.push({ tag: 284, type: 3, values: [page.planarConfig] });
    if (page.predictor !== undefined) tags.push({ tag: 317, type: 3, values: [page.predictor] });
    if (page.colorMap) tags.push({ tag: 320, type: 3, values: page.colorMap });
    if (isTiled) {
      tags.push({ tag: 322, type: 4, values: [page.tileWidth!] });
      tags.push({ tag: 323, type: 4, values: [page.tileLength!] });
      tags.push({ tag: 324, type: 4, values: blocks.map(() => 0) }); // placeholder
      tags.push({ tag: 325, type: 4, values: blocks.map((b) => b.byteLength) });
    } else {
      tags.push({ tag: 273, type: 4, values: blocks.map(() => 0) }); // placeholder
      tags.push({ tag: 278, type: 4, values: [page.rowsPerStrip ?? page.height] });
      tags.push({ tag: 279, type: 4, values: blocks.map((b) => b.byteLength) });
    }
    if (page.extraTags) tags.push(...page.extraTags);
    tags.sort((a, b) => a.tag - b.tag);
    return { tags, blocks, isTiled };
  });

  // Compute layout: 8-byte header + per-page [blocks, extra tag data, IFD].
  let cursor = 8;
  const pageLayouts = builtPages.map((bp) => {
    const blockOffsets: number[] = [];
    for (const block of bp.blocks) {
      blockOffsets.push(cursor);
      cursor += block.byteLength;
    }
    const offsetTagId = bp.isTiled ? 324 : 273;
    const offsetTag = bp.tags.find((t) => t.tag === offsetTagId);
    if (offsetTag && offsetTag.rawDataOffset === undefined && offsetTag.rawCount === undefined) {
      offsetTag.values = blockOffsets;
    }

    const extraOffsets = new Map<SyntheticIfdTag, number>();
    for (const t of bp.tags) {
      if (t.rawDataOffset !== undefined || t.rawCount !== undefined) continue;
      const unitSize = SYNTHETIC_TYPE_SIZES[t.type] ?? 4;
      const total = t.values.length * unitSize;
      if (total > 4) {
        extraOffsets.set(t, cursor);
        cursor += total;
      }
    }
    const ifdOffset = cursor;
    cursor += 2 + bp.tags.length * 12 + 4;
    return { bp, blockOffsets, extraOffsets, ifdOffset };
  });

  const out = new Uint8Array(cursor);
  const view = new DataView(out.buffer);
  out.set(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d], 0);
  view.setUint16(2, 42, littleEndian);
  view.setUint32(4, pageLayouts[0]!.ifdOffset, littleEndian);

  pageLayouts.forEach((layout, pageIndex) => {
    layout.bp.blocks.forEach((block, idx) => {
      out.set(block, layout.blockOffsets[idx]!);
    });
    for (const t of layout.bp.tags) {
      const extraPos = layout.extraOffsets.get(t);
      if (extraPos !== undefined) {
        const unitSize = SYNTHETIC_TYPE_SIZES[t.type] ?? 4;
        t.values.forEach((val, idx) => {
          writeSyntheticTagValue(view, extraPos + idx * unitSize, t.type, val, littleEndian);
        });
      }
    }
    let pos = layout.ifdOffset;
    view.setUint16(pos, layout.bp.tags.length, littleEndian);
    pos += 2;
    for (const t of layout.bp.tags) {
      view.setUint16(pos, t.tag, littleEndian);
      view.setUint16(pos + 2, t.type, littleEndian);
      view.setUint32(pos + 4, t.rawCount ?? t.values.length, littleEndian);
      const extraPos = layout.extraOffsets.get(t);
      if (t.rawDataOffset !== undefined) {
        view.setUint32(pos + 8, t.rawDataOffset, littleEndian);
      } else if (extraPos !== undefined) {
        view.setUint32(pos + 8, extraPos, littleEndian);
      } else {
        const unitSize = SYNTHETIC_TYPE_SIZES[t.type] ?? 4;
        t.values.forEach((val, idx) => {
          writeSyntheticTagValue(view, pos + 8 + idx * unitSize, t.type, val, littleEndian);
        });
      }
      pos += 12;
    }
    const nextIfd = pageIndex + 1 < pageLayouts.length ? pageLayouts[pageIndex + 1]!.ifdOffset : 0;
    view.setUint32(pos, nextIfd, littleEndian);
  });

  return out.buffer;
}

function encodePackBits(input: Uint8Array): Uint8Array {
  // Simple encoder: emit repeat runs for runs >= 3, else literal runs.
  const out: number[] = [];
  let i = 0;
  while (i < input.length) {
    let run = 1;
    while (i + run < input.length && run < 128 && input[i + run] === input[i]) run += 1;
    if (run >= 3) {
      out.push((257 - run) & 0xff, input[i]!);
      i += run;
    } else {
      const start = i;
      let len = 0;
      while (i + len < input.length && len < 128) {
        if (i + len + 2 < input.length && input[i + len] === input[i + len + 1] && input[i + len] === input[i + len + 2]) {
          break;
        }
        len += 1;
      }
      out.push(len - 1);
      for (let k = 0; k < len; k += 1) out.push(input[start + k]!);
      i += len;
    }
  }
  return new Uint8Array(out);
}

function encodeTiffLzw(input: Uint8Array, options?: { omitEoi?: boolean }): Uint8Array {
  // Minimal MSB-first TIFF 6.0 LZW encoder with early-change bit-width increments.
  const bits: number[] = [];
  const pushCode = (code: number, width: number): void => {
    for (let b = width - 1; b >= 0; b -= 1) bits.push((code >>> b) & 1);
  };
  let width = 9;
  let nextCode = 258;
  const dict = new Map<string, number>();
  pushCode(256, width); // CLEAR
  let seq = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = String.fromCharCode(input[i]!);
    const combined = seq + ch;
    if (combined.length === 1 || dict.has(combined)) {
      seq = combined;
    } else {
      pushCode(seq.length === 1 ? seq.charCodeAt(0) : dict.get(seq)!, width);
      if (nextCode < 4096) {
        dict.set(combined, nextCode++);
        if (nextCode === 512 || nextCode === 1024 || nextCode === 2048) width += 1;
      }
      seq = ch;
    }
  }
  if (seq.length > 0) {
    pushCode(seq.length === 1 ? seq.charCodeAt(0) : dict.get(seq)!, width);
  }
  if (!options?.omitEoi) pushCode(257, width); // EOI
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i += 1) {
    if (bits[i]) bytes[i >>> 3]! |= 1 << (7 - (i & 7));
  }
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

async function encodeDeflate(input: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const done = writer.write(input as Uint8Array<ArrayBuffer>).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done: finished, value } = await reader.read();
    if (finished) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await done;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

describe('tiff-decoder unit tests', () => {
  it('decodes uncompressed RGB/RGBA, PackBits grayscale, LZW palette, Deflate + horizontal predictor, bilevel, CMYK, tiled, planar, and big-endian multi-page TIFFs', async () => {
    expect(hasTiffMagic(new Uint8Array([0x49, 0x49, 0x2a, 0x00]))).to.equal(true);
    expect(hasTiffMagic(new Uint8Array([0x4d, 0x4d, 0x00, 0x2a]))).to.equal(true);
    expect(hasTiffMagic(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).to.equal(false);

    // Page 1: 2x2 uncompressed RGBA (little-endian)
    const rgbaPixels = new Uint8Array([
      255, 0, 0, 255, 0, 255, 0, 128,
      0, 0, 255, 255, 255, 255, 0, 255,
    ]);
    // Page 2: 4x2 PackBits grayscale (BlackIsZero) with repeat run
    const grayPixels = new Uint8Array([10, 10, 10, 10, 200, 150, 100, 50]);
    // Page 3: 4x1 LZW palette (2 entries: red, blue)
    const palettePixels = new Uint8Array([0, 1, 0, 1]);
    const colorMap = [
      65535, 0, // R
      0, 0,     // G
      0, 65535, // B
    ];
    // Page 4: 3x1 Deflate RGB with horizontal predictor=2: actual [10,20,30], [30,50,70], [40,60,80]
    const diffRgb = new Uint8Array([10, 20, 30, 20, 30, 40, 10, 10, 10]);
    const deflateStrip = await encodeDeflate(diffRgb);
    // Page 5: 4x1 bilevel WhiteIsZero (bits 1010_0000 -> [black, white, black, white])
    const bilevelStrip = new Uint8Array([0b1010_0000]);
    // Page 6: 1x1 CMYK (pure cyan: C=255, M=0, Y=0, K=0 -> R=0, G=255, B=255)
    const cmykStrip = new Uint8Array([255, 0, 0, 0]);
    // Page 7: 2x2 tiled RGB (tileWidth=2, tileLength=2)
    const tileRgb = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // Page 8: 2x1 planar RGB (PlanarConfiguration=2, 3 separate planes)
    const planeR = new Uint8Array([11, 22]);
    const planeG = new Uint8Array([33, 44]);
    const planeB = new Uint8Array([55, 66]);
    // Page 9: 2x1 4-bit grayscale BlackIsZero ([0x0f] -> [0, 255])
    const gray4 = new Uint8Array([0x0f]);
    // Page 10: 2x1 16-bit grayscale with predictor=2 (LE): [0x00, 0x10], [0x00, 0x10] -> [0x1000, 0x2000] -> [16, 32]
    const gray16Diff = new Uint8Array([0x00, 0x10, 0x00, 0x10]);

    const leTiff = buildTiff([
      { width: 2, height: 2, bitsPerSample: [8, 8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 4, strips: [rgbaPixels] },
      { width: 4, height: 2, bitsPerSample: [8], compression: 32_773, photometric: 1, samplesPerPixel: 1, strips: [encodePackBits(grayPixels)] },
      { width: 4, height: 1, bitsPerSample: [8], compression: 5, photometric: 3, samplesPerPixel: 1, strips: [encodeTiffLzw(palettePixels)], colorMap },
      { width: 3, height: 1, bitsPerSample: [8, 8, 8], compression: 8, photometric: 2, samplesPerPixel: 3, predictor: 2, strips: [deflateStrip] },
      { width: 4, height: 1, bitsPerSample: [1], compression: 1, photometric: 0, samplesPerPixel: 1, strips: [bilevelStrip] },
      { width: 1, height: 1, bitsPerSample: [8, 8, 8, 8], compression: 1, photometric: 5, samplesPerPixel: 4, strips: [cmykStrip] },
      { width: 2, height: 2, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, tileWidth: 2, tileLength: 2, tiles: [tileRgb] },
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, planarConfig: 2, strips: [planeR, planeG, planeB] },
      { width: 2, height: 1, bitsPerSample: [4], compression: 1, photometric: 1, samplesPerPixel: 1, strips: [gray4] },
      { width: 2, height: 1, bitsPerSample: [16], compression: 1, photometric: 1, samplesPerPixel: 1, predictor: 2, strips: [gray16Diff] },
    ], true);

    const doc = parseTiffDocument(leTiff);
    expect(doc.pages.length).to.equal(10);

    const p0 = await decodeTiffPage(doc, 0);
    expect([...p0.rgba.subarray(0, 8)]).to.deep.equal([255, 0, 0, 255, 0, 255, 0, 128]);

    const p1 = await decodeTiffPage(doc, 1);
    expect([...p1.rgba.subarray(0, 4)]).to.deep.equal([10, 10, 10, 255]);
    expect([...p1.rgba.subarray(16, 20)]).to.deep.equal([200, 200, 200, 255]);

    const p2 = await decodeTiffPage(doc, 2);
    expect([...p2.rgba.subarray(0, 8)]).to.deep.equal([255, 0, 0, 255, 0, 0, 255, 255]);

    const p3 = await decodeTiffPage(doc, 3);
    expect([...p3.rgba]).to.deep.equal([10, 20, 30, 255, 30, 50, 70, 255, 40, 60, 80, 255]);

    const p4 = await decodeTiffPage(doc, 4);
    expect([...p4.rgba.subarray(0, 8)]).to.deep.equal([0, 0, 0, 255, 255, 255, 255, 255]);

    const p5 = await decodeTiffPage(doc, 5);
    expect([...p5.rgba]).to.deep.equal([0, 255, 255, 255]);

    const p6 = await decodeTiffPage(doc, 6);
    expect([...p6.rgba.subarray(0, 8)]).to.deep.equal([1, 2, 3, 255, 4, 5, 6, 255]);

    const p7 = await decodeTiffPage(doc, 7);
    expect([...p7.rgba]).to.deep.equal([11, 33, 55, 255, 22, 44, 66, 255]);

    const p8 = await decodeTiffPage(doc, 8);
    expect([...p8.rgba]).to.deep.equal([0, 0, 0, 255, 255, 255, 255, 255]);

    const p9 = await decodeTiffPage(doc, 9);
    expect([...p9.rgba]).to.deep.equal([16, 16, 16, 255, 32, 32, 32, 255]);

    // Big-endian TIFF
    const beTiff = buildTiff([
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array([12, 34, 56, 78, 90, 123])] },
    ], false);
    const beDoc = parseTiffDocument(beTiff);
    expect(beDoc.littleEndian).to.equal(false);
    const bePage = await decodeTiffPage(beDoc, 0);
    expect([...bePage.rgba]).to.deep.equal([12, 34, 56, 255, 78, 90, 123, 255]);
  });

  it('reads separate planes with the same colours as interleaved samples, in strips and tiles', async () => {
    const pages: [photometric: number, bits: number, planes: number[][], rgba: number[]][] = [
      [5, 8, [[255, 10], [0, 20], [0, 30], [0, 55]], [0, 255, 255, 255, 192, 184, 176, 255]],
      [1, 8, [[255, 7]], [255, 255, 255, 255, 7, 7, 7, 255]],
      [0, 8, [[255, 7]], [0, 0, 0, 255, 248, 248, 248, 255]],
      [1, 4, [[0x0f]], [0, 0, 0, 255, 255, 255, 255, 255]],
      [2, 8, [[1, 2], [3, 4], [5, 6], [7, 8]], [1, 3, 5, 7, 2, 4, 6, 8]],
    ];
    for (const [photometric, bits, planes, rgba] of pages) {
      const page = { width: 2, height: 1, bitsPerSample: planes.map(() => bits), compression: 1, photometric,
        samplesPerPixel: planes.length, planarConfig: 2 };
      const blocks = planes.map(plane => new Uint8Array(plane));
      const doc = parseTiffDocument(buildTiff([
        { ...page, strips: blocks },
        { ...page, tileWidth: 2, tileLength: 1, tiles: blocks },
      ]));
      for (const index of [0, 1]) {
        expect([...(await decodeTiffPage(doc, index)).rgba], `${photometric}/${bits} page ${index}`).to.deep.equal(rgba);
      }
    }
  });

  it('fails cleanly on every malformed or unsupported page and pads a short strip', async () => {
    const base = { width: 2, height: 1, bitsPerSample: [8], compression: 1, photometric: 1, samplesPerPixel: 1 };
    const page = (overrides: Partial<SyntheticTiffPage>) => parseTiffDocument(buildTiff([{ ...base, strips: [new Uint8Array([9, 9])], ...overrides }]));
    const failure = async (doc: ReturnType<typeof parseTiffDocument>, index = 0): Promise<string> => {
      try {
        await decodeTiffPage(doc, index);
        return 'decoded';
      } catch (error) {
        return (error as Error).message;
      }
    };
    expect([...(await decodeTiffPage(page({ strips: [new Uint8Array([7])] }), 0)).rgba]).to.deep.equal([7, 7, 7, 255, 0, 0, 0, 255]);

    const doc = page({});
    const patched = (patch: Record<string, unknown>) => ({ ...doc, pages: [{ ...doc.pages[0]!, ...patch }] }) as typeof doc;
    const tile = { tileOffsets: [8], tileByteCounts: [2], tileWidth: 2, tileLength: 1 };
    const oversizedDeflate = await encodeDeflate(new Uint8Array(4_096));
    const outcomes = await Promise.all([
      failure(doc, 5), failure(page({ bitsPerSample: [2] })), failure(page({ photometric: 8 })),
      failure(patched({ stripOffsets: [] })), failure(patched({ stripOffsets: [1e9] })),
      failure(patched({ ...tile, tileByteCounts: [] })), failure(patched({ ...tile, tileOffsets: [1e9] })),
      failure(page({ compression: 5, strips: [new Uint8Array([0x80, 0x4b, 0x00, 0x00])] })),
      failure(page({ compression: 5, strips: [new Uint8Array([0x80, 0x40, 0x80, 0x00])] })),
      failure(page({ compression: 8, strips: [oversizedDeflate] })),
    ]);
    expect(outcomes).not.to.include('decoded');
    expect(outcomes[1]).to.match(/BitsPerSample/);
    expect(outcomes[2]).to.match(/Photometric/);
    expect(outcomes[7]).to.match(/LZW code/);
    expect(outcomes[8]).to.match(/LZW sequence/);
    expect(outcomes[9]).to.match(/exceeds expected/);

    expect(() => page({ samplesPerPixel: 9 })).to.throw();
    const crowded = buildTiff([{ ...base, strips: [new Uint8Array([9, 9])] }]);
    const view = new DataView(crowded);
    view.setUint16(view.getUint32(4, true), 65_535, true);
    expect(() => parseTiffDocument(crowded)).to.throw(LyraResourceLimitError);
    const outside = buildTiff([{ ...base, strips: [new Uint8Array([9, 9])] }]);
    new DataView(outside).setUint32(4, outside.byteLength - 1, true);
    expect(() => parseTiffDocument(outside)).to.throw();
  });

  it('rejects corrupt TIFFs, IFD cycles, oversized dimensions, excessive pages, and unsupported codecs', async () => {
    expect(() => parseTiffDocument(new Uint8Array([1, 2, 3, 4]).buffer)).to.throw();

    // IFD cycle: page 0 next-IFD points back to itself
    const cyclic = new Uint8Array(buildTiff([
      { width: 1, height: 1, bitsPerSample: [8], compression: 1, photometric: 1, samplesPerPixel: 1, strips: [new Uint8Array([42])] },
    ]));
    const cView = new DataView(cyclic.buffer);
    const ifd0 = cView.getUint32(4, true);
    const count0 = cView.getUint16(ifd0, true);
    cView.setUint32(ifd0 + 2 + count0 * 12, ifd0, true);
    expect(() => parseTiffDocument(cyclic.buffer)).to.throw(/Cyclic/i);

    // Oversized dimensions (> 16,384)
    const hugeDim = buildTiff([
      { width: 20_000, height: 1, bitsPerSample: [8], compression: 1, photometric: 1, samplesPerPixel: 1, strips: [new Uint8Array([0])] },
    ]);
    expect(() => parseTiffDocument(hugeDim)).to.throw(LyraResourceLimitError);

    // Excessive page count (> 200 pages)
    const manyPages = Array.from({ length: 201 }, () => ({
      width: 1,
      height: 1,
      bitsPerSample: [8],
      compression: 1,
      photometric: 1,
      samplesPerPixel: 1,
      strips: [new Uint8Array([0])],
    }));
    expect(() => parseTiffDocument(buildTiff(manyPages))).to.throw(LyraResourceLimitError);

    // Unsupported compression (e.g. JPEG = 7)
    const unsupportedDoc = parseTiffDocument(buildTiff([
      { width: 1, height: 1, bitsPerSample: [8], compression: 7, photometric: 1, samplesPerPixel: 1, strips: [new Uint8Array([0])] },
    ]));
    let caught: unknown;
    try {
      await decodeTiffPage(unsupportedDoc, 0);
    } catch (error) {
      caught = error;
    }
    expect(caught).to.be.instanceOf(Error);
  });

  it('handles signed/byte/rational/unknown/empty IFD tags, single-entry BitsPerSample, oversized tag counts, and empty/huge TIFFs', async () => {
    expect(hasTiffMagic(new Uint8Array([0x49, 0x49]))).to.equal(false);

    // Oversized buffer (> 25 MiB)
    expect(() => parseTiffDocument(new ArrayBuffer(25 * 1024 * 1024 + 1))).to.throw(LyraResourceLimitError);

    // Valid header pointing to IFD offset 0 (no pages)
    const noPages = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x00, 0x00, 0x00, 0x00]);
    expect(() => parseTiffDocument(noPages.buffer)).to.throw(/no pages/i);

    // Truncated IFD entries extending past EOF (entryCount=2 but only 12 bytes remain)
    const truncatedIfd = new Uint8Array(24);
    const tView = new DataView(truncatedIfd.buffer);
    truncatedIfd.set([0x49, 0x49, 0x2a, 0x00], 0);
    tView.setUint32(4, 8, true);
    tView.setUint16(8, 2, true);
    expect(() => parseTiffDocument(truncatedIfd.buffer)).to.throw(/malformed/i);

    // Tag types: SSHORT width (type 8), SLONG height (type 9), SBYTE compression (type 6),
    // BYTE samplesPerPixel (type 1), UNDEFINED predictor (type 7), RATIONAL rowsPerStrip (type 5 -> 0 -> height),
    // unknown tag 270 skipped, single-value BitsPerSample broadcast to 3 channels.
    const rgb = new Uint8Array([10, 20, 30, 40, 50, 60]);
    const typedTiff = buildTiff([{
      width: 2,
      height: 1,
      widthTagType: 8,
      heightTagType: 9,
      compressionTagType: 6,
      samplesTagType: 1,
      bitsPerSample: [8],
      compression: 1,
      photometric: 2,
      samplesPerPixel: 3,
      strips: [rgb],
      extraTags: [
        { tag: 270, type: 2, values: [65, 66, 67, 0] }, // ImageDescription (unknown tag -> skipped)
        { tag: 278, type: 5, values: [1] }, // RATIONAL -> readTagNumbers yields [0] -> falls back to height
        { tag: 317, type: 7, values: [1] }, // UNDEFINED predictor=1
      ],
    }]);
    const typedDoc = parseTiffDocument(typedTiff);
    expect(typedDoc.pages[0]!.bitsPerSample).to.deep.equal([8, 8, 8]);
    expect(typedDoc.pages[0]!.rowsPerStrip).to.equal(1);
    const typedDecoded = await decodeTiffPage(typedDoc, 0);
    expect([...typedDecoded.rgba]).to.deep.equal([10, 20, 30, 255, 40, 50, 60, 255]);

    // Zero-count and unknown-type tags return empty arrays (first defaults to 0; empty bitsPerSample defaults to 8).
    const emptyTagTiff = buildTiff([{
      width: 1,
      height: 1,
      bitsPerSample: [],
      omitBitsPerSample: true,
      compression: 1,
      photometric: 1,
      samplesPerPixel: 1,
      strips: [new Uint8Array([99])],
      extraTags: [
        { tag: 258, type: 3, values: [], rawCount: 0 },
        { tag: 278, type: 99, values: [1] }, // unknown TIFF field type
      ],
    }]);
    const emptyTagDoc = parseTiffDocument(emptyTagTiff);
    expect(emptyTagDoc.pages[0]!.bitsPerSample).to.deep.equal([]);
    const emptyTagDecoded = await decodeTiffPage(emptyTagDoc, 0);
    expect([...emptyTagDecoded.rgba]).to.deep.equal([99, 99, 99, 255]);

    // Zero dimensions
    const zeroDim = buildTiff([{
      width: 0,
      height: 2,
      bitsPerSample: [8],
      compression: 1,
      photometric: 1,
      samplesPerPixel: 1,
      strips: [new Uint8Array([0])],
    }]);
    expect(() => parseTiffDocument(zeroDim)).to.throw(/dimensions/i);

    // Out-of-bounds out-of-line tag data offset
    const oobTag = buildTiff([{
      width: 1,
      height: 1,
      bitsPerSample: [8],
      compression: 1,
      photometric: 1,
      samplesPerPixel: 1,
      strips: [new Uint8Array([0])],
      extraTags: [{ tag: 273, type: 4, values: [0, 0], rawCount: 2, rawDataOffset: 99_999 }],
    }]);
    expect(() => parseTiffDocument(oobTag)).to.throw(/malformed/i);

    // Oversized ColorMap count (> 3 * 65_536) and StripOffsets count (> 65_536)
    const hugeColorMap = buildTiff([{
      width: 1,
      height: 1,
      bitsPerSample: [8],
      compression: 1,
      photometric: 3,
      samplesPerPixel: 1,
      strips: [new Uint8Array([0])],
      extraTags: [{ tag: 320, type: 3, values: [], rawCount: 3 * 65_536 + 1, rawDataOffset: 8 }],
    }]);
    expect(() => parseTiffDocument(hugeColorMap)).to.throw(LyraResourceLimitError);

    const hugeStrips = buildTiff([{
      width: 1,
      height: 1,
      bitsPerSample: [8],
      compression: 1,
      photometric: 1,
      samplesPerPixel: 1,
      strips: [new Uint8Array([0])],
      extraTags: [{ tag: 273, type: 4, values: [], rawCount: 65_537, rawDataOffset: 8 }],
    }]);
    expect(() => parseTiffDocument(hugeStrips)).to.throw(LyraResourceLimitError);
  });

  it('decodes LZW KwKwK, 10-bit early-change transitions, EOI/truncated LZW, PackBits no-op/errors, legacy Deflate, BE 16-bit, tiled planar/predictor, and sample-padding edge cases', async () => {
    // LZW KwKwK (repeated byte run triggers code === tableSize with prevCode >= 0) + short stream hitting EOI
    const kwkwkData = new Uint8Array([65, 65, 65, 65, 65, 65]);
    const lzwKwkwkDoc = parseTiffDocument(buildTiff([
      { width: 8, height: 1, bitsPerSample: [8], compression: 5, photometric: 1, samplesPerPixel: 1, strips: [encodeTiffLzw(kwkwkData)] },
      { width: 8, height: 1, bitsPerSample: [8], compression: 5, photometric: 1, samplesPerPixel: 1, strips: [encodeTiffLzw(kwkwkData, { omitEoi: true })] },
    ]));
    const kwPage = await decodeTiffPage(lzwKwkwkDoc, 0);
    expect([...kwPage.rgba.subarray(0, 24)]).to.deep.equal([
      65, 65, 65, 255, 65, 65, 65, 255, 65, 65, 65, 255,
      65, 65, 65, 255, 65, 65, 65, 255, 65, 65, 65, 255,
    ]);
    expect([...kwPage.rgba.subarray(24, 32)]).to.deep.equal([0, 0, 0, 255, 0, 0, 0, 255]);
    const truncLzwPage = await decodeTiffPage(lzwKwkwkDoc, 1);
    expect([...truncLzwPage.rgba.subarray(0, 24)]).to.deep.equal([...kwPage.rgba.subarray(0, 24)]);

    // LZW crossing 9->10 and 10->11 bit widths (tableSize === 511 and 1023) with high-entropy pattern
    const wideData = new Uint8Array(1_800);
    for (let i = 0; i < wideData.length; i += 1) wideData[i] = (i * 73 + ((i * i) >>> 3) + (i >>> 1)) & 0xff;
    const wideDoc = parseTiffDocument(buildTiff([
      { width: 1_800, height: 1, bitsPerSample: [8], compression: 5, photometric: 1, samplesPerPixel: 1, strips: [encodeTiffLzw(wideData)] },
    ]));
    const widePage = await decodeTiffPage(wideDoc, 0);
    for (let i = 0; i < wideData.length; i += 1) {
      expect(widePage.rgba[i * 4]).to.equal(wideData[i]);
    }

    // PackBits with 0x80 no-op byte, plus truncated literal and repeat runs
    const packNoOp = new Uint8Array([0x80, 0x01, 42, 84]); // noop, then 2 literals
    const packDoc = parseTiffDocument(buildTiff([
      { width: 2, height: 1, bitsPerSample: [8], compression: 32_773, photometric: 1, samplesPerPixel: 1, strips: [packNoOp] },
      { width: 4, height: 1, bitsPerSample: [8], compression: 32_773, photometric: 1, samplesPerPixel: 1, strips: [new Uint8Array([5, 1])] }, // truncated literal
      { width: 4, height: 1, bitsPerSample: [8], compression: 32_773, photometric: 1, samplesPerPixel: 1, strips: [new Uint8Array([0xfe])] }, // truncated repeat
    ]));
    const packOk = await decodeTiffPage(packDoc, 0);
    expect([...packOk.rgba]).to.deep.equal([42, 42, 42, 255, 84, 84, 84, 255]);
    for (const badIdx of [1, 2]) {
      let msg = '';
      try { await decodeTiffPage(packDoc, badIdx); } catch (err) { msg = (err as Error).message; }
      expect(msg).to.match(/Truncated PackBits/);
    }

    // Legacy Deflate (32946), Grayscale+Alpha (spp=2), Planar RGBA (planarConfig=2, spp=4),
    // Tiled with predictor=2, Tiled planar RGB, and incomplete tile metadata falling back to strip error
    const legacyDeflate = await encodeDeflate(new Uint8Array([50, 200, 100, 128]));
    const tiledPred = new Uint8Array([10, 20, 30, 5, 5, 5]); // 2x1 RGB with predictor=2 -> [10,20,30], [15,25,35]
    const miscDoc = parseTiffDocument(buildTiff([
      { width: 2, height: 1, bitsPerSample: [8, 8], compression: 32_946, photometric: 1, samplesPerPixel: 2, strips: [legacyDeflate] },
      { width: 1, height: 1, bitsPerSample: [8, 8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 4, planarConfig: 2, strips: [new Uint8Array([11]), new Uint8Array([22]), new Uint8Array([33]), new Uint8Array([44])] },
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, predictor: 2, tileWidth: 2, tileLength: 1, tiles: [tiledPred] },
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, planarConfig: 2, tileWidth: 2, tileLength: 1, tiles: [new Uint8Array([1, 2]), new Uint8Array([3, 4]), new Uint8Array([5, 6])] },
      // Underspecified RGB (spp=1) at 8-bit, 16-bit, 4-bit, 1-bit to exercise readSampleValue bounds fallbacks
      { width: 1, height: 1, bitsPerSample: [8], compression: 1, photometric: 2, samplesPerPixel: 1, strips: [new Uint8Array([77])] },
      { width: 1, height: 1, bitsPerSample: [16], compression: 1, photometric: 2, samplesPerPixel: 1, strips: [new Uint8Array([0x00, 0x33])] },
      { width: 2, height: 1, bitsPerSample: [4], compression: 1, photometric: 2, samplesPerPixel: 1, strips: [new Uint8Array([0x5a])] },
      { width: 8, height: 1, bitsPerSample: [1], compression: 1, photometric: 2, samplesPerPixel: 1, strips: [new Uint8Array([0x80])] },
      // Tile offsets with tileWidth=0 falls back to strip validation and throws missing strip data
      { width: 1, height: 1, bitsPerSample: [8], compression: 1, photometric: 1, samplesPerPixel: 1, strips: [], extraTags: [{ tag: 324, type: 4, values: [8] }, { tag: 325, type: 4, values: [1] }] },
    ]));
    expect([...(await decodeTiffPage(miscDoc, 0)).rgba]).to.deep.equal([50, 50, 50, 200, 100, 100, 100, 128]);
    expect([...(await decodeTiffPage(miscDoc, 1)).rgba]).to.deep.equal([11, 22, 33, 44]);
    expect([...(await decodeTiffPage(miscDoc, 2)).rgba]).to.deep.equal([10, 20, 30, 255, 15, 25, 35, 255]);
    expect([...(await decodeTiffPage(miscDoc, 3)).rgba]).to.deep.equal([1, 3, 5, 255, 2, 4, 6, 255]);
    expect([...(await decodeTiffPage(miscDoc, 4)).rgba]).to.deep.equal([77, 0, 0, 255]);
    expect([...(await decodeTiffPage(miscDoc, 5)).rgba]).to.deep.equal([0x33, 0, 0, 255]);
    expect([...(await decodeTiffPage(miscDoc, 6)).rgba.subarray(4, 8)]).to.deep.equal([0x0a, 0, 0, 255]);
    expect([...(await decodeTiffPage(miscDoc, 7)).rgba.subarray(28, 32)]).to.deep.equal([0, 0, 0, 255]);
    let missingStripErr = '';
    try { await decodeTiffPage(miscDoc, 8); } catch (err) { missingStripErr = (err as Error).message; }
    expect(missingStripErr).to.match(/missing strip data/i);

    // Big-endian 16-bit grayscale with horizontal predictor=2: [0x10, 0x00], [0x05, 0x00] -> 0x1000, 0x1500 -> [16, 21]
    const be16Doc = parseTiffDocument(buildTiff([
      { width: 2, height: 1, bitsPerSample: [16], compression: 1, photometric: 1, samplesPerPixel: 1, predictor: 2, strips: [new Uint8Array([0x10, 0x00, 0x05, 0x00])] },
    ], false));
    expect([...(await decodeTiffPage(be16Doc, 0)).rgba]).to.deep.equal([16, 16, 16, 255, 21, 21, 21, 255]);
  });

  it('validates renderTiffPageToObjectUrl browsing-context, canvas-context, and encoding failures', async () => {
    const sample = { width: 1, height: 1, rgba: new Uint8ClampedArray([255, 0, 0, 255]) };
    const url = await renderTiffPageToObjectUrl(sample, document);
    try {
      expect(url.startsWith('blob:')).to.equal(true);
    } finally {
      URL.revokeObjectURL(url);
    }

    // Windowless document (defaultView === null)
    const detachedDoc = document.implementation.createHTMLDocument('detached');
    let noViewMsg = '';
    try { await renderTiffPageToObjectUrl(sample, detachedDoc); } catch (err) { noViewMsg = (err as Error).message; }
    expect(noViewMsg).to.match(/browsing context/i);

    // Canvas 2D context unavailable
    const noCtxDoc = {
      defaultView: window,
      createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    } as unknown as Document;
    let noCtxMsg = '';
    try { await renderTiffPageToObjectUrl(sample, noCtxDoc); } catch (err) { noCtxMsg = (err as Error).message; }
    expect(noCtxMsg).to.match(/Canvas 2D context/i);

    // Canvas toBlob returns null
    const origToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb) { cb(null); };
    try {
      let encodeMsg = '';
      try { await renderTiffPageToObjectUrl(sample, document); } catch (err) { encodeMsg = (err as Error).message; }
      expect(encodeMsg).to.match(/Failed to encode/i);
    } finally {
      HTMLCanvasElement.prototype.toBlob = origToBlob;
    }
  });
});

describe('lr-image-viewer TIFF and multi-page navigation', () => {
  it('renders a single-page TIFF without page controls and supports multi-page TIFF navigation with Previous/Next', async () => {
    const page1 = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0]);
    const page2 = new Uint8Array([0, 0, 0, 255, 255, 255]);
    const singleTiff = buildTiff([
      { width: 2, height: 2, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [page1] },
    ]);
    const multiTiff = buildTiff([
      { width: 2, height: 2, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [page1] },
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [page2] },
    ]);

    const original = window.fetch;
    try {
      // Single-page TIFF: loads natively via lazy decoder, no page buttons shown.
      window.fetch = async () => new Response(singleTiff, { headers: { 'content-type': 'image/tiff' } });
      const el = await fixture<LyraImageViewer>(html`<lr-image-viewer name="scan.tif"></lr-image-viewer>`);
      const firstLoad = oneEvent(el, 'lr-load') as Promise<CustomEvent<{ naturalWidth: number; naturalHeight: number }>>;
      el.src = 'https://example.test/scan.tif';
      const firstEvent = await firstLoad;
      expect(firstEvent.detail).to.deep.equal({ naturalWidth: 2, naturalHeight: 2 });
      expect(el.shadowRoot!.querySelector('[part="previous-page"]') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="next-page"]') === null).to.equal(true);

      // Multi-page TIFF: shows Previous/Next and Page 1 of 2, navigates to Page 2 of 2 (2x1) and back.
      window.fetch = async () => new Response(multiTiff, { headers: { 'content-type': 'image/tiff' } });
      const multiLoad = oneEvent(el, 'lr-load') as Promise<CustomEvent<{ naturalWidth: number; naturalHeight: number }>>;
      el.src = 'https://example.test/multipage.tiff';
      const multiEvent = await multiLoad;
      expect(multiEvent.detail).to.deep.equal({ naturalWidth: 2, naturalHeight: 2 });

      const prevBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-page"]')!;
      const nextBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!;
      const pageCount = el.shadowRoot!.querySelector<HTMLElement>('[part="page-count"]')!;
      expect(prevBtn.disabled).to.equal(true);
      expect(nextBtn.disabled).to.equal(false);
      expect(pageCount.textContent).to.equal('Page 1 of 2');

      const page2Load = oneEvent(el, 'lr-load') as Promise<CustomEvent<{ naturalWidth: number; naturalHeight: number }>>;
      nextBtn.click();
      const page2Event = await page2Load;
      expect(page2Event.detail).to.deep.equal({ naturalWidth: 2, naturalHeight: 1 });
      expect(prevBtn.disabled).to.equal(false);
      expect(nextBtn.disabled).to.equal(true);
      expect(pageCount.textContent).to.equal('Page 2 of 2');

      const backLoad = oneEvent(el, 'lr-load');
      prevBtn.click();
      await backLoad;
      expect(pageCount.textContent).to.equal('Page 1 of 2');
    } finally {
      window.fetch = original;
    }
  });

  it('keeps the regions of a multi-page TIFF on their pages', async () => {
    const pageOf = (value: number): SyntheticTiffPage => ({ width: 40, height: 40, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(4800).fill(value)] });
    const original = window.fetch;
    window.fetch = async () => new Response(buildTiff([pageOf(40), pageOf(120), pageOf(200)]), { headers: { 'content-type': 'image/tiff' } });
    try {
      const rect = { x: 10, y: 10, width: 40, height: 40 };
      const el = await fixture<LyraImageViewer>(html`<lr-image-viewer name="scan.tif" annotatable></lr-image-viewer>`);
      const seam = el as unknown as { anchorTimeoutMs: number; anchorRetryIntervalMs: number };
      seam.anchorRetryIntervalMs = 20;
      el.highlights = [
        { id: 'one', anchor: { kind: 'region', page: 1, rect } },
        { id: 'three', anchor: { kind: 'region', page: 3, rect } },
        { id: 'every', anchor: { kind: 'region', rect } },
      ];
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/regions.tif';
      await loaded;
      await el.updateComplete;
      const shown = () => [
        el.shadowRoot!.querySelector('[part="page-count"]')!.textContent,
        ...[...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight"]')].map((button) => button.dataset['highlightId']),
      ];
      expect(shown()).to.deep.equal(['Page 1 of 3', 'one', 'every']);

      expect(await el.scrollToAnchor({ kind: 'region', page: 3, rect })).to.equal(true);
      expect(shown()).to.deep.equal(['Page 3 of 3', 'three', 'every']);
      expect(await el.scrollToAnchor('one')).to.equal(true);
      expect(shown()).to.deep.equal(['Page 1 of 3', 'one', 'every']);

      const next = oneEvent(el, 'lr-load');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
      await next;
      await el.updateComplete;
      const created = oneEvent(el, 'lr-annotation-create');
      const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
      for (let press = 0; press < 2; press++) {
        wrapper.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
        await el.updateComplete;
      }
      expect((await created).detail.anchor.page).to.equal(2);

      seam.anchorTimeoutMs = 0;
      for (const page of [0, 1.5, 4]) expect(await el.scrollToAnchor({ kind: 'region', page, rect }), `page ${page}`).to.equal(false);
      expect(shown()).to.deep.equal(['Page 2 of 3', 'every']);

      // An image without pages of its own can be the page that the citation names.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 40;
      const single = oneEvent(el, 'lr-load');
      el.name = 'scan.png';
      el.src = canvas.toDataURL();
      await single;
      await el.updateComplete;
      seam.anchorTimeoutMs = 2000;
      expect(await el.scrollToAnchor({ kind: 'region', page: 3, rect })).to.equal(true);
      expect(el.shadowRoot!.querySelectorAll('[part="highlight"]').length).to.equal(3);
    } finally {
      window.fetch = original;
    }
  });

  it('keeps the current TIFF page when a newer jump there overtakes a page decode', async () => {
    const bytes = buildTiff([40, 41, 42].map((width) => ({
      width, height: 40, bitsPerSample: [8], compression: 1, photometric: 1, samplesPerPixel: 1,
      strips: [new Uint8Array(width * 40)],
    })));
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
    const loaded = oneEvent(el, 'lr-load');
    el.src = `data:image/tiff;base64,${arrayBufferToBase64(bytes)}`;
    await loaded;
    const rect = { x: 10, y: 10, width: 40, height: 40 };
    const encode = HTMLCanvasElement.prototype.toBlob;
    let resume: (() => void) | undefined;
    try {
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        if (this.width === 42 && this.height === 40) resume = () => encode.call(this, callback, type, quality);
        else encode.call(this, callback, type, quality);
      };
      const older = el.scrollToAnchor({ kind: 'region', page: 3, rect });
      await waitUntil(() => !!resume, 'page three reached the encoder');
      const newer = await el.scrollToAnchor({ kind: 'region', page: 1, rect });
      resume!();
      expect([await older, newer]).to.deep.equal([false, true]);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="page-count"]')!.textContent).to.equal('Page 1 of 3');
    } finally {
      HTMLCanvasElement.prototype.toBlob = encode;
    }
  });

  it('sniffs TIFF magic bytes from a nameless blob: URL and fails closed on corrupt TIFF input', async () => {
    const tiffBytes = buildTiff([
      { width: 3, height: 2, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(18).fill(128)] },
    ]);
    const blobUrl = URL.createObjectURL(new Blob([tiffBytes], { type: 'application/octet-stream' }));
    const original = window.fetch;
    try {
      const el = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
      const loaded = oneEvent(el, 'lr-load') as Promise<CustomEvent<{ naturalWidth: number; naturalHeight: number }>>;
      el.src = blobUrl;
      const ev = await loaded;
      expect(ev.detail).to.deep.equal({ naturalWidth: 3, naturalHeight: 2 });

      // Corrupt TIFF fails closed with localized error state and lr-render-error.
      window.fetch = async () => new Response(new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0xff, 0xff]), {
        headers: { 'content-type': 'image/tiff' },
      });
      const failed = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/corrupt.tiff';
      await failed;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'tiff error');
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('The image failed to load.');
    } finally {
      URL.revokeObjectURL(blobUrl);
      window.fetch = original;
    }
  });

  it('loads data:image/tiff URLs, sniffs big-endian TIFF blobs, and fails closed on non-TIFF blobs, HTTP errors, and unfetchable iframe relative URLs', async () => {
    const leTiff = buildTiff([
      { width: 2, height: 2, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(12).fill(90)] },
    ], true);
    const beTiff = buildTiff([
      { width: 3, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(9).fill(180)] },
    ], false);
    const dataUrl = `data:image/tiff;base64,${arrayBufferToBase64(leTiff)}`;
    const beBlobUrl = URL.createObjectURL(new Blob([beTiff], { type: 'application/octet-stream' }));
    const shortBlobUrl = URL.createObjectURL(new Blob([new Uint8Array([0x01, 0x02])], { type: 'application/octet-stream' }));
    const bogusBlobUrl = URL.createObjectURL(new Blob([new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05])], { type: 'application/octet-stream' }));
    const originalFetch = window.fetch;
    try {
      const el = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);

      // data:image/tiff URL triggers direct TIFF decoding without a filename hint.
      const dataLoaded = oneEvent(el, 'lr-load') as Promise<CustomEvent<{ naturalWidth: number; naturalHeight: number }>>;
      el.src = dataUrl;
      expect((await dataLoaded).detail).to.deep.equal({ naturalWidth: 2, naturalHeight: 2 });

      // Nameless blob: URL with big-endian TIFF magic (MM\0*)
      const beLoaded = oneEvent(el, 'lr-load') as Promise<CustomEvent<{ naturalWidth: number; naturalHeight: number }>>;
      el.src = beBlobUrl;
      expect((await beLoaded).detail).to.deep.equal({ naturalWidth: 3, naturalHeight: 1 });

      // Nameless blob: URL shorter than 4 bytes fails closed (hasTiffHeaderBytes < 4)
      const shortErr = oneEvent(el, 'lr-render-error');
      el.src = shortBlobUrl;
      await shortErr;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'short blob error');

      // Nameless blob: URL >= 4 non-TIFF bytes fails closed (requireMagic && !hasTiffHeaderBytes)
      const bogusErr = oneEvent(el, 'lr-render-error');
      el.src = bogusBlobUrl;
      await bogusErr;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'bogus blob error');

      // HTTP non-OK status on a .tif URL fails closed with lr-render-error
      let dropped = false;
      window.fetch = async () => new Response(new ReadableStream({ cancel() { dropped = true; } }), { status: 404 });
      const httpErr = oneEvent(el, 'lr-render-error') as Promise<CustomEvent<{ error: unknown }>>;
      el.src = 'https://example.test/missing.tif?v=1';
      const httpEv = await httpErr;
      expect((httpEv.detail.error as Error).message).to.match(/HTTP 404/);
      expect(dropped, 'the refused answer is not downloaded').to.equal(true);

      // Relative .tif URL inside an iframe with an unresolvable about:blank base cannot resolve an owner fetch target -> fails closed.
      const iframe = await fixture<HTMLIFrameElement>(html`<iframe srcdoc="<!doctype html><head><base href='about:blank'></head><body></body>"></iframe>`);
      // The frame starts with an empty document that the srcdoc one replaces: only the latter has a base.
      await waitUntil(() => iframe.contentDocument?.readyState === 'complete' && iframe.contentDocument.querySelector('base') !== null, 'iframe ready');
      const iframeDoc = iframe.contentDocument!;
      const framedViewer = document.createElement('lr-image-viewer') as LyraImageViewer;
      iframeDoc.adoptNode(framedViewer);
      let framedError = false;
      framedViewer.addEventListener('lr-render-error', () => { framedError = true; });
      iframeDoc.body.append(framedViewer);
      framedViewer.src = 'relative-scan.tif';
      await waitUntil(() => framedError && framedViewer.shadowRoot?.querySelector('[part="error"]') !== null, 'iframe unfetchable tiff error');
      expect(framedError).to.equal(true);
    } finally {
      URL.revokeObjectURL(beBlobUrl);
      URL.revokeObjectURL(shortBlobUrl);
      URL.revokeObjectURL(bogusBlobUrl);
      window.fetch = originalFetch;
    }
  });

  it('reloads a TIFF across disconnect/reconnect and handles page-decode failures and stale cancellation cleanly', async () => {
    const deflateStrip = await encodeDeflate(new Uint8Array([10, 20, 30, 40, 50, 60]));
    const goodTiff = buildTiff([
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 8, photometric: 2, samplesPerPixel: 3, strips: [deflateStrip] },
    ]);
    // Multi-page TIFF where page 1 is valid and page 2 has an unsupported compression (7)
    const badPage2Tiff = buildTiff([
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(6).fill(100)] },
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 7, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(6)] },
    ]);
    // Multi-page TIFF where page 2 is corrupt Deflate (fails asynchronously)
    const badDeflatePage2Tiff = buildTiff([
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(6).fill(120)] },
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 8, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array([0xff, 0xff, 0xff])] },
    ]);
    // 2-page valid Deflate TIFF for stale page-switch race
    const multiDeflateTiff = buildTiff([
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 1, photometric: 2, samplesPerPixel: 3, strips: [new Uint8Array(6).fill(80)] },
      { width: 2, height: 1, bitsPerSample: [8, 8, 8], compression: 8, photometric: 2, samplesPerPixel: 3, strips: [deflateStrip] },
    ]);

    const originalFetch = window.fetch;
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    const originalRevoke = URL.revokeObjectURL;
    try {
      // 1. Disconnect and reconnect reloads the TIFF cleanly.
      let fetchCalls = 0;
      window.fetch = async () => {
        fetchCalls += 1;
        return new Response(goodTiff, { headers: { 'content-type': 'image/tiff' } });
      };
      const container = await fixture<HTMLDivElement>(html`<div></div>`);
      const el = document.createElement('lr-image-viewer') as LyraImageViewer;
      el.src = 'https://example.test/reconnect.tif';
      const firstLoad = oneEvent(el, 'lr-load');
      container.append(el);
      await firstLoad;
      expect(fetchCalls).to.equal(1);

      el.remove();
      const secondLoad = oneEvent(el, 'lr-load');
      container.append(el);
      await secondLoad;
      expect(fetchCalls).to.equal(2);

      // 2. Page 2 decode error transitions cleanly to error state and emits lr-render-error.
      window.fetch = async () => new Response(badPage2Tiff, { headers: { 'content-type': 'image/tiff' } });
      const p1Loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/bad-page2.tif';
      await p1Loaded;
      const p2Err = oneEvent(el, 'lr-render-error');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
      await p2Err;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'page 2 error');

      // Reconnecting an errored TIFF does not re-fetch it automatically.
      const callsAtError = fetchCalls;
      el.remove();
      container.append(el);
      await el.updateComplete;
      expect(fetchCalls).to.equal(callsAtError);

      // 3. Stale cancellation during fetch (resolved & aborted), body stream read, and toBlob encoding.
      let errorsDuringStale = 0;
      const countErrors = (): void => { errorsDuringStale += 1; };
      el.addEventListener('lr-render-error', countErrors);

      // 3a. Fetch rejects with AbortError when superseded
      window.fetch = (_input, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
      el.src = 'https://example.test/abort-me.tif';
      await el.updateComplete;
      el.src = '';
      await el.updateComplete;

      // 3b. Fetch ignores signal and resolves AFTER src changed (isStale after fetch)
      let releaseFetch!: (resp: Response) => void;
      window.fetch = () => new Promise<Response>((resolve) => { releaseFetch = resolve; });
      el.src = 'https://example.test/late-fetch.tif';
      await el.updateComplete;
      el.src = '';
      await el.updateComplete;
      releaseFetch(new Response(goodTiff, { headers: { 'content-type': 'image/tiff' } }));
      await new Promise((r) => setTimeout(r, 15));

      // 3c. Response body stream resolves AFTER src changed (isStale after readResponseArrayBuffer)
      let releaseStream!: () => void;
      window.fetch = async () => new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          releaseStream = () => {
            controller.enqueue(new Uint8Array(goodTiff));
            controller.close();
          };
        },
      }));
      el.src = 'https://example.test/late-stream.tif';
      await el.updateComplete;
      await new Promise((r) => setTimeout(r, 10));
      el.src = '';
      await el.updateComplete;
      releaseStream();
      await new Promise((r) => setTimeout(r, 15));

      // 3d. Stale during loadTiffSource renderTiffPageToObjectUrl revokes orphaned blob URL
      const revoked: string[] = [];
      URL.revokeObjectURL = (url: string) => {
        revoked.push(url);
        originalRevoke.call(URL, url);
      };
      window.fetch = async () => new Response(goodTiff, { headers: { 'content-type': 'image/tiff' } });
      let detachOnToBlob = true;
      HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
        if (detachOnToBlob) {
          detachOnToBlob = false;
          el.src = '';
        }
        originalToBlob.call(this, cb, type, quality);
      };
      el.src = 'https://example.test/stale-encode.tif';
      await waitUntil(() => revoked.length >= 1, 'stale loadTiffSource blob URL revoked');
      HTMLCanvasElement.prototype.toBlob = originalToBlob;

      // 3e. Stale during selectTiffPage renderTiffPageToObjectUrl revokes orphaned blob URL
      window.fetch = async () => new Response(multiDeflateTiff, { headers: { 'content-type': 'image/tiff' } });
      const loadedMulti = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/stale-page.tif';
      await loadedMulti;
      const revokedBeforePage = revoked.length;
      let detachOnPageToBlob = true;
      HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
        if (detachOnPageToBlob) {
          detachOnPageToBlob = false;
          el.src = '';
        }
        originalToBlob.call(this, cb, type, quality);
      };
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
      await waitUntil(() => revoked.length > revokedBeforePage, 'stale selectTiffPage blob URL revoked');
      HTMLCanvasElement.prototype.toBlob = originalToBlob;

      // 3f. Stale during selectTiffPage async failure suppresses tiffFailed (both immediately and after import resolves).
      window.fetch = async () => new Response(badDeflatePage2Tiff, { headers: { 'content-type': 'image/tiff' } });
      const loadedBadDeflate = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/stale-page-error.tif';
      await loadedBadDeflate;
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
      el.src = '';
      await new Promise((r) => setTimeout(r, 25));

      const loadedBadDeflate2 = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/stale-page-error-2.tif';
      await loadedBadDeflate2;
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
      await Promise.resolve();
      await Promise.resolve();
      el.src = '';
      await new Promise((r) => setTimeout(r, 25));

      expect(errorsDuringStale).to.equal(0);
      el.removeEventListener('lr-render-error', countErrors);
    } finally {
      window.fetch = originalFetch;
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it('handles superseded/hidden region anchor reveals, collapsed pointer moves, hostile highlight getters, and highlight-limit recovery', async () => {
    const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8/5+hnoEIwDiqkL4KAcT9GO0U4BxoAAAAAElFTkSuQmCC';
    const el = await fixture<LyraImageViewer>(html`<lr-image-viewer src=${pixel} annotatable></lr-image-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="image"]') !== null);
    if (el.shadowRoot!.querySelector<HTMLButtonElement>('[part="rotate-button"]')?.disabled) {
      await oneEvent(el, 'lr-load');
    }

    // Superseded scrollToAnchor before updateComplete resolves returns false.
    const firstJump = el.scrollToAnchor({ kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } });
    const secondJump = el.scrollToAnchor({ kind: 'region', rect: { x: 40, y: 40, width: 20, height: 20 } });
    expect(await firstJump).to.equal(false);
    expect(await secondJump).to.equal(true);

    // Hidden viewer (display: none -> zero client rects) reports anchor not found.
    el.style.display = 'none';
    const hiddenJump = await el.scrollToAnchor({ kind: 'region', rect: { x: 10, y: 10, width: 20, height: 20 } });
    expect(hiddenJump).to.equal(false);
    el.style.display = '';
    await el.updateComplete;

    // Collapsing wrapper mid-drag ignores pointermove cleanly.
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="image-wrapper"]')!;
    const rect = wrapper.getBoundingClientRect();
    wrapper.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 11,
      clientX: rect.left + 2, clientY: rect.top + 2,
    }));
    await el.updateComplete;
    el.style.display = 'none';
    wrapper.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 11,
      clientX: rect.left + 8, clientY: rect.top + 8,
    }));
    wrapper.dispatchEvent(new PointerEvent('pointercancel', {
      bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerId: 11,
    }));
    el.style.display = '';
    await el.updateComplete;

    // Hostile highlight getter + malformed records are skipped while valid highlights render,
    // and reducing highlights from above limit back to 1 resets the highlight-limit state.
    const hostile = {
      id: 'bad-getter',
      get anchor(): never { throw new Error('hostile highlight'); },
    };
    const many = Array.from({ length: IMAGE_VIEWER_HIGHLIGHT_LIMIT + 2 }, (_, idx) => ({
      id: `h-${idx}`,
      label: `Region ${idx}`,
      anchor: { kind: 'region' as const, rect: { x: 5, y: 5, width: 10, height: 10 } },
    }));
    el.highlights = [
      null as never,
      { id: '   ', anchor: { kind: 'region', rect: { x: 5, y: 5, width: 10, height: 10 } } },
      hostile as never,
      ...many,
    ];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="highlight"]').length).to.equal(IMAGE_VIEWER_HIGHLIGHT_LIMIT);

    el.highlights = [many[0]!];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="highlight"]').length).to.equal(1);
  });
});

describe('TIFF resource limits', () => {
  const gray = { bitsPerSample: [8], photometric: 1, samplesPerPixel: 1 };
  const rejection = async (work: () => Promise<unknown>): Promise<unknown> => {
    try { await work(); } catch (error) { return error; }
    return undefined;
  };

  it('refuses a tile far larger than any real one, and keeps an ordinary tile larger than its page', async () => {
    for (const [tileWidth, tileLength] of [[1_000_000, 1_000_000], [16_384, 16_384], [16_385, 1]] as const) {
      expect(() => parseTiffDocument(buildTiff([{ ...gray, width: 1, height: 1, compression: 1, tileWidth, tileLength, tiles: [new Uint8Array(1)] }])))
        .to.throw(LyraResourceLimitError);
    }
    const tile = new Uint8Array(256 * 256).fill(9);
    const page = await decodeTiffPage(parseTiffDocument(buildTiff([{ ...gray, width: 1, height: 1, compression: 1, tileWidth: 256, tileLength: 256, tiles: [tile] }])), 0);
    expect(page.rgba[0]).to.equal(9);
  });

  it('reads only the values a tag can use, whatever count it claims', async () => {
    const doc = parseTiffDocument(buildTiff([{
      ...gray, width: 1, height: 1, compression: 1, strips: [new Uint8Array([7])], omitBitsPerSample: true,
      extraTags: [{ tag: 258, type: 1, values: new Array<number>(5_000).fill(8) }],
    }]));
    expect(doc.pages[0]!.bitsPerSample.length).to.equal(8);
    expect((await decodeTiffPage(doc, 0)).rgba[0]).to.equal(7);
  });

  it('refuses pages that together claim millions of strip offsets', () => {
    const strips = Array.from({ length: 65_536 }, () => new Uint8Array(0));
    const page = { ...gray, width: 1, height: 1, compression: 1, strips };
    const one = buildTiff([page]);
    expect(() => parseTiffDocument(one)).to.not.throw();
    // Every IFD names the same offset table, so forty pages cost only a few bytes each.
    const source = new Uint8Array(one);
    const view = new DataView(one);
    const start = view.getUint32(4, true);
    const size = 2 + view.getUint16(start, true) * 12 + 4;
    const copies = 40;
    const bytes = new Uint8Array(source.length + size * copies);
    bytes.set(source);
    const out = new DataView(bytes.buffer);
    out.setUint32(start + size - 4, source.length, true);
    for (let index = 0; index < copies; index += 1) {
      const at = source.length + size * index;
      bytes.set(source.subarray(start, start + size), at);
      out.setUint32(at + size - 4, index === copies - 1 ? 0 : at + size, true);
    }
    expect(() => parseTiffDocument(bytes.buffer)).to.throw(LyraResourceLimitError);
  });

  it('refuses a page whose blocks reuse the same bytes past the page budget', async () => {
    const block = new Uint8Array(1024 * 1024);
    const doc = parseTiffDocument(buildTiff([{ ...gray, width: 1, height: 30, rowsPerStrip: 1, compression: 32_773, strips: [block, ...Array.from({ length: 29 }, () => new Uint8Array(1))] }]));
    const page = doc.pages[0]!;
    const reuse = (pages: typeof doc.pages): typeof doc => ({ ...doc, pages });
    const shared = reuse([{ ...page, stripOffsets: page.stripOffsets.map(() => page.stripOffsets[0]!), stripByteCounts: page.stripByteCounts.map(() => block.length) }]);
    expect(await rejection(() => decodeTiffPage(shared, 0))).to.be.instanceOf(LyraResourceLimitError);
    const wide = reuse([{ ...page, width: 1, height: 16_384, tileWidth: 16_384, tileLength: 1, samplesPerPixel: 3, tileOffsets: new Array<number>(16_384).fill(0), tileByteCounts: new Array<number>(16_384).fill(1) }]);
    expect(await rejection(() => decodeTiffPage(wide, 0))).to.be.instanceOf(LyraResourceLimitError);
  });

  it('skips scheduled TIFF fetch when src is cleared before the post-update task runs, and drops stale page decodes and failures', async () => {
    const originalFetch = window.fetch;
    const originalDecompression = globalThis.DecompressionStream;
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    const originalCreateObjectURL = URL.createObjectURL;
    let fetchCalls = 0;
    try {
      // Clearing src synchronously right after update schedules tiff-load cancels it before fetch runs,
      // while leaving src intact reaches fetch.
      const validPage: SyntheticTiffPage = {
        width: 2, height: 2, bitsPerSample: [8], compression: 1, photometric: 1, samplesPerPixel: 1,
        strips: [new Uint8Array([10, 20, 30, 40])],
      };
      const validBytes = buildTiff([validPage]);
      window.fetch = async () => {
        fetchCalls += 1;
        return new Response(validBytes, { headers: { 'content-type': 'image/tiff' } });
      };
      const cleared = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
      cleared.src = 'https://example.test/aborted-before-fetch.tif';
      (cleared as unknown as { performUpdate(): void }).performUpdate();
      cleared.src = '';
      await Promise.resolve();
      await cleared.updateComplete;
      expect(fetchCalls).to.equal(0);

      const controlLoaded = oneEvent(cleared, 'lr-load');
      cleared.src = 'https://example.test/live-fetch.tif';
      await controlLoaded;
      expect(fetchCalls).to.equal(1);

      // Non-stale page-2 decode failure emits lr-render-error and transitions to error state.
      const badPage: SyntheticTiffPage = {
        width: 2, height: 2, bitsPerSample: [8], compression: 99, photometric: 1, samplesPerPixel: 1,
        strips: [new Uint8Array([1, 2, 3, 4])],
      };
      const badMultiBytes = buildTiff([validPage, badPage]);
      window.fetch = async () => new Response(badMultiBytes, { headers: { 'content-type': 'image/tiff' } });
      const failViewer = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
      const firstLoaded = oneEvent(failViewer, 'lr-load');
      failViewer.src = 'https://example.test/corrupt-page-2.tif';
      await firstLoaded;
      await failViewer.updateComplete;
      const page2Error = oneEvent(failViewer, 'lr-render-error');
      failViewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
      await page2Error;
      await waitUntil(() => failViewer.shadowRoot!.querySelector('[part="error"]') !== null);
      expect(failViewer.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);

      // Controllable DecompressionStream suspends decodeTiffPage across initial load, page switch, and stale rejection.
      let releaseRead: ((mode: 'resolve' | 'reject') => void) | undefined;
      let streamClosed = false;
      class DeferredDecompressionStream {
        readonly writable = {
          getWriter: () => ({
            write: () => Promise.resolve(),
            close: () => Promise.resolve(),
            releaseLock: () => {},
          }),
        };
        readonly readable = {
          getReader: () => {
            let emitted = false;
            return {
              read: () => {
                if (emitted) return Promise.resolve({ done: true as const, value: undefined });
                emitted = true;
                return new Promise<{ done: false; value: Uint8Array }>((resolve, reject) => {
                  releaseRead = (mode) => {
                    if (mode === 'reject') reject(new Error('Deferred deflate failure'));
                    else resolve({ done: false, value: new Uint8Array([10, 20, 30, 40]) });
                  };
                });
              },
              cancel: () => Promise.resolve(),
              releaseLock: () => { streamClosed = true; },
            };
          },
        };
      }
      globalThis.DecompressionStream = DeferredDecompressionStream as unknown as typeof DecompressionStream;

      const deflatePage: SyntheticTiffPage = {
        width: 2, height: 2, bitsPerSample: [8], compression: 8, photometric: 1, samplesPerPixel: 1,
        strips: [new Uint8Array([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])],
      };

      let encodeCalls = 0;
      let objectUrlCalls = 0;
      HTMLCanvasElement.prototype.toBlob = function (...args: Parameters<typeof originalToBlob>) {
        encodeCalls += 1;
        return originalToBlob.apply(this, args);
      };
      URL.createObjectURL = function (obj: Blob | MediaSource) {
        objectUrlCalls += 1;
        return originalCreateObjectURL.call(this, obj);
      };

      // Stale initial decode (loadTiffSource) after decodeTiffPage resolves performs no encode, object URL, or error.
      const singleDeflateBytes = buildTiff([deflatePage]);
      window.fetch = async () => new Response(singleDeflateBytes, { headers: { 'content-type': 'image/tiff' } });
      const staleInit = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
      let initErrors = 0;
      staleInit.addEventListener('lr-render-error', () => { initErrors += 1; });
      releaseRead = undefined;
      streamClosed = false;
      encodeCalls = 0;
      objectUrlCalls = 0;
      staleInit.src = 'https://example.test/stale-initial-decode.tif';
      await waitUntil(() => releaseRead !== undefined);
      staleInit.src = '';
      await staleInit.updateComplete;
      releaseRead!('resolve');
      await waitUntil(() => streamClosed);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect([encodeCalls, objectUrlCalls, initErrors]).to.deep.equal([0, 0, 0]);
      expect(staleInit.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);

      // Stale page-2 decode resolution and stale page-2 decode rejection (selectTiffPage).
      const multiDeflateBytes = buildTiff([validPage, deflatePage]);
      window.fetch = async () => new Response(multiDeflateBytes, { headers: { 'content-type': 'image/tiff' } });
      for (const mode of ['resolve', 'reject'] as const) {
        const pageViewer = await fixture<LyraImageViewer>(html`<lr-image-viewer></lr-image-viewer>`);
        let errors = 0;
        pageViewer.addEventListener('lr-render-error', () => { errors += 1; });
        const page1 = oneEvent(pageViewer, 'lr-load');
        pageViewer.src = `https://example.test/stale-page-${mode}.tif`;
        await page1;
        await pageViewer.updateComplete;
        releaseRead = undefined;
        streamClosed = false;
        encodeCalls = 0;
        objectUrlCalls = 0;
        pageViewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-page"]')!.click();
        await waitUntil(() => releaseRead !== undefined);
        pageViewer.src = '';
        await pageViewer.updateComplete;
        releaseRead!(mode);
        await waitUntil(() => streamClosed);
        await new Promise((resolve) => requestAnimationFrame(resolve));
        expect([encodeCalls, objectUrlCalls, errors]).to.deep.equal([0, 0, 0]);
        expect(pageViewer.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      }
    } finally {
      window.fetch = originalFetch;
      globalThis.DecompressionStream = originalDecompression;
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
      URL.createObjectURL = originalCreateObjectURL;
    }
  });
});
