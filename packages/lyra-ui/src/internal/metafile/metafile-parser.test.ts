import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import {
  buildEmf, buildWmf, concat, damage, emfRecord, emfText, failureOf, latin, longs, wmfRecord, words,
} from '../../../test/legacy-office-fixtures.js';
import { propertyRuns } from '../../../test/property-options.js';
import { parseEmf } from './emf-parser.js';
import { parseWmf } from './wmf-parser.js';

const emf = (records: readonly Uint8Array[], options?: Parameters<typeof buildEmf>[1]): SVGSVGElement =>
  parseEmf(buildEmf(records, options), document);
const wmf = (records: readonly Uint8Array[], options?: Parameters<typeof buildWmf>[1]): SVGSVGElement =>
  parseWmf(buildWmf(records, options), document);
const paths = (svg: SVGSVGElement): (string | null)[][] => [...svg.querySelectorAll('path')]
  .map((path) => ['d', 'fill', 'stroke', 'stroke-width'].map((name) => path.getAttribute(name)));
const pen = (handle: number): Uint8Array => emfRecord(38, longs(handle, 0, 2, 0, 0x0000ff));
const select = (handle: number): Uint8Array => emfRecord(37, longs(handle));

describe('enhanced metafiles', () => {
  it('draws shapes on white paper with the selected pen and brush', () => {
    const svg = emf([
      pen(1), select(1), emfRecord(39, longs(2, 0, 0x00ff00, 0)), select(2),
      emfRecord(43, longs(10, 10, 30, 20)),
      select(0x80000005), emfRecord(27, longs(0, 0)), emfRecord(54, longs(50, 25)),
      emfRecord(86, concat(longs(0, 0, 0, 0, 3), words(0, 0, 10, 0, 10, 10))),
    ]);
    expect(svg.getAttribute('viewBox')).to.equal('0 0 100 50');
    expect(svg.firstElementChild?.getAttribute('fill')).to.equal('#ffffff');
    expect(paths(svg)).to.deep.equal([
      ['M10 10L30 10L30 20L10 20Z', '#00ff00', '#ff0000', '2'],
      ['M0 0L50 25', 'none', '#ff0000', '2'],
      ['M0 0L10 0L10 10Z', 'none', '#ff0000', '2'],
    ]);
  });

  it('applies window mapping, world transforms, saved states and path brackets', () => {
    const line = (x: number): Uint8Array => concat(emfRecord(27, longs(0, 0)), emfRecord(54, longs(x, 0)));
    const scale = new Uint8Array(new Float32Array([2, 0, 0, 2, 0, 0]).buffer);
    const svg = emf([
      emfRecord(33), emfRecord(17, longs(8)), emfRecord(9, longs(10, 10)), emfRecord(11, longs(100, 50)), line(5),
      emfRecord(34, longs(-1)), line(5), emfRecord(36, concat(scale, longs(2))), line(5),
      emfRecord(59), line(1), emfRecord(54, longs(1, 1)), emfRecord(61), emfRecord(60), emfRecord(62, longs(0, 0, 0, 0)),
    ]);
    expect(paths(svg).map(([d]) => d)).to.deep.equal(['M0 0L50 0', 'M0 0L5 0', 'M0 0L10 0', 'M0 0M0 0L2 0L2 2Z']);
    expect(paths(svg)[3]!.slice(1, 3)).to.deep.equal(['#ffffff', null]);
  });

  it('keeps the drawn direction of an arc and closes a full ellipse', () => {
    const svg = emf([
      emfRecord(45, longs(0, 0, 20, 20, 20, 10, 10, 0)), emfRecord(42, longs(0, 0, 20, 20)),
    ]);
    const [arc, ellipse] = paths(svg).map(([d]) => d!);
    // Counterclockwise from three to twelve o'clock is one quarter turn.
    expect(arc!.startsWith('M20 10C')).to.equal(true);
    expect(arc!.endsWith('10 0')).to.equal(true);
    expect(arc!.split('C').length).to.equal(2);
    expect(ellipse!.split('C').length).to.equal(5);
    expect(ellipse!.endsWith('Z')).to.equal(true);
  });

  it('writes text as text nodes only', () => {
    const svg = emf([emfText('<img src=x>', 5, 6)]);
    expect(svg.querySelector('text')?.textContent).to.equal('<img src=x>');
    expect(svg.querySelectorAll('img, script, foreignObject').length).to.equal(0);
  });

  it('draws pens thinner than a pixel as hairlines', () => {
    const line = emfRecord(54, longs(500, 0));
    const svg = emf([
      emfRecord(17, longs(8)), emfRecord(9, longs(10_000, 5_000)), emfRecord(11, longs(100, 50)),
      emfRecord(38, longs(1, 0, 20, 0, 0)), select(1), line,
      emfRecord(38, longs(2, 0, 200, 0, 0)), select(2), line,
      emfRecord(95, longs(3, 0, 0, 0, 0, 0, 500, 0, 0, 0, 0)), select(3), line,
    ]);
    expect([...svg.querySelectorAll('path')].map((path) => [path.getAttribute('stroke-width'), path.getAttribute('vector-effect')]))
      .to.deep.equal([[null, 'non-scaling-stroke'], ['2', null], [null, 'non-scaling-stroke']]);
  });

  it('reads text without a rectangle and moves the current position past text drawn at it', () => {
    const spaced = (text: string): Uint8Array => emfRecord(84, concat(
      longs(0, 0, 0, 0, 1, 0, 0, 90, 90, 2, 60, 0x100, 64), latin(text[0]!), [0], latin(text[1]!), [0], longs(7, 8),
    ));
    const svg = emf([emfRecord(22, longs(1)), emfRecord(27, longs(10, 0)), spaced('ab'), spaced('cd'), emfRecord(22, longs(0)), spaced('ef')]);
    expect([...svg.querySelectorAll('text')].map((text) => [text.textContent, text.getAttribute('x'), text.getAttribute('textLength')]))
      .to.deep.equal([['ab', '10', '15'], ['cd', '25', '15'], ['ef', '90', '15']]);
  });

  it('paints block transfers without a bitmap and skips the one that changes nothing', () => {
    const block = (operation: number, bitmap = 0): Uint8Array =>
      emfRecord(76, longs(0, 0, 0, 0, 10, 10, 20, 5, operation, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, bitmap, 0, 0));
    const svg = emf([emfRecord(39, longs(2, 0, 0x00ff00, 0)), select(2), block(0xf00021), block(0x42), block(0xaa0029), block(0xcc0020, 40)]);
    expect(paths(svg)).to.deep.equal([['M10 10L30 10L30 15L10 15Z', '#00ff00', null, null], ['M10 10L30 10L30 15L10 15Z', '#000000', null, null]]);
    expect(failureOf(() => emf([block(0xcc0020, 40)]))).to.equal('BinaryFormatError');
    expect(failureOf(() => emf([block(0x550009)])), 'inverts what lies below').to.equal('BinaryFormatError');
    expect(failureOf(() => emf([block(0xaa0029)])), 'changes nothing').to.equal(null);
  });

  it('counts points that draw nothing', () => {
    const figures = 600_000;
    const lists = new Uint8Array(24 + figures * 8);
    lists.set(longs(0, 0, 0, 0, figures, figures));
    new Uint32Array(lists.buffer, 24, figures).fill(1);
    expect(failureOf(() => emf([emfRecord(91, lists)]))).to.equal('LyraResourceLimitError');
  });

  it('fails instead of showing blank when every drawing record is unsupported', () => {
    expect(failureOf(() => emf([emfRecord(81, new Uint8Array(72))]))).to.equal('BinaryFormatError');
    expect(failureOf(() => emf([emfRecord(70, longs(4, 0x2b464d45))]))).to.equal('BinaryFormatError');
    expect(failureOf(() => emf([]))).to.equal(null);
  });

  it('rejects wrong lengths, huge counts, bad handles and missing ends', () => {
    const failure = (record: Uint8Array): string | null => failureOf(() => emf([record]));
    expect(failure(longs(43, 0)), 'zero length').to.equal('BinaryFormatError');
    expect(failure(longs(43, 0xfffffffc)), 'length past the file').to.equal('BinaryFormatError');
    expect(failure(emfRecord(3, longs(0, 0, 0, 0, 0xffffffff))), 'point count').to.equal('BinaryFormatError');
    expect(failure(emfRecord(8, longs(0, 0, 0, 0, 0x40000000, 0))), 'figure count').to.equal('BinaryFormatError');
    expect(failure(emfRecord(43, [1, 2, 3, 4])), 'short record').to.equal('BinaryFormatError');
    expect(failure(pen(500)), 'handle').to.equal('BinaryFormatError');
    expect(failure(concat(...Array.from({ length: 300 }, () => emfRecord(33)))), 'saved states').to.equal('BinaryFormatError');
    expect(failureOf(() => emf([], { end: false })), 'no end').to.equal('BinaryFormatError');
  });
});

