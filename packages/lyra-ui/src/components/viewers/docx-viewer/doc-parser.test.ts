import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { buildCfbf } from '../../../../test/cfbf-fixture.js';
import { buildDoc, buildEmf, concat, damage, docPicture, failureOf, longs, record, TINY_PNG, words, writeLong, type DocSpec } from '../../../../test/legacy-office-fixtures.js';
import { metafileBlip } from '../../../../test/metafile-fixtures.js';
import { propertyRuns } from '../../../../test/property-options.js';
import { parseCfbf, readRootStream } from '../../../internal/cfbf.js';
import { buildDocContent } from './doc-content.js';
import { parseDoc } from './doc-parser.js';

const paragraph = (text: string, style = 0, properties: readonly number[] = []): DocSpec['paragraphs'][number] =>
  ({ text: `${text}\r`, style, properties });
const property = (opcode: number, ...operand: number[]): Uint8Array => concat(words(opcode), operand);
const IN_TABLE = property(0x2416, 1);
const cell = (text: string, ...more: Uint8Array[]): DocSpec['paragraphs'][number] =>
  ({ text: `${text}\x07`, properties: [...concat(IN_TABLE, ...more)] });
const rowEnd = cell('', property(0x2417, 1));
const markup = (spec: DocSpec): string => {
  const host = document.createElement('div');
  host.append(buildDocContent(document, parseDoc(buildDoc(spec)).blocks));
  return host.innerHTML;
};

