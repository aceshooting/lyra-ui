import { expect } from '@open-wc/testing';
import {
  buildEmf, buildWmf, concat, emfRecord, failureOf, latin, longs, TINY_PNG, wmfRecord, words, writeLong,
} from '../../../test/legacy-office-fixtures.js';
import { buildDib, COLOR_DIB, emfCopy, emfStretch, pngRows } from '../../../test/metafile-fixtures.js';
import { encodeUtf16Le } from '../../../test/cfbf-fixture.js';
import { parseEmf } from './emf-parser.js';
import { parseWmf } from './wmf-parser.js';

type Attributes = Record<string, string | null>;
const emf = (...records: Uint8Array[]): SVGSVGElement => parseEmf(buildEmf(records), document);
const wmf = (...records: Uint8Array[]): SVGSVGElement => parseWmf(buildWmf(records), document);
const outlines = (svg: SVGSVGElement): string[] => [...svg.querySelectorAll('path')].map((path) => path.getAttribute('d')!);
const read = (svg: SVGSVGElement, selector: string, ...names: string[]): Attributes[] => [...svg.querySelectorAll(selector)]
  .map((element) => Object.fromEntries(names.map((name) => [name, element.getAttribute(name)])));
const curves = (outline: string | undefined): number => outline!.split('C').length - 1;

const floats = (...values: number[]): Uint8Array => new Uint8Array(new Float32Array(values).buffer);
const move = (x: number, y: number): Uint8Array => emfRecord(27, longs(x, y));
const line = (x: number, y: number): Uint8Array => emfRecord(54, longs(x, y));
const box = (type: number, ...values: number[]): Uint8Array => emfRecord(type, longs(...values));
const select = (handle: number): Uint8Array => box(37, handle);
/** A point-list record; types from 85 on store 16-bit points. */
const list = (type: number, ...points: number[]): Uint8Array =>
  emfRecord(type, concat(longs(0, 0, 0, 0, points.length / 2), (type > 8 ? words : longs)(...points)));
const figures = (type: number, ...lists: number[][]): Uint8Array => emfRecord(type, concat(
  longs(0, 0, 0, 0, lists.length, lists.flat().length / 2, ...lists.map((points) => points.length / 2)),
  (type > 8 ? words : longs)(...lists.flat()),
));