describe('Windows metafiles', () => {
  it('draws with reversed parameters, object slots and the placeable size', () => {
    const svg = wmf([
      wmfRecord(0x020b, 0, 0), wmfRecord(0x020c, 50, 100),
      wmfRecord(0x02fc, 0, 0x00ff, 0, 0), wmfRecord(0x02fa, 5, 0, 0, 0, 0), wmfRecord(0x012d, 0), wmfRecord(0x012d, 1),
      wmfRecord(0x041b, 20, 30, 10, 5),
      wmfRecord(0x01f0, 0), wmfRecord(0x02fc, 0, 0, 0xff, 0), wmfRecord(0x012d, 0), wmfRecord(0x0324, 3, 0, 0, 10, 0, 10, 10),
      wmfRecord(0x0521, 2, latin('Hi')[0]! | latin('Hi')[1]! << 8, 7, 9),
    ]);
    expect([svg.getAttribute('viewBox'), svg.getAttribute('width')]).to.deep.equal(['0 0 200 100', '192']);
    expect(paths(svg)).to.deep.equal([
      ['M10 20L60 20L60 40L10 40Z', '#ff0000', null, null],
      ['M0 0L20 0L20 20Z', '#0000ff', null, null],
    ]);
    const text = svg.querySelector('text')!;
    expect([text.textContent, text.getAttribute('x'), text.getAttribute('y')]).to.deep.equal(['Hi', '18', '14']);
  });

  it('draws a pen thinner than a displayed pixel as a hairline', () => {
    // 1,440 units an inch: fifteen units cover one pixel.
    const bytes = buildWmf([
      wmfRecord(0x02fa, 0, 10, 0, 0, 0), wmfRecord(0x02fa, 0, 30, 0, 0, 0),
      wmfRecord(0x012d, 0), wmfRecord(0x0213, 0, 100), wmfRecord(0x012d, 1), wmfRecord(0x0213, 50, 100),
    ]);
    bytes.set(words(1_440), 14);
    expect(paths(parseWmf(bytes, document)).map((path) => path[3])).to.deep.equal([null, '30']);
  });

  it('decodes text in the character set of its font, and Symbol letters as symbols', () => {
    const font = (charset: number, face: string): Uint8Array => {
      const bytes = concat(words(20, 0, 0, 0, 400), [0, 0, 0, charset, 0, 0, 0, 0], latin(face), new Uint8Array(32 - face.length));
      return wmfRecord(0x02fb, ...new Uint16Array(bytes.slice().buffer));
    };
    const text = (...bytes: number[]): Uint8Array => wmfRecord(0x0521, bytes.length, ...new Uint16Array(Uint8Array.from(bytes).buffer), 0, 0);
    const svg = wmf([
      font(128, 'Mincho'), font(204, 'Arial'), font(2, 'Symbol'),
      wmfRecord(0x012d, 0), text(0x93, 0xfa, 0x96, 0x7b), wmfRecord(0x012d, 1), text(0xc4, 0xe0), wmfRecord(0x012d, 2), text(0x61, 0xa5),
    ]);
    expect([...svg.querySelectorAll('text')].map((element) => element.textContent)).to.deep.equal(['日本', 'Да', 'α∞']);
  });

  it('keeps wide gaps between letters instead of stretching them', () => {
    const font = wmfRecord(0x02fb, 20, 0, 0, 0, 400, 0, 0, 0, 0, ...new Uint16Array(16));
    const spaced = (text: string, ...advances: number[]): Uint8Array =>
      wmfRecord(0x0a32, 0, 0, text.length, 0, ...new Uint16Array(latin(text).slice().buffer), ...advances);
    const svg = wmf([font, wmfRecord(0x012d, 0), spaced('hgta', 50, 10, 10, 90), spaced('ab', 10, 12), spaced('cd', 50, 10)]);
    expect([...svg.querySelectorAll('text')].map((text) => ['x', 'textLength'].map((name) => text.getAttribute(name)).concat(text.textContent!)))
      .to.deep.equal([['0', null, 'h'], ['50', '20', 'gt'], ['70', null, 'a'], ['0', '22', 'ab'], ['0', null, 'c'], ['50', '10', 'd']]);
  });

  it('shows pattern brushes in their average colour, or in the text colours when they have none', () => {
    const bitmap = (depth: number, palette: readonly number[], ...rows: number[]): number[] =>
      [...new Uint16Array(concat(longs(40, 8, rows.length, 1 | depth << 16, 0, 0, 0, 0, palette.length, 0, ...palette), longs(...rows)).slice().buffer)];
    const draw = (style: number, ...data: number[]): string | null => paths(wmf([
      wmfRecord(0x0209, 0x00ff, 0), wmfRecord(0x0201, 0, 0xff), wmfRecord(0x0142, style, 0, ...data), wmfRecord(0x012d, 0), wmfRecord(0x041b, 9, 9, 0, 0),
    ]))[0]![1]!;
    expect(draw(3, ...bitmap(1, [0, 0xffffff], 0xff, 0xff))).to.equal('#0000ff');
    expect(draw(3, ...bitmap(1, [0, 0xffffff], 0x55, 0xaa))).to.equal('#800080');
    expect(draw(5, ...bitmap(1, [0x102030, 0x304050], 0x0f))).to.equal('#203040');
    expect(draw(5, ...bitmap(8, [0x102030], 0, 0).slice(0, -4)), 'cut off').to.equal('#c0c0c0');
  });

  it('sizes a bare metafile by its window and refuses one without a size', () => {
    expect(wmf([wmfRecord(0x020c, 0xffff - 49, 100), wmfRecord(0x0213, 0xffff - 9, 10)], { placeable: false }).getAttribute('viewBox'))
      .to.equal('0 0 100 50');
    expect(failureOf(() => wmf([], { placeable: false }))).to.equal('BinaryFormatError');
  });

  it('rejects wrong lengths, undeclared objects and missing ends', () => {
    expect(failureOf(() => wmf([concat(longs(1), words(0x041b))]))).to.equal('BinaryFormatError');
    expect(failureOf(() => wmf([concat(longs(0xffffffff), words(0x041b))]))).to.equal('BinaryFormatError');
    expect(failureOf(() => wmf([wmfRecord(0x0324, 0xffff)]))).to.equal('BinaryFormatError');
    expect(failureOf(() => wmf([wmfRecord(0x00f7), wmfRecord(0x00f7)], { objects: 1 }))).to.equal('BinaryFormatError');
    expect(failureOf(() => wmf(Array.from({ length: 5_000 }, () => wmfRecord(0x00f7)), { objects: 65_535 })))
      .to.equal('LyraResourceLimitError');
    expect(failureOf(() => wmf([], { end: false }))).to.equal('BinaryFormatError');
  });

  it('rejects oversized EMF and WMF text character counts before decoding or allocating advances', () => {
    // EMF EMR_EXTTEXTOUTA with 1,000,001 bytes of text and an advances offset pointing past it.
    const count = 1_000_001;
    const textStart = 76;
    const textBytes = new Uint8Array(count);
    const padded = (count + 3) & ~3;
    const emfBody = new Uint8Array(textStart - 8 + padded);
    const view = new DataView(emfBody.buffer);
    view.setUint32(44 - 8, count, true);
    view.setUint32(48 - 8, textStart, true);
    view.setUint32(52 - 8, 0, true);
    view.setUint32(72 - 8, textStart + padded, true);
    emfBody.set(textBytes, textStart - 8);
    expect(failureOf(() => emf([emfRecord(83, emfBody)]))).to.equal('LyraResourceLimitError');

    // WMF cumulative META_TEXTOUT exceeding 1,000,000 characters across records.
    const chunk = new Uint16Array(10_000).fill(0x4141);
    const repeated = wmfRecord(0x0521, 20_000, ...chunk, 0, 0);
    expect(failureOf(() => wmf(Array.from({ length: 51 }, () => repeated)))).to.equal('LyraResourceLimitError');
  });
});

it('ends damaged metafiles in a bounded error or a drawing', async () => {
  const samples = [
    buildEmf([pen(1), select(1), emfRecord(43, longs(1, 2, 3, 4)), emfRecord(8, longs(0, 0, 0, 0, 1, 2, 2, 0, 0, 5, 5)), emfText('text', 1, 1)]),
    buildWmf([wmfRecord(0x02fa, 0, 1, 0, 0, 0), wmfRecord(0x012d, 0), wmfRecord(0x0538, 1, 2, 0, 0, 5, 5), wmfRecord(0x0817, 1, 2, 3, 4, 9, 9, 0, 0)]),
  ];
  await fc.assert(fc.property(
    fc.constantFrom(0, 1),
    fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 0, max: 255 })), { maxLength: 8 }),
    fc.double({ min: 0.5, max: 1, noNaN: true }),
    (kind, edits, keep) => {
      const bytes = damage(samples[kind]!, edits, keep);
      const failure = failureOf(() => (kind === 0 ? parseEmf : parseWmf)(bytes, document));
      expect([null, 'BinaryFormatError', 'LyraResourceLimitError']).to.include(failure);
    },
  ), propertyRuns());
});