describe('Word binary documents', () => {
  it('shows headings through styles, base styles and outline levels', () => {
    expect(markup({ paragraphs: [
      paragraph('One', 1), paragraph('Eight', 8), paragraph('Based', 10), paragraph('Loop', 11),
      paragraph('Outline', 0, [...property(0x2640, 2)]), paragraph(''), paragraph('Text'),
    ] })).to.equal('<h1>One</h1><h6>Eight</h6><h1>Based</h1><p>Loop</p><h3>Outline</h3><p>Text</p>');
  });

  it('keeps basic character formatting, line breaks and escaped text in both encodings', () => {
    const spec: DocSpec = {
      paragraphs: [paragraph('plain<b>bold\x0bnext\x1eend')],
      runs: [
        { length: 5, properties: [] },
        { length: 12, properties: [...concat(property(0x0835, 1), property(0x0836, 0x81), property(0x2a3e, 1))] },
        { length: 9, properties: [...concat(property(0x0837, 1), property(0x2a48, 1))] },
      ],
    };
    const expected = '<p>plain<strong><em><u>&lt;b&gt;bold<br>next</u></em></strong><s><sup>\u2011end</sup></s></p>';
    expect(markup(spec)).to.equal(expected);
    expect(markup({ ...spec, wide: true })).to.equal(expected);
  });

  it('reads both stored forms of paragraph properties', () => {
    expect(markup({ paragraphs: [
      { text: 'odd\r', properties: [...property(0x2640, 1)], odd: true }, paragraph('padded', 0, [...property(0x2640, 1)]),
    ] })).to.equal('<h2>odd</h2><h2>padded</h2>');
  });

  it('shows the character of a symbol instead of its placeholder, and no content control bounds', () => {
    const special = property(0x0855, 1);
    const symbol = (code: number): number[] => [...concat(special, property(0x6a09, 3, 0, code & 255, code >> 8))];
    expect(markup({
      paragraphs: [paragraph('(a)(<b>(')],
      runs: [
        { length: 1, properties: symbol(0x2192) }, { length: 2, properties: [] }, { length: 1, properties: symbol(0xf0e0) },
        { length: 1, properties: [...special] }, { length: 1, properties: [] }, { length: 1, properties: [...special] },
      ],
    })).to.equal('<p>→a)b(</p>');
    expect(markup({ paragraphs: [paragraph('(')], runs: [{ length: 1, properties: [...special] }] })).to.equal('<p>(</p>');
  });

  it('nests lists without ever skipping a level', () => {
    const item = (text: string, level: number): DocSpec['paragraphs'][number] =>
      paragraph(text, 0, [...concat(property(0x260a, level), property(0x460b, 1, 0))]);
    expect(markup({ paragraphs: [item('a', 3), item('b', 5), item('c', 0), paragraph('d'), item('e', 0)] }))
      .to.equal('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><p>d</p><ul><li>e</li></ul>');
  });

  it('builds tables and flattens a nested one into its outer cell', () => {
    const inner = property(0x6649, 2, 0, 0, 0);
    expect(markup({ paragraphs: [
      cell('A'), cell('B'), rowEnd,
      { text: 'x\r', properties: [...concat(IN_TABLE, inner, property(0x244b, 1))] },
      { text: '\r', properties: [...concat(IN_TABLE, inner, property(0x244c, 1))] },
      cell('C'), rowEnd, paragraph('after'),
    ] })).to.equal('<table><tbody><tr><td><p>A</p></td><td><p>B</p></td></tr><tr><td><p>x</p><p>C</p></td></tr></tbody></table><p>after</p>');
  });

  it('drops field instructions, hidden and deleted text and unsupported marks', () => {
    expect(markup({
      paragraphs: [paragraph('a\x13HYPERLINK "javascript:x"\x14link\x15b\x05hid')],
      runs: [{ length: 34, properties: [] }, { length: 3, properties: [...property(0x083c, 1)] }],
    })).to.equal('<p>alinkb</p>');
    expect(markup({ paragraphs: [paragraph('a\x13PAGE\x15b')] }), 'a field without a result').to.equal('<p>ab</p>');
    expect(markup({
      paragraphs: [paragraph('keepgone')],
      runs: [{ length: 4, properties: [] }, { length: 4, properties: [...property(0x0800, 1)] }],
    })).to.equal('<p>keep</p>');
  });

  it('shows an inline picture and loses only the picture when its data is damaged', () => {
    const spec: DocSpec = {
      paragraphs: [paragraph('\x01text')],
      runs: [{ length: 1, properties: [...concat(property(0x0855, 1), property(0x6a03, 0, 0, 0, 0))] }],
      data: docPicture(),
    };
    expect(markup(spec)).to.match(/^<p><img alt="" src="data:image\/png;base64,[\w+/=]+">text<\/p>$/);
    expect(markup({ ...spec, data: concat(longs(0x7fffffff), new Uint8Array(100)) })).to.equal('<p>text</p>');
    expect(markup({ ...spec, data: undefined })).to.equal('<p>text</p>');
  });

  it('finds a picture behind its name or stored on its own, and skips formats it cannot show', () => {
    const show = (data: Uint8Array): string => markup({
      paragraphs: [paragraph('\x01\x01text')], data,
      runs: [
        { length: 1, properties: [...concat(property(0x0855, 1), property(0x6a03, 0, 0, 0, 0))] },
        { length: 1, properties: [...concat(property(0x0855, 1), property(0x6a03, 0, 0, 0, 0), property(0x0806, 1))] },
      ],
    });
    const image = /^<p><img alt="" src="data:image\/png;base64,[\w+/=]+">text<\/p>$/;
    const blip = record(0xf01e, concat(new Uint8Array(17), TINY_PNG), 0x6e0);
    const stored = (kind: number, header: number, ...parts: Uint8Array[]): Uint8Array => {
      const data = docPicture(undefined, concat(...parts));
      data.set(words(header, kind), 4);
      return data;
    };
    // A form field's data marks the second placeholder, which is no picture.
    expect(show(stored(0x64, 0x44, blip))).to.match(image);
    expect(show(stored(0x66, 0x44, Uint8Array.of(3, 97, 98, 99), record(0xf029, []), blip))).to.match(image);
    expect(show(stored(0x64, 0x44, record(0xf029, [])))).to.equal('<p>text</p>');
    expect(show(stored(0x64, 0x40, blip)), 'another header').to.equal('<p>text</p>');
  });

  it('keeps tabs, soft hyphens and text around stray marks', () => {
    expect(markup({ paragraphs: [{ text: 'a\tb\x1fc\x14d\x15e\x0c' }, { text: 'last' }] })).to.equal('<p>a\tb\u00adcde</p><p>last</p>');
    // The run of bold text starts two letters late.
    expect(markup({
      paragraphs: [paragraph('abcd')], runs: [{ length: 4, properties: [...property(0x0835, 1)] }],
      patch: (file) => writeLong(file, file.length - 512, 1_026),
    })).to.equal('<p>ab<strong>cd</strong></p>');
  });

  it('closes a cell at the end of its row, and refuses an endless row', () => {
    expect(markup({ paragraphs: [{ text: 'open\r', properties: [...IN_TABLE] }, rowEnd] })).to.equal('<table><tbody><tr><td><p>open</p></td></tr></tbody></table>');
    const long = { text: `${'\x07'.repeat(257)}`, properties: [...IN_TABLE] };
    expect(failureOf(() => parseDoc(buildDoc({ paragraphs: [long] })))).to.equal('BinaryFormatError');
  });

  it('lists a metafile once and leaves it out until it is drawn', () => {
    const entry = metafileBlip(0xf01a, buildEmf([]));
    const { blocks, storedPictures } = parseDoc(buildDoc({
      paragraphs: [paragraph('\x01\x01Text')],
      runs: [{ length: 2, properties: [...concat(property(0x0855, 1), property(0x6a03, 0, 0, 0, 0))] }],
      data: docPicture(undefined, entry),
    }));
    const images = (): number => buildDocContent(document, blocks).querySelectorAll('img').length;
    expect([storedPictures.length, images()]).to.deep.equal([1, 0]);
    storedPictures[0]!.drawn = { mimeType: 'image/png', bytes: TINY_PNG };
    expect(images()).to.equal(2);
  });

  it('keeps the text and the first styles when the style list is cut off', () => {
    const { blocks } = parseDoc(buildDoc({
      paragraphs: [paragraph('Title', 1), paragraph('Text', 11)],
      // The list of styles ends two bytes early.
      patch: (file) => writeLong(file, 154 + 12, new DataView(file.buffer, file.byteOffset).getUint32(154 + 12, true) - 2),
    }));
    expect(blocks.map((block) => block.kind === 'paragraph' && [block.heading, block.runs[0]!.text])).to.deep.equal([[1, 'Title'], [0, 'Text']]);
  });

  it('rejects encrypted, old, contradictory and oversized files', () => {
    const base: DocSpec = { paragraphs: [paragraph('Text')] };
    const failure = (patch: NonNullable<DocSpec['patch']>): string | null => failureOf(() => parseDoc(buildDoc({ ...base, patch })));
    expect(failure((file) => file.set(words(0x0300), 0x0a)), 'encrypted').to.equal('BinaryFormatError');
    expect(failure((file) => file.set(words(0x65), 2)), 'older version').to.equal('BinaryFormatError');
    expect(failure((file) => writeLong(file, 0x4c, -1)), 'negative length').to.equal('BinaryFormatError');
    expect(failure((file) => writeLong(file, 0x4c, 5_000_000)), 'too much text').to.equal('LyraResourceLimitError');
    expect(failure((file) => writeLong(file, 0x4c, 50)), 'uncovered text').to.equal('BinaryFormatError');
    expect(failure((file) => writeLong(file, 0x1a2, 0xfffffff0)), 'piece table outside the stream').to.equal('BinaryFormatError');
    expect(failure((_file, table, clx) => writeLong(table, clx + 9, 0)), 'piece that does not advance').to.equal('BinaryFormatError');
    expect(failure((_file, table, clx) => writeLong(table, clx + 15, 0x3ffffff0)), 'piece outside the file').to.equal('BinaryFormatError');
    expect(failure((_file, table, clx) => writeLong(table, clx + 1, 4)), 'empty piece table').to.equal('BinaryFormatError');
    expect(failure((_file, table, clx) => writeLong(table, clx + 5, 1)), 'late first piece').to.equal('BinaryFormatError');
    expect(failure((file) => file.set(words(0), 0x0a)), 'no table stream').to.equal('BinaryFormatError');
    expect(failure((_file, table, clx) => { table[clx] = 1; }), 'only property blocks').to.equal('BinaryFormatError');
    expect(failureOf(() => parseDoc(buildCfbf([]))), 'no document').to.equal('BinaryFormatError');
    expect(failureOf(() => parseDoc(buildDoc({ paragraphs: [{ text: `${'\x13'.repeat(300)}\r` }] }))), 'nested fields').to.equal('BinaryFormatError');
  });

  it('keeps metafiles whatever their inflated size, caps repeated drawn picture bytes and budgets clx property blocks', () => {
    const bigBlip = metafileBlip(0xf01a, buildEmf([]), 6 * 1024 * 1024);
    const props = [...concat(property(0x0855, 1), property(0x6a03, 0, 0, 0, 0))];
    const large = parseDoc(buildDoc({
      paragraphs: [paragraph(`${'\x01'.repeat(7)}Kept`)],
      runs: [{ length: 7, properties: props }],
      data: docPicture(undefined, bigBlip),
    })).blocks[0]!;
    expect(large.kind === 'paragraph' && large.runs.map(({ text, picture }) => picture ? 'picture' : text))
      .to.deep.equal([...Array.from({ length: 7 }, () => 'picture'), 'Kept']);

    const entry = metafileBlip(0xf01a, buildEmf([]));
    const { blocks, storedPictures } = parseDoc(buildDoc({
      paragraphs: [paragraph('\x01'.repeat(21))],
      runs: [{ length: 21, properties: props }],
      data: docPicture(undefined, entry),
    }));
    storedPictures[0]!.drawn = { mimeType: 'image/svg+xml', bytes: new Uint8Array(2 * 1024 * 1024) };
    expect(failureOf(() => buildDocContent(document, blocks)), 'rendered SVG bytes during build')
      .to.equal('LyraResourceLimitError');

    // A clx filled with >200,000 empty grpprl blocks [1, 0, 0] must fail on budget instead of spinning.
    const manyGrpprl = new Uint8Array(200_005 * 3);
    for (let i = 0; i < manyGrpprl.length; i += 3) manyGrpprl[i] = 1;
    const baseArchive = parseCfbf(buildDoc({ paragraphs: [paragraph('x')] }), 'Word');
    const wordDoc = readRootStream(baseArchive, 'WordDocument')!.slice();
    const tableStream = readRootStream(baseArchive, '1Table')!;
    const extendedTable = concat(tableStream, manyGrpprl);
    // PIECE_TABLE is pair index 33 in the header location table; point it at manyGrpprl.
    const longsAt = 34 + new DataView(wordDoc.buffer).getUint16(32, true) * 2;
    const longCount = new DataView(wordDoc.buffer).getUint16(longsAt, true);
    const pairsAt = longsAt + 2 + longCount * 4 + 2;
    writeLong(wordDoc, pairsAt + 33 * 8, tableStream.length);
    writeLong(wordDoc, pairsAt + 33 * 8 + 4, manyGrpprl.length);
    const grpprlDoc = buildCfbf([
      { name: 'WordDocument', type: 2, data: wordDoc },
      { name: '1Table', type: 2, data: extendedTable },
    ]);
    expect(failureOf(() => parseDoc(grpprlDoc)), 'empty clx grpprl blocks').to.equal('LyraResourceLimitError');
  });

  it('ends damaged documents in a bounded error or a document', async () => {
    let table = new Uint8Array();
    const spec: DocSpec = {
      paragraphs: [paragraph('Title', 1), cell('A'), rowEnd, paragraph('\x01end')],
      runs: [{ length: 8, properties: [...property(0x0835, 1)] }, { length: 1, properties: [...property(0x6a03, 0, 0, 0, 0)] }],
      data: docPicture(),
    };
    buildDoc({ ...spec, patch: (_file, original) => { table = original.slice(); } });
    const position = fc.double({ min: 0, max: 1, noNaN: true });
    const edits = fc.array(fc.tuple(position, fc.constantFrom(0, 1, 2, 127, 128, 255)), { maxLength: 6 });
    await fc.assert(fc.property(edits, edits, (header, tables) => {
      const source = buildDoc({ ...spec, patch: (file, target) => {
        // The header's counts and locations, then both formatting pages.
        file.set(damage(file.slice(32, 430), header), 32);
        file.set(damage(file.slice(1_536), header), 1_536);
        target.set(damage(table, tables));
      } });
      expect([null, 'BinaryFormatError', 'LyraResourceLimitError'])
        .to.include(failureOf(() => buildDocContent(document, parseDoc(source).blocks)));
    }), propertyRuns());
  });
});