describe('enhanced metafile records', () => {
  it('draws every point list in both point widths, and continues from the current position', () => {
    for (const shift of [0, 83]) {
      expect(outlines(emf(
        list(2 + shift, 0, 0, 1, 1, 2, 2, 3, 3), list(3 + shift, 0, 0, 4, 0, 4, 4), list(4 + shift, 0, 0, 4, 0, 4, 4),
        move(5, 5), list(5 + shift, 6, 6, 7, 7, 8, 8), list(6 + shift, 9, 9), line(1, 1),
        figures(7 + shift, [0, 0, 1, 0], [0, 2, 1, 2]), figures(8 + shift, [0, 0, 9, 0, 9, 9], [1, 1, 2, 1, 2, 2]),
      )), `types from ${2 + shift}`).to.deep.equal([
        'M0 0C1 1 2 2 3 3', 'M0 0L4 0L4 4Z', 'M0 0L4 0L4 4', 'M5 5C6 6 7 7 8 8', 'M8 8L9 9', 'M9 9L1 1',
        'M0 0L1 0M0 2L1 2', 'M0 0L9 0L9 9ZM1 1L2 1L2 2Z',
      ]);
    }
    expect(outlines(emf(list(2), list(6), list(88), list(3, 4, 4), line(1, 1))), 'too few points').to.deep.equal(['M0 0L1 1']);
  });

  it('maps coordinates by fixed and proportional modes, origins and world transforms', () => {
    const place = (...records: Uint8Array[]): string => outlines(emf(...records, line(10, 10)))[0]!;
    const world = [2, 0, 0, 2, 5, 0] as const;
    const change = (mode: number, ...values: number[]): Uint8Array => emfRecord(36, concat(floats(...values), longs(mode)));
    // One device unit is a millimetre here; the fixed modes count upwards.
    expect(place(box(17, 2)), 'tenths of a millimetre').to.equal('M0 0L1 -1');
    expect(place(box(17, 7), box(9, 10, 10), box(11, 100, -50)), 'one scale for both axes').to.equal('M0 0L50 -50');
    expect(place(box(17, 8), box(9, 0, 0), box(11, 30, 30)), 'empty window').to.equal('M0 0L10 10');
    expect(place(box(17, 8), box(10, 5, 0), box(12, 0, 3)), 'origins').to.equal('M-5 3L5 13');
    expect(place(emfRecord(33), box(17, 2), emfRecord(33), box(17, 3), box(34, 1)), 'the oldest saved state').to.equal('M0 0L10 10');
    expect(place(emfRecord(35, floats(...world))), 'set').to.equal('M5 0L25 20');
    expect(place(change(4, ...world)), 'replace').to.equal('M5 0L25 20');
    expect(place(change(4, ...world), change(2, 1, 0, 0, 1, 1, 0)), 'before').to.equal('M7 0L27 20');
    expect(place(change(4, ...world), change(3, 1, 0, 0, 1, 1, 0)), 'after').to.equal('M6 0L26 20');
    expect(place(change(4, ...world), change(1, 9, 9, 9, 9, 9, 9)), 'reset').to.equal('M0 0L10 10');
    expect(place(change(9, ...world)), 'unknown change').to.equal('M0 0L10 10');
    expect(failureOf(() => place(emfRecord(35, floats(NaN, 0, 0, 1, 0, 0))))).to.equal('BinaryFormatError');
    const overflow = Array.from({ length: 12 }, () => change(3, 3e38, 0, 0, 3e38, 3e38, 0));
    expect(failureOf(() => place(...overflow)), 'grows past every number').to.equal('BinaryFormatError');
  });

  it('draws chords, pies, joined arcs and rounded boxes', () => {
    const quarter = [0, 0, 20, 20, 20, 10, 10, 0] as const;
    const [chord, pie, joined, after, clockwise, whole, turned, round, square] = outlines(emf(
      box(46, ...quarter), box(47, ...quarter), move(30, 10), box(55, ...quarter), line(0, 0),
      box(57, 2), box(45, ...quarter), box(45, 0, 0, 20, 20, 20, 10, 20, 10),
      box(57, 1), box(45, 0, 0, 20, 20, 20, 10, 20, 10),
      box(44, 20, 30, 0, 0, 10, 20), box(44, 0, 0, 20, 30, 0, 20), box(42, 5, 5, 5, 20),
    ));
    expect([chord!.startsWith('M20 10C'), curves(chord), chord!.endsWith('10 0Z')]).to.deep.equal([true, 1, true]);
    expect([pie!.startsWith('M10 10L20 10C'), pie!.endsWith('10 0Z')]).to.deep.equal([true, true]);
    expect([joined!.startsWith('M30 10L20 10C'), after]).to.deep.equal([true, 'M10 0L0 0']);
    expect([curves(clockwise), curves(whole), curves(turned)], 'the long way round, and all of it').to.deep.equal([3, 4, 4]);
    expect([round!.startsWith('M20 20L20 20C'), curves(round), round!.endsWith('Z')]).to.deep.equal([true, 4, true]);
    expect(square).to.equal('M0 0L20 0L20 30L0 30Z');
  });

  it('paints path brackets once, and nothing after an aborted one', () => {
    const svg = emf(
      emfRecord(59), move(1, 1), line(5, 1), list(5, 6, 1, 7, 2, 7, 3), box(55, 0, 0, 20, 20, 20, 10, 10, 0), emfRecord(60), box(63, 0, 0, 0, 0),
      emfRecord(59), box(43, 0, 0, 5, 5), emfRecord(60), box(64, 0, 0, 0, 0),
      emfRecord(59), line(9, 9), emfRecord(68), box(62, 0, 0, 0, 0), emfRecord(61),
    );
    expect(read(svg, 'path', 'fill', 'stroke')).to.deep.equal([{ fill: '#ffffff', stroke: '#000000' }, { fill: 'none', stroke: '#000000' }]);
    expect(outlines(svg)[0]!.startsWith('M1 1M1 1L5 1C6 1 7 2 7 3L20 10C')).to.equal(true);
  });

  it('paints with every kind of pen and brush, and ignores deleted and other objects', () => {
    const pattern = buildDib({ width: 2, height: 1, depth: 24, bits: [0, 0, 0, 64, 64, 64, 0, 0] });
    const patterned = (type: number, handle: number): Uint8Array =>
      emfRecord(type, concat(longs(handle, 0, 32, 40, 72, pattern.length - 40), pattern));
    const shape = box(43, 0, 0, 9, 9);
    const svg = emf(
      box(38, 1, 2, 3, 0, 0x0000ff), select(1), shape,
      emfRecord(95, longs(2, 0, 0, 0, 0, 0x10000, 4, 0, 0x00ff00, 0, 0)), select(2), shape,
      box(38, 3, 5, 1, 0, 0), select(3), box(39, 4, 2, 0xff0000, 0), select(4), box(19, 2), shape,
      box(39, 5, 3, 0, 0), select(5), shape, patterned(94, 6), select(6), shape, patterned(93, 7), select(7), shape,
      box(39, 4, 0, 0x112233, 0), box(40, 4), select(4), box(49, 1, 0), select(1), shape,
      box(39, 4, 1, 0, 0), select(4), shape,
    );
    expect(read(svg, 'path', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-dasharray').map((path) => Object.values(path))).to.deep.equal([
      ['#ffffff', null, 'evenodd', '#ff0000', '3', '9 6'], ['#ffffff', null, 'evenodd', '#00ff00', '4', null],
      ['#0000ff', '0.5', null, null, null, null], ['#c0c0c0', null, null, null, null, null],
      ['#202020', null, null, null, null, null], ['#202020', null, null, null, null, null],
      ['#202020', null, null, null, null, null],
    ]);
  });

  it('places styled text by its alignment, over an opaque box', () => {
    const font = (face: string, height: number, ...flags: number[]): Uint8Array => emfRecord(82, concat(
      longs(1, height, 0, 900, 0, 700), flags, longs(0), encodeUtf16Le(face), new Uint8Array(64 - face.length * 2),
    ));
    const text = (content: string, options: number, wide = true): Uint8Array => emfRecord(wide ? 84 : 83, concat(
      longs(0, 0, 0, 0, 1, 0, 0, 50, 20, content.length, 76, options, 1, 2, 30, 12, 0), wide ? encodeUtf16Le(content) : latin(content),
    ));
    const names = ['font-size', 'font-family', 'fill', 'font-weight', 'font-style', 'text-decoration', 'text-anchor', 'dy', 'transform'];
    const svg = emf(
      box(24, 0x0000ff), box(25, 0x00ffff), font('Courier New', -10, 1, 1, 0, 0), select(1), box(22, 6 | 24), text('mid', 2),
      box(22, 2 | 8), text('end', 0x2000, false), font('Times', -10, 0, 0, 0, 0), select(1), box(22, 0), text('top', 0),
      font('Symbol', -10, 0, 0, 0, 2), select(1), text('ab', 0),
    );
    expect(read(svg, 'path', 'd', 'fill', 'stroke')).to.deep.equal([{ d: 'M1 2L30 2L30 12L1 12Z', fill: '#ffff00', stroke: null }]);
    expect(read(svg, 'text', ...names).map((attributes) => Object.values(attributes))).to.deep.equal([
      ['10', 'monospace', '#ff0000', '700', 'italic', 'underline', 'middle', null, 'rotate(-90 50 20)'],
      ['10', 'monospace', '#ff0000', '700', 'italic', 'underline', 'end', '-2', 'rotate(-90 50 20)'],
      ['10', 'serif', '#ff0000', '700', null, null, null, '9', 'rotate(-90 50 20)'],
      ['10', 'serif', '#ff0000', '700', null, null, null, '9', 'rotate(-90 50 20)'],
    ]);
    expect([...svg.querySelectorAll('text')].map((element) => element.textContent)).to.deep.equal(['mid', 'end', 'top', 'αβ']);
    // Right-aligned text at the current position ends there and moves it to the left.
    const moved = emf(font('Arial', -10, 0, 0, 0, 0), select(1), box(22, 1 | 2), move(60, 5), text('abcd', 0), text('ef', 0));
    expect(read(moved, 'text', 'x')).to.deep.equal([{ x: '60' }, { x: '40' }]);
    const flat = emf(line(5, 5), emfRecord(35, floats(0, 0, 0, 0, 0, 0)), box(22, 1), text('gone', 0));
    expect(flat.querySelectorAll('text').length, 'a transform that leaves no height').to.equal(0);
    // Kerning and combining marks step back.
    const kerned = emf(emfRecord(84, concat(longs(0, 0, 0, 0, 1, 0, 0, 50, 20, 2, 76, 0, 0, 0, 0, 0, 80), encodeUtf16Le('AB'), longs(-2, 10))));
    expect(read(kerned, 'text', 'textLength')).to.deep.equal([{ textLength: '8' }]);
    // Glyph numbers cannot be read, but the box behind them can be drawn.
    const glyphs = emf(text('zz', 0x12));
    expect([outlines(glyphs).length, glyphs.querySelectorAll('text').length]).to.deep.equal([1, 0]);
  });

  it('sizes the picture by its bounds without a frame, and refuses a file that is no metafile', () => {
    const file = buildEmf([line(5, 5), box(118, 0), box(70, 4, 1), box(70, 0)]);
    for (const at of [32, 36, 72, 76, 80, 84]) writeLong(file, at, 0);
    const svg = parseEmf(file, document);
    expect([svg.getAttribute('viewBox'), svg.getAttribute('width')]).to.deep.equal(['0 0 99 49', '99']);
    for (const at of [0, 4]) {
      const wrong = buildEmf([]);
      writeLong(wrong, at, 7);
      expect(failureOf(() => parseEmf(wrong, document))).to.equal('BinaryFormatError');
    }
    const empty = buildEmf([]);
    for (const at of [16, 32]) writeLong(empty, at, 0);
    expect(failureOf(() => parseEmf(empty, document)), 'no size at all').to.equal('BinaryFormatError');
    expect(failureOf(() => emf(list(88, 1, 1), box(88, 0, 0, 0, 0, 9))), 'cut point list').to.equal('BinaryFormatError');
  });

  it('draws only the part of a bitmap that its source box covers', async () => {
    const images = (svg: SVGSVGElement): Attributes[] => read(svg, 'image', 'x', 'y', 'width', 'height', 'transform', 'href');
    const svg = emf(
      emfCopy(77, COLOR_DIB, [0, 0, 4, 4], [1, 0, 2, 2], 0xcc0020), emfCopy(77, COLOR_DIB, [0, 0, 4, 4], [2, 2, -2, -2], 0xcc0020),
      emfCopy(77, COLOR_DIB, [0, 0, 4, 4], [5, 0, 2, 2], 0xcc0020), emfCopy(77, COLOR_DIB, [0, 0, 0, 4], [0, 0, 2, 2], 0xcc0020),
      emfCopy(77, COLOR_DIB, [0, 0, 4, 4], [0, 0, 2, 2], 0xaa0029), emfCopy(77, COLOR_DIB, [0, 0, 4, 4], [0, 0, 2, 2], 0xee0086),
    );
    const [part, mirrored, under] = images(svg);
    expect(svg.querySelectorAll('image').length, 'empty, outside and unchanged ones draw nothing').to.equal(3);
    expect([part!['width'], part!['height'], await pngRows(part!['href'])]).to.deep.equal(['2', '4', ['00ff00', 'ffffff']]);
    expect(mirrored!['transform']).to.equal('matrix(-4 0 0 -4 4 4)');
    expect(await pngRows(under!['href']), 'a picture without black hides everything below').to.deep.equal(['ff0000 00ff00', '0000ff ffffff']);
    const stored = buildDib({ width: 2, height: 2, depth: 0, compression: 5, bits: TINY_PNG });
    for (const record of [
      emfStretch(stored, [0, 0, 9, 9], [0, 0, 1, 1]), emfStretch(stored, [0, 0, 9, 9], [0, 0, 2, 2], 0x330008),
      emfCopy(77, COLOR_DIB, [0, 0, 4, 4], [0, 0, 2, 2], 0x660046), emfCopy(77, COLOR_DIB, [0, 0, 4, 4], [0, 0, 2, 2], 0x123456),
    ]) expect(failureOf(() => emf(record)), 'needs what lies below, or decoded pixels').to.equal('BinaryFormatError');
  });
});

