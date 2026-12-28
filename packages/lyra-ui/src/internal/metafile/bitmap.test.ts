import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import {
  buildEmf, buildWmf, concat, damage, emfRecord, failureOf, longs, TINY_PNG, wmfRecord, words, writeLong,
} from '../../../test/legacy-office-fixtures.js';
import { buildDib, COLOR_DIB, emfCopy, emfStretch, pngRows, type DibSpec } from '../../../test/metafile-fixtures.js';
import { propertyRuns } from '../../../test/property-options.js';
import { BinaryReader } from '../binary-reader.js';
import { budgetedRasterPicture, decodeDib, restoreAlpha } from './dib-decoder.js';
import { parseEmf } from './emf-parser.js';
import { MetafileBudget } from './metafile-budget.js';
import { encodePng } from './png-encoder.js';
import { parseWmf } from './wmf-parser.js';

const COLORS = ['ff0000 00ff00', '0000ff ffffff'];
const BLACK_WHITE = [[0, 0, 0, 0], [255, 255, 255, 0]] as const;
const emf = (...records: Uint8Array[]): SVGSVGElement => parseEmf(buildEmf(records), document);
const images = (svg: SVGSVGElement): SVGImageElement[] => [...svg.querySelectorAll('image')];
const rows = (image: Element | undefined): Promise<string[]> => pngRows(image?.getAttribute('href'));
const place = (image: Element | undefined): string | undefined => image && ['x', 'y', 'width', 'height']
  .map((name) => image.getAttribute(name)).join(' ');
const pixels = async (dib: Uint8Array): Promise<string[] | null> => {
  const content = decodeDib(new BinaryReader(dib), { header: 0, bits: null }, new MetafileBudget())?.content;
  if (!content || !('rgba' in content)) return null;
  return pngRows(`data:image/png;base64,${btoa(String.fromCharCode(...encodePng(content)))}`);
};

