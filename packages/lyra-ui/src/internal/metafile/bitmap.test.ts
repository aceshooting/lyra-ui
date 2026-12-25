import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import {
  buildEmf, buildWmf, concat, damage, emfRecord, failureOf, longs, TINY_PNG, wmfRecord, words, writeLong,
} from '../../../test/legacy-office-fixtures.js';
import { buildDib, COLOR_DIB, emfCopy, emfStretch, pngRows, type DibSpec } from '../../../test/metafile-fixtures.js';
import { propertyRuns } from '../../../test/property-options.js';
import { BinaryReader } from '../binary-reader.js';
import { decodeDib } from './dib-decoder.js';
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

  it('expands literal runs, line ends and jumps, and drops pixels past a side', async () => {
    const palette = Array.from({ length: 4 }, (_value, index) => [index, 0, 0, 0] as const);
    const read = (bits: number[]): Promise<string[] | null> => pixels(buildDib({ width: 3, height: 2, depth: 8, compression: 1, palette, bits }));
    expect(await read([0, 3, 1, 2, 3, 0, 0, 0, 9, 1, 0, 1])).to.deep.equal(['000001 000001 000001', '000001 000002 000003']);
    expect(await read([0, 2, 1, 1, 2, 3])).to.deep.equal(['000000 000003 000003', '000000 000000 000000']);
    expect(await read([0, 9, 1]), 'cut off').to.deep.equal(['000000 000000 000000', '000001 000000 000000']);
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

  it('joins an object stored in pieces, and an embedded file', () => {
    const file = concat(longs(0xdbc01002, 1, 0, 0, 0, 0, 1), TINY_PNG);
    const size = longs(file.length);
    const pieces = [plus(0x4008, 0x8500, concat(size, file.slice(0, 40))), plus(0x4008, 0x8500, concat(size, file.slice(40)))];
    const points = plus(0x401b, 0x4000, concat(longs(0, 2), floats(0, 0, 1, 1), longs(3), words(0, 0, 9, 0, 0, 9)));
    const svg = emf(comment(pieces[0]!), comment(pieces[1]!, points));
    expect([images(svg).length, svg.getAttribute('viewBox')]).to.deep.equal([1, '0 0 9 9']);
    const forged = plus(0x4008, 0x8500, concat(longs(0x7fffffff), file));
    expect(failureOf(() => emf(comment(forged, points)))).to.equal('BinaryFormatError');
  });

  it('charges every repetition of a picture, and never fails in another way on damaged files', () => {
    const budget = new MetafileBudget();
    budget.output.spend(64 * 1024 * 1024 - 500);
    const file = buildEmf([comment(plus(0x4008, 0x500, raw), ...Array.from({ length: 20 }, () => draw))]);
    expect(failureOf(() => parseEmf(file, document, budget))).to.equal('LyraResourceLimitError');
    const box = [0, 0, 2, 2] as const;
    const sources = [
      file, buildEmf([emfStretch(COLOR_DIB, box, box), emfCopy(114, COLOR_DIB, box, box, 0x01ff0000), emfCopy(116, COLOR_DIB, box, box, 1)]),
    ];
    fc.assert(fc.property(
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