describe('Windows metafile records', () => {
  it('draws lines, polygons, arcs and rounded boxes from reversed parameters', () => {
    const quarter = [0, 10, 10, 20, 20, 20, 0, 0] as const;
    const [polyline, polygons, arc, pie, chord, round, ellipse, moved] = outlines(wmf(
      wmfRecord(0x0325, 2, 0, 0, 5, 5), wmfRecord(0x0538, 2, 3, 3, 0, 0, 9, 0, 9, 9, 1, 1, 2, 1, 2, 2),
      wmfRecord(0x0817, ...quarter), wmfRecord(0x081a, ...quarter), wmfRecord(0x0830, ...quarter),
      wmfRecord(0x061c, 10, 20, 30, 20, 0, 0), wmfRecord(0x0418, 9, 9, 0, 0), wmfRecord(0x0214, 3, 4), wmfRecord(0x0213, 7, 8),
    ));
    expect([polyline, polygons]).to.deep.equal(['M0 0L5 5', 'M0 0L9 0L9 9ZM1 1L2 1L2 2Z']);
    expect([arc!.endsWith('10 0'), pie!.startsWith('M10 10L20 10C'), chord!.endsWith('10 0Z')]).to.deep.equal([true, true, true]);
    expect([curves(round), curves(ellipse), moved]).to.deep.equal([4, 4, 'M4 3L8 7']);
  });

  it('keeps saved states, fill rules and grey pattern brushes, and paints blocks without a bitmap', () => {
    const shape = wmfRecord(0x041b, 9, 9, 0, 0);
    const svg = wmf(
      wmfRecord(0x001e), wmfRecord(0x02fc, 0, 0x00ff, 0, 0), wmfRecord(0x012d, 0), wmfRecord(0x0106, 2), shape,
      wmfRecord(0x0127, -1), wmfRecord(0x0127, -1), shape, wmfRecord(0x01f9, 0), wmfRecord(0x012d, 1), wmfRecord(0x01f0, 9), shape,
      wmfRecord(0x06ff, 0), wmfRecord(0x012d, 2), wmfRecord(0x061d, 0x21, 0xf0, 4, 6, 1, 2), wmfRecord(0x0b41, 0x62, 0xff, 0, 0, 0, 0, 0, 4, 6, 1, 2),
      wmfRecord(0x0940, 0x42, 0, 0, 0, 0, 4, 6, 1, 2), wmfRecord(0x0922, 0), wmfRecord(0x7777, 0),
    );
    expect(read(svg, 'path', 'd', 'fill', 'fill-rule').map((path) => Object.values(path))).to.deep.equal([
      ['M0 0L9 0L9 9L0 9Z', '#ff0000', null], ['M0 0L9 0L9 9L0 9Z', '#ffffff', 'evenodd'], ['M0 0L9 0L9 9L0 9Z', '#c0c0c0', 'evenodd'],
      ['M2 1L8 1L8 5L2 5Z', '#c0c0c0', 'evenodd'], ['M2 1L8 1L8 5L2 5Z', '#ffffff', 'evenodd'], ['M2 1L8 1L8 5L2 5Z', '#000000', 'evenodd'],
    ]);
  });

  it('places boxed text, and adds up the advances of two-byte letters', () => {
    const face = concat(words(-10, 0, 0, 0, 400), [0, 0, 0, 128, 0, 0, 0, 0], new Uint8Array(32));
    const bytes = [0x93, 0xfa, 0xb1, 0x41];
    const svg = wmf(
      wmfRecord(0x02fb, ...new Uint16Array(face.buffer)), wmfRecord(0x012d, 0), wmfRecord(0x012e, 24),
      wmfRecord(0x0a32, 20, 5, 4, 2, 1, 2, 30, 12, ...new Uint16Array(Uint8Array.from(bytes).buffer), 6, 5, 4, 7),
      wmfRecord(0x0a32, 20, 5, 1, 4, 1, 2, 30, 12, 0xfa), wmfRecord(0x0a32, 40, 5, 1, 0, 0x93, 6),
    );
    expect(outlines(svg), 'only an opaque box is painted').to.deep.equal(['M1 2L30 2L30 12L1 12Z']);
    expect([...svg.querySelectorAll('text')].map((text) => [text.textContent!.length, text.getAttribute('textLength')]).slice(0, 1))
      .to.deep.equal([[3, '22']]);
    expect(svg.querySelector('text')?.textContent).to.equal('日ｱA');
  });

  it('gives a new object the lowest free slot', () => {
    const brush = (color: number): Uint8Array => wmfRecord(0x02fc, 0, color, 0, 0);
    const paint = (slot: number): Uint8Array => concat(wmfRecord(0x012d, slot), wmfRecord(0x041b, 9, 9, 0, 0));
    const svg = wmf(brush(1), brush(2), wmfRecord(0x01f0, 0), brush(3), brush(4), paint(0), paint(1), paint(2));
    expect(read(svg, 'path', 'fill').map(({ fill }) => fill)).to.deep.equal(['#030000', '#020000', '#040000']);
  });

  it('refuses a wrong version, and a picture made only of unsupported records', () => {
    const wrong = buildWmf([]);
    wrong[24] = 8;
    expect(failureOf(() => parseWmf(wrong, document))).to.equal('BinaryFormatError');
    expect(failureOf(() => wmf(wmfRecord(0x0548, 0)))).to.equal('BinaryFormatError');
  });
});