describe('device-independent bitmaps', () => {
  it('reads every pixel layout', async () => {
    const red = [0, 0, 255, 0] as const;
    const blue = [255, 0, 0, 0] as const;
    const cases: readonly (readonly [string, Omit<DibSpec, 'width' | 'height'>])[] = [
      ['1 bit', { depth: 1, palette: [red, blue], bits: [0b01000000, 0, 0, 0] }],
      ['4 bits', { depth: 4, palette: [red, blue], bits: [0x01, 0, 0, 0] }],
      ['8 bits', { depth: 8, palette: [red, blue], bits: [0, 1, 0, 0] }],
      ['16 bits', { depth: 16, bits: words(0x7c00, 0x001f) }],
      ['16 bits, 5-6-5', { depth: 16, compression: 3, masks: [0xf800, 0x07e0, 0x001f], bits: words(0xf800, 0x001f) }],
      ['24 bits', { depth: 24, bits: [0, 0, 255, 255, 0, 0, 0, 0] }],
      ['32 bits', { depth: 32, bits: [0, 0, 255, 0, 255, 0, 0, 0] }],
      ['32 bits, swapped', { depth: 32, compression: 3, masks: [0xff, 0xff00, 0xff0000], bits: longs(0xff, 0xff0000) }],
      ['4 bits, runs', { depth: 4, compression: 2, palette: [red, blue], bits: [2, 0x01, 0, 1] }],
      ['8 bits, runs', { depth: 8, compression: 1, palette: [red, blue], bits: [1, 0, 1, 1, 0, 1] }],
    ];
    for (const [name, spec] of cases) {
      expect(await pixels(buildDib({ width: 2, height: 1, ...spec })), name).to.deep.equal(['ff0000 0000ff']);
    }
    expect(await pixels(COLOR_DIB), 'bottom row first').to.deep.equal(COLORS);
    expect(await pixels(buildDib({ width: 1, height: -2, depth: 32, bits: longs(0xff0000, 0xff) }))).to.deep.equal(['ff0000', '0000ff']);
  });

  it('undoes the multiplication of colours by their alpha', () => {
    const restored = (alpha: number): number[] => {
      const rgba = Uint8Array.of(64, 128, 200, 0);
      restoreAlpha(rgba, 0, alpha);
      return [...rgba];
    };
    expect(restored(255)).to.deep.equal([64, 128, 200, 255]);
    expect(restored(128), 'never brighter than full').to.deep.equal([128, 255, 255, 128]);
    expect(restored(0)).to.deep.equal([0, 0, 0, 0]);
  });

  it('keeps the alpha of 32-bit pixels with colour masks of their own', () => {
    const read = (compression: number, masks: number[], pixel: number, alpha = true): number[] => {
      const dib = buildDib({ width: 1, height: 1, depth: 32, compression, masks, bits: longs(pixel) });
      const content = decodeDib(new BinaryReader(dib), { header: 0, bits: null }, new MetafileBudget(), { alpha })!.content;
      return 'rgba' in content ? [...content.rgba] : [];
    };
    const swapped = [0xff, 0xff00, 0xff0000];
    expect(read(6, [...swapped, 0xff000000], 0x80804020)).to.deep.equal([64, 128, 255, 128]);
    expect(read(3, swapped, 0x80804020), 'no mask for the alpha').to.deep.equal([64, 128, 255, 128]);
    expect(read(6, [0xff000000, 0xff0000, 0xff00, 0xff], 0x20408080), 'alpha in the low byte').to.deep.equal([64, 128, 255, 128]);
    expect(read(6, [...swapped, 0xff000000], 0x80804020, false), 'not asked for').to.deep.equal([32, 64, 128, 255]);
  });

  it('reads an alpha mask of any width, also next to the usual colour masks', () => {
    const read = (dib: Uint8Array): number[] => {
      const content = decodeDib(new BinaryReader(dib), { header: 0, bits: null }, new MetafileBudget(), { alpha: true })!.content;
      return 'rgba' in content ? [...content.rgba] : [];
    };
    const usual = [0xff0000, 0xff00, 0xff];
    const size = { width: 1, height: 1 };
    expect(read(buildDib({ ...size, depth: 32, compression: 6, masks: [...usual, 0x0f000000], bits: longs(0x0fc89664) }))).to.deep.equal([200, 150, 100, 255]);
    expect(read(buildDib({ ...size, depth: 32, compression: 6, masks: [...usual, 0x80000000], bits: longs(0x80c89664) }))).to.deep.equal([200, 150, 100, 255]);
    expect(read(buildDib({ ...size, depth: 16, compression: 6, masks: [0xf00, 0xf0, 0xf, 0xf000], bits: words(0xff84, 0) })), '16 bits').to.deep.equal([255, 136, 68, 255]);
    expect(read(buildDib({ ...size, depth: 16, compression: 6, masks: [0x7c00, 0x3e0, 0x1f, 0x8000], bits: words(0x7fff, 0) })), 'a clear alpha bit').to.deep.equal([0, 0, 0, 0]);
    expect(read(buildDib({ ...size, depth: 16, compression: 3, masks: [0x7c00, 0x3e0, 0x1f], bits: words(0x7fff, 0) })), '16 bits without a mask').to.deep.equal([255, 255, 255, 255]);
    // A header of 52 bytes: the first pixel follows the colour masks at once.
    const short = buildDib({ ...size, depth: 32, compression: 6, masks: [0xff, 0xff00, 0xff0000], bits: longs(0x80804020) });
    short[0] = 52;
    expect(read(short), '52-byte header').to.deep.equal([64, 128, 255, 128]);
  });

  it('reads the same colours whatever the order of the masks', async () => {
    const byte = fc.integer({ min: 0, max: 255 });
    await fc.assert(fc.property(fc.tuple(byte, byte, byte), fc.integer({ min: 1, max: 8 }), byte, ([red, green, blue], width, value) => {
      const alpha = value & ((1 << width) - 1);
      const mask = ((1 << width) - 1) * 0x1000000;
      const read = (masks: number[], pixel: number): number[] => {
        const dib = buildDib({ width: 1, height: 1, depth: 32, compression: 6, masks: [...masks, mask], bits: longs(pixel + alpha * 0x1000000) });
        const content = decodeDib(new BinaryReader(dib), { header: 0, bits: null }, new MetafileBudget(), { alpha: true })!.content;
        return 'rgba' in content ? [...content.rgba] : [];
      };
      const usual = read([0xff0000, 0xff00, 0xff], red * 0x10000 + green * 0x100 + blue);
      expect(usual).to.deep.equal(read([0xff, 0xff00, 0xff0000], blue * 0x10000 + green * 0x100 + red));
      expect(usual[3]).to.equal(Math.round(alpha * 255 / ((1 << width) - 1)));
    }), propertyRuns());
  });

  it('expands literal runs, line ends and jumps, and drops pixels past a side', async () => {
    const palette = Array.from({ length: 4 }, (_value, index) => [index, 0, 0, 0] as const);
    const read = (bits: number[]): Promise<string[] | null> => pixels(buildDib({ width: 3, height: 2, depth: 8, compression: 1, palette, bits }));
    expect(await read([0, 3, 1, 2, 3, 0, 0, 0, 9, 1, 0, 1])).to.deep.equal(['000001 000001 000001', '000001 000002 000003']);
    expect(await read([0, 2, 1, 1, 2, 3])).to.deep.equal(['000000 000003 000003', '000000 000000 000000']);
    expect(await read([2, 3, 0, 2]), 'a jump cut off').to.deep.equal(['000000 000000 000000', '000003 000003 000000']);
    expect(await read([0, 9, 1]), 'cut off').to.deep.equal(['000000 000000 000000', '000001 000000 000000']);
  });

  it('reads old, extended and packed headers, and refuses contradictory ones', async () => {
    const core = concat(longs(12), words(2, 1, 1, 1), [0, 0, 255, 255, 0, 0], [0b01000000, 0, 0, 0]);
    expect(await pixels(core), 'three-byte colours').to.deep.equal(['ff0000 0000ff']);
    const large = (depth: number, compression: number, masks: number[], ...bits: number[]): Uint8Array =>
      concat(longs(56, 2, 1), words(1, depth), longs(compression, 0, 0, 0, 0, 0, ...masks), longs(...bits));
    expect(await pixels(large(32, 3, [0xff0000, 0xff00, 0xff, 0], 0xff0000, 0xff))).to.deep.equal(['ff0000 0000ff']);
    expect(await pixels(large(16, 6, [0x7c00, 0, 0x1f, 0x8000], 0x03ff7fff)), 'no green field').to.deep.equal(['ff00ff 0000ff']);
    expect(await pixels(buildDib({ width: 2, height: 1, depth: 32, compression: 6, masks: [0xff0000, 0xff00, 0xff, 0], bits: longs(0xff0000, 0xff) })))
      .to.deep.equal(['ff0000 0000ff']);
    const palette = Array.from({ length: 4 }, (_value, index) => [index, 0, 0, 0] as const);
    const nibbles = (bits: number[]): Promise<string[] | null> => pixels(buildDib({ width: 3, height: 1, depth: 4, compression: 2, palette, bits }));
    expect(await nibbles([0, 3, 0x12, 0x30])).to.deep.equal(['000001 000002 000003']);
    expect(await nibbles([0, 3, 0x12]), 'cut off').to.deep.equal(['000001 000002 000000']);

    const decode = (bytes: Uint8Array, at = {}): unknown => decodeDib(new BinaryReader(bytes), { header: 0, bits: null, ...at }, new MetafileBudget());
    const eight = buildDib({ width: 1, height: 1, depth: 8, palette, bits: [0, 0, 0, 0] });
    expect(decode(eight)).not.to.equal(null);
    expect(decode(eight, { paletteIndexes: true }), 'colours of a palette that is elsewhere').to.equal(null);
    expect(decode(eight, { bits: 10_000 }), 'pixels outside').to.equal(null);
    expect(decode(eight, { bitsLength: 2 }), 'too few pixels').to.equal(null);
    expect(decode(core.slice(0, 8)), 'cut header').to.equal(null);
    for (const [offset, value] of [[0, 20], [0, 5_000], [0, 124], [32, 257], [32, 0x7fffffff]] as const) {
      const forged = eight.slice();
      writeLong(forged, offset, value);
      expect(decode(forged), `${value} at ${offset}`).to.equal(null);
    }
    const jpeg = concat([0xff, 0xd8, 0xff, 0xc0, 0, 9, 8, 0, 1, 0, 1, 0]);
    const stored = buildDib({ width: 1, height: 1, depth: 0, compression: 4, bits: jpeg });
    writeLong(stored, 20, 0);
    expect((decode(stored) as { content: unknown }).content, 'a length left out').to.deep.equal({ mimeType: 'image/jpeg', bytes: jpeg });
    writeLong(stored, 20, 13);
    expect(decode(stored), 'a length past the end').to.equal(null);
  });

  it('refuses sizes and lengths that do not fit before reserving memory', () => {
    const read = (spec: Partial<DibSpec>): unknown =>
      decodeDib(new BinaryReader(buildDib({ width: 2, height: 2, depth: 24, bits: new Uint8Array(16), ...spec })), { header: 0, bits: null }, new MetafileBudget());
    for (const spec of [
      { width: 0 }, { width: -2 }, { height: 0 }, { height: -0x80000000 }, { width: 0x7fffffff, height: 0x7fffffff },
      { width: 65_535, height: 65_535 }, { width: 3 }, { depth: 7 }, { depth: 24, compression: 1 }, { depth: 8 }, { compression: 5 },
      { compression: 4, bits: [0xff, 0xd8, 1, 2] },
    ]) expect(read(spec), JSON.stringify(spec)).to.equal(null);
    const budget = new MetafileBudget();
    budget.pixels.spend(64 * 1024 * 1024 - 7);
    const next = (): unknown => decodeDib(new BinaryReader(COLOR_DIB), { header: 0, bits: null }, budget);
    expect(failureOf(next)).to.equal(null);
    expect(failureOf(next), 'pixels are shared').to.equal('LyraResourceLimitError');
  });

  it('writes PNG files that decode to the same pixels', async () => {
    await fc.assert(fc.asyncProperty(
      fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 400 }), fc.array(fc.nat(255), { minLength: 1, maxLength: 40 }), fc.boolean(),
      async (width, height, pattern, opaque) => {
        const rgba = Uint8Array.from({ length: width * height * 4 }, (_value, at) => opaque && at % 4 === 3 ? 255 : pattern[(at * 7 + (at >> 9)) % pattern.length]!);
        const url = `data:image/png;base64,${btoa(Array.from(encodePng({ width, height, rgba }), (byte) => String.fromCharCode(byte)).join(''))}`;
        const text = (await pngRows(url)).join(' ').replaceAll(' ', '');
        const flat = Array.from(rgba, (value) => value.toString(16).padStart(2, '0'));
        const transparent = flat.some((_value, at) => at % 4 === 3 && rgba[at] !== 255);
        return text === flat.filter((_value, at) => transparent || at % 4 !== 3).join('');
      },
    ), propertyRuns(40));
  });
});

describe('metafile bitmaps', () => {
  it('draws a stretched bitmap, its parts and its mirror image as inert raster data', async () => {
    const [whole, part, mirrored] = images(emf(
      emfStretch(COLOR_DIB, [10, 5, 40, 20], [0, 0, 2, 2]),
      emfStretch(COLOR_DIB, [0, 0, 10, 10], [1, 0, 1, 1]),
      emfStretch(COLOR_DIB, [50, 0, -20, 10], [0, 0, 2, 2]),
    ));
    expect([place(whole), await rows(whole)]).to.deep.equal(['10 5 40 20', COLORS]);
    // Source rows of a stretched bitmap count from its bottom.
    expect(await rows(part)).to.deep.equal(['ffffff']);
    expect(mirrored?.getAttribute('transform')).to.equal('matrix(-20 0 0 10 50 0)');
  });

  it('copies, inverts, blends and leaves out a colour', async () => {
    const box = [0, 0, 2, 2] as const;
    const [copy, bottom, inverted, blended, keyed] = images(emf(
      emfCopy(76, COLOR_DIB, box, box, 0xcc0020), emfCopy(77, COLOR_DIB, box, [0, 1, 2, 1], 0xcc0020), emfCopy(77, COLOR_DIB, box, box, 0x330008),
      emfCopy(114, buildDib({ width: 1, height: 1, depth: 32, bits: longs(0x80400000) }), box, [0, 0, 1, 1], 0x01800000),
      emfCopy(116, COLOR_DIB, box, box, 0x0000ff),
    ));
    expect(await rows(copy)).to.deep.equal(COLORS);
    expect(await rows(bottom)).to.deep.equal([COLORS[1]]);
    expect(await rows(inverted)).to.deep.equal(['00ffff ff00ff', 'ffff00 000000']);
    expect([await rows(blended), blended?.getAttribute('opacity')]).to.deep.equal([['80000080'], '0.502']);
    expect(await rows(keyed)).to.deep.equal(['ff000000 00ff00ff', '0000ffff ffffffff']);
  });

  it('joins a mask with the picture drawn over it', async () => {
    const box = [0, 0, 2, 1] as const;
    const mask = buildDib({ width: 2, height: 1, depth: 1, palette: BLACK_WHITE, bits: [0b01000000, 0, 0, 0] });
    const icon = buildDib({ width: 2, height: 1, depth: 24, bits: [0, 0, 255, 0, 0, 0, 0, 0] });
    const pair = [emfCopy(77, mask, box, box, 0x8800c6), emfCopy(77, icon, box, box, 0x660046)];
    const joined = images(emf(...pair));
    expect([joined.length, await rows(joined[0])]).to.deep.equal([1, ['ff0000ff 00000000']]);
    // Something drawn in between separates the two.
    const apart = images(emf(pair[0]!, emfRecord(43, longs(0, 0, 5, 5)), pair[1]!));
    expect([apart.length, await rows(apart[0])]).to.deep.equal([1, ['000000ff ffffff00']]);
  });

  it('places strips of a bitmap copied in device pixels', async () => {
    const strip = (first: number, dibRows: number[]): Uint8Array => emfRecord(80, concat(
      longs(0, 0, 0, 0, 5, 5, 0, 0, 1, 2, 76, 40, 116, 4, 0, first, 1),
      buildDib({ width: 1, height: 2, depth: 24, bits: dibRows }),
    ));
    const drawn = images(emf(strip(0, [255, 0, 0, 0]), strip(1, [0, 0, 255, 0])));
    expect([place(drawn[0]), await rows(drawn[0])]).to.deep.equal(['5 6 1 1', ['0000ff']]);
    expect([place(drawn[1]), await rows(drawn[1])]).to.deep.equal(['5 5 1 1', ['ff0000']]);
  });

  it('passes an embedded PNG on and refuses anything that only claims to be one', () => {
    const png = (bits: Uint8Array): Uint8Array => emfStretch(buildDib({ width: 1, height: 1, depth: 0, compression: 5, bits }), [0, 0, 9, 9], [0, 0, 1, 1]);
    expect(images(emf(png(TINY_PNG)))[0]?.getAttribute('href')).to.equal(`data:image/png;base64,${btoa(String.fromCharCode(...TINY_PNG))}`);
    expect(() => emf(png(new TextEncoder().encode('<svg onload="alert(1)"/>')))).to.throw('unsupported drawing records');
  });

  it('draws the bitmap records of a Windows metafile', async () => {
    const bitmap = (type: number, ...head: number[]): Uint8Array => wmfRecord(type, ...head, ...new Uint16Array(COLOR_DIB.slice().buffer));
    const drawn = images(parseWmf(buildWmf([
      bitmap(0x0f43, 0x20, 0xcc, 0, 2, 2, 0, 0, 20, 40, 5, 10), bitmap(0x0b41, 0x20, 0xcc, 2, 2, 0, 0, 20, 40, 5, 10),
      bitmap(0x0940, 0x20, 0xcc, 0, 0, 2, 2, 5, 10), bitmap(0x0d33, 0, 2, 0, 0, 0, 2, 2, 5, 10),
    ]), document));
    expect(drawn.map(place)).to.deep.equal(['10 5 40 20', '10 5 40 20', '10 5 2 2', '10 5 2 2']);
    for (const image of drawn) expect(await rows(image)).to.deep.equal(COLORS);
  });
});

describe('EMF+ pictures', () => {
  const plus = (type: number, flags: number, data: Uint8Array): Uint8Array => concat(words(type, flags), longs(12 + data.length, data.length), data);
  const comment = (...records: Uint8Array[]): Uint8Array => {
    const data = concat(...records);
    return emfRecord(70, concat(longs(data.length + 4, 0x2b464d45), data));
  };
  const floats = (...values: number[]): Uint8Array => new Uint8Array(new Float32Array(values).buffer);
  const raw = concat(longs(0xdbc01002, 1, 1, 2, 4, 0x26200a, 0, 0xffff0000, 0x800000ff));
  const draw = plus(0x401a, 0, concat(longs(0, 2), floats(0, 0, 1, 2, 10, 20, 30, 40)));

  it('shows its bitmaps when no plain record draws anything', async () => {
    const svg = emf(comment(plus(0x4008, 0x500, raw), plus(0x402a, 0, floats(2, 0, 0, 2, 5, 0)), draw));
    expect([svg.getAttribute('viewBox'), place(images(svg)[0])]).to.deep.equal(['25 40 60 80', '25 40 60 80']);
    expect(await rows(images(svg)[0])).to.deep.equal(['ff0000ff', '0000ff80']);
    expect(images(emf(comment(plus(0x4008, 0x500, raw), draw), emfRecord(43, longs(0, 0, 5, 5)))).length, 'plain records win').to.equal(0);
  });

  it('follows transforms and saved states', () => {
    const view = (...records: Uint8Array[]): string | null => emf(comment(plus(0x4008, 0x500, raw), ...records, draw)).getAttribute('viewBox');
    const [scale, shift] = [plus(0x402e, 0, floats(2, 2)), floats(1, 0)];
    const [save, restore, reset] = [0x4025, 0x4026, 0x402b].map((type) => plus(type, 0, new Uint8Array(0))) as [Uint8Array, Uint8Array, Uint8Array];
    expect(view(plus(0x402d, 0, floats(1, 2)))).to.equal('11 22 30 40');
    expect(view(scale, plus(0x402d, 0, shift)), 'shifted, then scaled').to.equal('22 40 60 80');
    expect(view(scale, plus(0x402d, 0x2000, shift)), 'scaled, then shifted').to.equal('21 40 60 80');
    expect(view(plus(0x402c, 0, floats(1, 0, 0, 1, 3, 4)))).to.equal('13 24 30 40');
    expect(view(save, scale, restore, restore, plus(0x4001, 0, longs(0)))).to.equal('10 20 30 40');
    expect(view(scale, reset)).to.equal('10 20 30 40');
    expect(failureOf(() => view(plus(0x402e, 0, floats(NaN, 1))))).to.equal('BinaryFormatError');
    expect(failureOf(() => view(...Array.from({ length: 257 }, () => save)))).to.equal('BinaryFormatError');
    expect(failureOf(() => view(longs(0x4025, 4, 0)))).to.equal('BinaryFormatError');
  });

  it('shows the part of a bitmap that its source box selects', async () => {
    const drawing = (object: Uint8Array, box: readonly number[], unit = 2): SVGSVGElement =>
      emf(comment(plus(0x4008, 0x500, object), plus(0x401a, 0, concat(longs(0, unit), floats(...box, 10, 20, 30, 40)))));
    for (const [box, viewBox, colors] of [
      [[0, 1, 1, 1], '10 20 30 40', ['0000ff80']],
      [[0, 0, 1, 1], '10 20 30 40', ['ff0000']],
      [[-0.5, -0.5, 1, 2], '10 20 30 40', ['ff0000ff', '0000ff80']],
      [[0, 1, 1, 2], '10 20 30 20', ['0000ff80']],
    ] as const) {
      const svg = drawing(raw, box);
      expect([svg.getAttribute('viewBox'), await rows(images(svg)[0])], box.join(' ')).to.deep.equal([viewBox, colors]);
    }
    const file = concat(longs(0xdbc01002, 1, 0, 0, 0, 0, 1), TINY_PNG);
    expect(images(drawing(file, [0, 0, 1, 1])).length).to.equal(1);
    const refused = { 'half a pixel': [raw, [0, 0.5, 1, 1]], beside: [raw, [0, 2, 1, 1]], mirrored: [raw, [0, 2, 1, -2]], 'part of a file': [file, [0, 0, 0.5, 1]] } as const;
    for (const [name, [object, box]] of Object.entries(refused)) {
      expect(failureOf(() => drawing(object, box)), name).to.equal('BinaryFormatError');
    }
    expect(failureOf(() => drawing(raw, [0, 0, 1, 2], 3)), 'another unit').to.equal('BinaryFormatError');
    const both = images(emf(comment(plus(0x4008, 0x500, raw), draw, plus(0x401a, 0, concat(longs(0, 2), floats(0, 1, 1, 1, 0, 0, 1, 1))), draw)));
    expect(await Promise.all(both.map(rows)), 'one bitmap, two boxes')
      .to.deep.equal([['ff0000ff', '0000ff80'], ['0000ff80'], ['ff0000ff', '0000ff80']]);
  });

  it('returns to the saved state that the record names', () => {
    const view = (...records: Uint8Array[]): string | null => emf(comment(plus(0x4008, 0x500, raw), ...records, draw)).getAttribute('viewBox');
    const [save, restore] = [0x4025, 0x4026].map((type) => (index: number) => plus(type, 0, longs(index))) as [(index: number) => Uint8Array, (index: number) => Uint8Array];
    const shift = plus(0x402d, 0, floats(20, 0));
    expect(view(save(1), shift, save(2), restore(1))).to.equal('10 20 30 40');
    expect(view(save(1), shift, save(2), shift, restore(2))).to.equal('30 20 30 40');
    expect(view(save(1), shift, save(2), restore(1), shift, restore(2)), 'a dropped state').to.equal('30 20 30 40');
    expect(view(save(1), shift, restore(7)), 'an unknown state').to.equal('30 20 30 40');
  });

  it('reads the uncompressed pixel layouts, and leaves out images it cannot trust', async () => {
    const image = (format: number, stride: number, width: number, height: number, ...bits: number[]): Uint8Array =>
      concat(longs(0xdbc01002, 1, width, height, stride, format, 0), bits);
    const shown = async (data: Uint8Array): Promise<string[]> => rows(images(emf(comment(plus(0x4008, 0x500, data), draw)))[0]);
    expect(await shown(image(0x21808, 4, 1, 1, 3, 2, 1, 0))).to.deep.equal(['010203']);
    expect(await shown(image(0x22009, 4, 1, 1, 3, 2, 1, 0))).to.deep.equal(['010203']);
    expect(await shown(image(0xe200b, 4, 1, 1, 0, 0, 0x40, 0x80)), 'multiplied').to.deep.equal(['80000080']);
    const refused: Record<string, Uint8Array> = {
      'not a bitmap': longs(0xdbc01002, 2, 1, 1, 4, 0x26200a, 0, 0), short: raw.slice(0, 20), 'pixel format': image(0x30803, 4, 1, 1, 0, 0, 0, 0),
      'no height': image(0x26200a, 4, 1, 0, 0, 0, 0, 0), huge: image(0x26200a, 262_140, 0xffff, 0xffff, 0, 0, 0, 0),
      'narrow rows': image(0x26200a, 3, 1, 1, 0, 0, 0, 0), 'negative rows': image(0x26200a, -4, 1, 1, 0, 0, 0, 0), cut: raw.slice(0, 32),
      'a file of another kind': concat(longs(0xdbc01002, 1, 0, 0, 0, 0, 1), new TextEncoder().encode('<svg/>')),
    };
    for (const [name, data] of Object.entries(refused)) {
      expect(failureOf(() => emf(comment(plus(0x4008, 0x500, data), draw))), name).to.equal('BinaryFormatError');
    }
    const relative = plus(0x401b, 0x4800, concat(longs(0, 2), floats(0, 0, 1, 1), longs(3), words(0, 0, 9, 0, 0, 9)));
    for (const [name, record] of Object.entries({ 'another object': plus(0x4008, 0x300, raw), 'an empty slot': plus(0x4008, 0x501, raw) })) {
      expect(failureOf(() => emf(comment(record, draw))), name).to.equal('BinaryFormatError');
    }
    expect(failureOf(() => emf(comment(plus(0x4008, 0x500, raw), relative))), 'relative points').to.equal('BinaryFormatError');
  });

  it('joins an object stored in pieces, and an embedded file', () => {
    const file = concat(longs(0xdbc01002, 1, 0, 0, 0, 0, 1), TINY_PNG);
    const size = longs(file.length);
    const pieces = [plus(0x4008, 0x8500, concat(size, file.slice(0, 40))), plus(0x4008, 0x8500, concat(size, file.slice(40)))];
    const points = plus(0x401b, 0x4000, concat(longs(0, 2), floats(0, 0, 1, 1), longs(3), words(0, 0, 9, 0, 0, 9)));
    const svg = emf(comment(pieces[0]!), comment(pieces[1]!, points));
    expect([images(svg).length, svg.getAttribute('viewBox')]).to.deep.equal([1, '0 0 9 9']);
    const last = emf(comment(pieces[0]!, plus(0x4008, 0x500, file.slice(40)), points));
    expect(images(last).length, 'a last piece without the mark').to.equal(1);
    const forged = plus(0x4008, 0x8500, concat(longs(0x7fffffff), file));
    expect(failureOf(() => emf(comment(forged, points)))).to.equal('BinaryFormatError');
  });

  it('charges every repetition of a picture, and never fails in another way on damaged files', async () => {
    const budget = new MetafileBudget();
    budget.output.spend(64 * 1024 * 1024 - 500);
    const file = buildEmf([comment(plus(0x4008, 0x500, raw), ...Array.from({ length: 20 }, () => draw))]);
    expect(failureOf(() => parseEmf(file, document, budget))).to.equal('LyraResourceLimitError');
    const box = [0, 0, 2, 2] as const;
    const sources = [
      file, buildEmf([emfStretch(COLOR_DIB, box, box), emfCopy(114, COLOR_DIB, box, box, 0x01ff0000), emfCopy(116, COLOR_DIB, box, box, 1)]),
    ];
    await fc.assert(fc.property(
      fc.nat(1), fc.array(fc.tuple(fc.nat(600), fc.nat(255)), { maxLength: 6 }), (which, edits) => {
        expect([null, 'BinaryFormatError', 'LyraResourceLimitError'])
          .to.include(failureOf(() => parseEmf(damage(sources[which]!, edits), document)));
      },
    ), propertyRuns());
  });
});

it('stops a drawing that runs out of time', () => {
  const slow = new MetafileBudget(-1);
  expect(failureOf(() => parseEmf(buildEmf([emfStretch(COLOR_DIB, [0, 0, 2, 2], [0, 0, 2, 2])]), document, slow))).to.equal('LyraResourceLimitError');
  const forged = COLOR_DIB.slice();
  writeLong(forged, 4, 0x10000);
  expect(decodeDib(new BinaryReader(forged), { header: 0, bits: null }, new MetafileBudget())).to.equal(null);
});

describe('bitmap and PNG hardening regressions', () => {
  const pngWithDimensions = (width: number, height: number): Uint8Array => {
    const bytes = TINY_PNG.slice();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    view.setUint32(16, width, false);
    view.setUint32(20, height, false);
    return bytes;
  };
  const plus = (type: number, flags: number, data: Uint8Array): Uint8Array => concat(words(type, flags), longs(12 + data.length, data.length), data);
  const comment = (...records: Uint8Array[]): Uint8Array => {
    const data = concat(...records);
    return emfRecord(70, concat(longs(data.length + 4, 0x2b464d45), data));
  };
  const floats = (...values: number[]): Uint8Array => new Uint8Array(new Float32Array(values).buffer);

  it('caps excessive offscreen RLE runs instead of amplifying CPU', () => {
    const palette = [[0, 0, 0, 0], [255, 0, 0, 0]] as const;
    const hugeRuns = new Uint8Array(4_000);
    for (let i = 0; i < hugeRuns.length; i += 2) {
      hugeRuns[i] = 0xff;
      hugeRuns[i + 1] = 0x01;
    }
    const dib = buildDib({ width: 1, height: 1, depth: 8, compression: 1, palette, bits: hugeRuns });
    expect(failureOf(() => decodeDib(new BinaryReader(dib), { header: 0, bits: null }, new MetafileBudget())))
      .to.equal('LyraResourceLimitError');
  });

  it('returns null instead of throwing for truncated BIT_FIELDS masks with explicit bits offset', () => {
    const headerOnly = concat(longs(40, 1, 1), words(1, 32), longs(3, 0, 0, 0, 0, 0));
    const buffer = concat(longs(0xff0000), headerOnly);
    // Explicit bits at offset 0 while 40-byte BIT_FIELDS header sits at the end without 12 mask bytes.
    expect(decodeDib(new BinaryReader(buffer), { header: 4, bits: 0, bitsLength: 4 }, new MetafileBudget())).to.equal(null);
    const badBitmap = emfRecord(81, concat(
      longs(0, 0, 10, 10, 0, 0, 0, 0, 1, 1, 84, 40, 80, 4, 0, 0xcc0020, 1, 1),
      longs(0xff0000),
      headerOnly,
    ));
    const svg = emf(emfRecord(43, longs(0, 0, 10, 10)), badBitmap);
    expect(svg.querySelectorAll('path').length).to.equal(1);
  });

  it('refuses an alpha mask that is cut off, and pixels that start inside the masks', () => {
    const header = (compression: number): Uint8Array => concat(longs(40, 1, 1), words(1, 32), longs(compression, 0, 0, 0, 0, 0));
    const masks = longs(0xff0000, 0xff00, 0xff);
    const decode = (bytes: Uint8Array, bits: number): boolean =>
      decodeDib(new BinaryReader(bytes), { header: 4, bits }, new MetafileBudget(), { alpha: true }) !== null;
    const pixel = longs(0x80c89664);
    expect(decode(concat(pixel, header(6), masks), 0), 'no alpha mask').to.equal(false);
    expect(decode(concat(pixel, header(6), masks, pixel), 56), 'pixels in place of the alpha mask').to.equal(false);
    expect(decode(concat(pixel, header(3), masks), 52), 'pixels in place of a colour mask').to.equal(false);
    for (const [compression, own] of [[3, masks], [6, concat(masks, longs(0xff000000))]] as const) {
      expect(decode(concat(pixel, header(compression), own), 4), `pixels on the header, compression ${compression}`).to.equal(false);
    }
    expect(decode(concat(pixel, header(6), masks, longs(0xff000000)), 0), 'pixels before the header').to.equal(true);
    expect(decode(concat(pixel, header(6), masks, longs(0xff000000), pixel), 60), 'pixels after four masks').to.equal(true);
    expect(decode(concat(pixel, header(3), masks, pixel), 56), 'pixels after three masks').to.equal(true);
  });

  it('charges actual decoded pixel dimensions for embedded PNG/JPEG bitmaps in DIB and EMF+', () => {
    const tooWidePng = pngWithDimensions(5_000, 5_000);
    const largePng = pngWithDimensions(4_000, 4_000);
    const dibOver = buildDib({ width: 1, height: 1, depth: 0, compression: 5, bits: tooWidePng });
    expect(decodeDib(new BinaryReader(dibOver), { header: 0, bits: null }, new MetafileBudget())).to.equal(null);

    const dibLarge = buildDib({ width: 1, height: 1, depth: 0, compression: 5, bits: largePng });
    const dibBudget = new MetafileBudget();
    for (let i = 0; i < 4; i += 1) {
      expect(decodeDib(new BinaryReader(dibLarge), { header: 0, bits: null }, dibBudget)).to.not.equal(null);
    }
    expect(failureOf(() => decodeDib(new BinaryReader(dibLarge), { header: 0, bits: null }, dibBudget)))
      .to.equal('LyraResourceLimitError');

    const draw = plus(0x401a, 0, concat(longs(0, 2), floats(0, 0, 1, 1, 0, 0, 10, 10)));
    const compressedOver = concat(longs(0xdbc01002, 1, 0, 0, 0, 0, 1), tooWidePng);
    expect(failureOf(() => emf(comment(plus(0x4008, 0x500, compressedOver), draw)))).to.equal('BinaryFormatError');

    const compressedLarge = concat(longs(0xdbc01002, 1, 0, 0, 0, 0, 1), largePng);
    const fiveDistinct = comment(...Array.from({ length: 5 }, (_, slot) => concat(
      plus(0x4008, 0x500 | slot, compressedLarge),
      plus(0x401a, slot, concat(longs(0, 2), floats(0, 0, 1, 1, 0, 0, 10, 10))),
    )));
    expect(failureOf(() => emf(fiveDistinct))).to.equal('LyraResourceLimitError');
  });

  it('encodes multi-window PNGs accurately and stops early when output or time budgets are exhausted', async () => {
    const width = 160;
    const height = 120;
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        rgba[at] = (x * 3 + y) & 255;
        rgba[at + 1] = (y * 5) & 255;
        rgba[at + 2] = (x ^ y) & 255;
        rgba[at + 3] = (x + y) % 17 === 0 ? 128 : 255;
      }
    }
    const png = encodePng({ width, height, rgba }, new MetafileBudget());
    const url = `data:image/png;base64,${btoa(Array.from(png, (byte) => String.fromCharCode(byte)).join(''))}`;
    const decoded = (await pngRows(url)).join(' ').replaceAll(' ', '');
    const expected = Array.from(rgba, (value) => value.toString(16).padStart(2, '0')).join('');
    expect(decoded).to.equal(expected);

    const tight = new MetafileBudget();
    tight.output.spend(64 * 1024 * 1024 - 120);
    expect(failureOf(() => encodePng({ width, height, rgba }, tight))).to.equal('LyraResourceLimitError');
    expect(failureOf(() => encodePng({ width, height, rgba }, new MetafileBudget(-1)))).to.equal('LyraResourceLimitError');
  });

  it('decodes monochrome 1-bit bitmaps, checks time on long valid RLE streams, and validates padded/malformed embedded JPEGs and PNGs', async () => {
    // 1. Monochrome option overrides 1-bit palette (including paletteIndexes) and leaves 8-bit bitmaps indexed.
    const red = [0, 0, 255, 0] as const;
    const blue = [255, 0, 0, 0] as const;
    const monoDib = buildDib({ width: 2, height: 1, depth: 1, palette: [red, blue], bits: [0b01000000, 0, 0, 0] });
    const monoDecoded = decodeDib(
      new BinaryReader(monoDib),
      { header: 0, bits: null },
      new MetafileBudget(),
      { monochrome: true },
    );
    expect(monoDecoded !== null && 'rgba' in monoDecoded.content).to.equal(true);
    const monoUrl = `data:image/png;base64,${btoa(String.fromCharCode(...encodePng(monoDecoded!.content as { width: number; height: number; rgba: Uint8Array })))}`;
    expect(await pngRows(monoUrl)).to.deep.equal(['000000 ffffff']);

    const monoIndexedDib = concat(longs(40, 2, 1), words(1, 1), longs(0, 4, 0, 0, 2, 0), words(0, 1), [0b01000000, 0, 0, 0]);
    const monoIndexedDecoded = decodeDib(
      new BinaryReader(monoIndexedDib),
      { header: 0, bits: null, paletteIndexes: true },
      new MetafileBudget(),
      { monochrome: true },
    );
    expect(monoIndexedDecoded !== null && 'rgba' in monoIndexedDecoded.content).to.equal(true);

    // Direct budgetedRasterPicture call with default declaredPixels covers the default parameter.
    expect(budgetedRasterPicture(TINY_PNG, new MetafileBudget())?.mimeType).to.equal('image/png');

    const eightBit = buildDib({ width: 2, height: 1, depth: 8, palette: [red, blue], bits: [0, 1, 0, 0] });
    const eightDecoded = decodeDib(
      new BinaryReader(eightBit),
      { header: 0, bits: null },
      new MetafileBudget(),
      { monochrome: true },
    );
    expect(eightDecoded !== null && 'rgba' in eightDecoded.content).to.equal(true);

    // 2. Long valid RLE8 stream crosses the 4096-step periodic time-budget check cleanly.
    const palette = [[0, 0, 0, 0], [0, 255, 0, 0]] as const;
    const rows64: number[] = [];
    for (let y = 0; y < 64; y += 1) {
      for (let x = 0; x < 64; x += 1) rows64.push(1, (x + y) & 1);
      rows64.push(0, 0);
    }
    rows64.push(0, 1);
    const longRle = buildDib({ width: 64, height: 64, depth: 8, compression: 1, palette, bits: rows64 });
    const longDecoded = decodeDib(new BinaryReader(longRle), { header: 0, bits: null }, new MetafileBudget());
    expect(longDecoded !== null && longDecoded.width === 64 && longDecoded.height === 64).to.equal(true);

    // 3. Embedded JPEG with fill bytes + APP0 segment succeeds; malformed JPEGs and truncated PNGs fail closed.
    const paddedJpeg = concat(
      [0xff, 0xd8],
      [0xff, 0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46],
      [0xff, 0xc0, 0x00, 0x09, 0x08, 0x00, 0x02, 0x00, 0x03, 0x00],
    );
    const validJpegDib = buildDib({ width: 3, height: 2, depth: 0, compression: 4, bits: paddedJpeg });
    const jpegDecoded = decodeDib(new BinaryReader(validJpegDib), { header: 0, bits: null }, new MetafileBudget());
    expect(jpegDecoded !== null && !('rgba' in jpegDecoded.content) && jpegDecoded.content.mimeType === 'image/jpeg').to.equal(true);

    const malformedPictures = [
      concat([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
      concat([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00]),
      concat([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
      TINY_PNG.slice(0, 16),
    ];
    for (const bad of malformedPictures) {
      const compression = bad[0] === 0x89 ? 5 : 4;
      const badDib = buildDib({ width: 1, height: 1, depth: 0, compression, bits: bad });
      expect(decodeDib(new BinaryReader(badDib), { header: 0, bits: null }, new MetafileBudget())).to.equal(null);
    }
  });
});
