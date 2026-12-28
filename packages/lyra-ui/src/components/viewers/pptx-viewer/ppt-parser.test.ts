import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import {
  buildEmf, buildPpt, concat, container, damage, emfText, failureOf, latin, longs, pictureEntry, pptChild, pptGroup, pptShape, record, TINY_PNG, words, writeLong, type PptSpec,
} from '../../../../test/legacy-office-fixtures.js';
import { metafileBlip } from '../../../../test/metafile-fixtures.js';
import { buildCfbf, type CfbfNodeSpec } from '../../../../test/cfbf-fixture.js';
import { propertyRuns } from '../../../../test/property-options.js';
import { parseCfbf, readRootStream } from '../../../internal/cfbf.js';
import { parsePpt, type PptShape } from './ppt-parser.js';

const textOf = (shape: PptShape): string[] =>
  shape.text?.paragraphs.map(({ runs }) => runs.map(({ text }) => text).join('')) ?? [];
const FULL = [0, 0, 5_760, 4_320] as const;

describe('PowerPoint binary presentations', () => {
  it('reads slides in order with positions, outline text and pictures', () => {
    const deck = parsePpt(buildPpt({
      pictures: [pictureEntry()],
      slides: [
        {
          outline: [{ type: 0, text: 'Title' }, { type: 1, text: 'One\rTwo' }],
          shapes: [
            pptShape([576, 432, 5_184, 1_152], { outline: 0 }),
            pptShape([0, 0, 2_880, 2_160], { picture: 1 }),
            pptShape([0, 0, 100, 100], { picture: 9 }),
          ],
        },
        { shapes: [pptShape(FULL, { text: { type: 4, text: 'Free\vline' } })] },
      ],
    }));
    expect([deck.width, deck.height, deck.slides.length]).to.deep.equal([720, 540, 2]);
    const [first, second] = deck.slides;
    expect(first!.map(textOf)).to.deep.equal([['Title'], [], ['One', 'Two']]);
    expect(first![0]!.box).to.deep.equal({ x: 0.1, y: 0.1, width: 0.8, height: 720 / 4_320 });
    expect(first![0]!.text!.kind).to.equal('title');
    expect(first![1]!.picture).to.deep.equal({ mimeType: 'image/png', bytes: TINY_PNG });
    expect(deck.storedPictures.length).to.equal(0);
    expect(second!.map(textOf)).to.deep.equal([['Free\nline']]);
  });

  it('lists a metafile once, however many shapes show it', () => {
    const shape = pptShape([0, 0, 100, 100], { picture: 1 });
    const deck = parsePpt(buildPpt({ pictures: [metafileBlip(0xf01a, buildEmf([]))], slides: [{ shapes: [shape, shape] }] }));
    expect(deck.storedPictures.length).to.equal(1);
    expect(deck.slides[0]!.map(({ picture }) => picture === deck.storedPictures[0])).to.deep.equal([true, true]);
  });

  it('applies run and paragraph formatting and keeps text whose style record is damaged', () => {
    const style = concat(
      longs(3), words(1), longs(0x0801), words(1, 1), longs(5), words(0), longs(0),
      longs(3), longs(0x20003), words(3, 28), longs(5), longs(0),
    );
    const read = (bytes: Uint8Array): string | readonly unknown[] => {
      const shape = parsePpt(buildPpt({ slides: [{ shapes: [pptShape(FULL, { text: { type: 4, text: 'ab\rcdef', style: bytes } })] }] })).slides[0]![0]!;
      return shape.text!.paragraphs.map(({ level, bullet, align, runs }) =>
        [level, bullet, align, ...runs.map(({ text, bold, italic, size }) => [text, bold, italic, size])]);
    };
    expect(read(style)).to.deep.equal([[1, true, 'center', ['ab', true, true, 28]], [0, null, 'start', ['cdef', false, false, 0]]]);
    expect(read(style.slice(0, 9))).to.deep.equal([[0, null, 'start', ['ab', false, false, 0]], [0, null, 'start', ['cdef', false, false, 0]]]);
  });

  it('places group members through their group, and shows a repeated text once', () => {
    const slide = parsePpt(buildPpt({ slides: [{
      outline: [{ type: 4, text: 'Once' }],
      shapes: [
        pptGroup([2_880, 0, 5_760, 4_320], [100, 100], pptChild([50, 50, 100, 100], 'Member')),
        pptShape(FULL, { outline: 0 }), pptShape(FULL, { outline: 0 }), pptShape(FULL, { outline: 7 }),
      ],
    }] })).slides[0]!;
    expect(slide.map(textOf)).to.deep.equal([['Member'], ['Once']]);
    expect(slide[0]!.box).to.deep.equal({ x: 0.75, y: 0.5, width: 0.25, height: 0.5 });
  });

  it('rejects encrypted, looping, dangling, deeply nested and oversized files', () => {
    const failure = (spec: Partial<PptSpec>): string | null => failureOf(() => parsePpt(buildPpt({ slides: [{}], ...spec })));
    expect(failure({})).to.equal(null);
    expect(failure({ token: 0xf3d1c4df }), 'encrypted').to.equal('BinaryFormatError');
    expect(failure({ patch: (file, { edit }) => writeLong(file, edit + 16, edit) }), 'edit loop').to.equal('BinaryFormatError');
    expect(failure({ patch: (file, { edit }) => writeLong(file, edit + 20, 0xfffffff0) }), 'missing directory').to.equal('BinaryFormatError');
    expect(failure({ patch: (file, { directory }) => writeLong(file, directory + 8, 0xfff00001) }), 'huge count').to.equal('BinaryFormatError');
    expect(failure({ patch: (file, { directory }) => writeLong(file, directory + 16, 0) }), 'slide that is the document').to.equal('BinaryFormatError');
    let nested = pptShape(FULL);
    for (let depth = 0; depth < 40; depth += 1) nested = pptGroup(FULL, [100, 100], nested);
    expect(failure({ slides: [{ shapes: [nested] }] }), 'deep groups').to.equal('BinaryFormatError');
    expect(failure({ slides: [{ shapes: Array.from({ length: 2_001 }, () => container(0xf004)) }] }), 'too many shapes')
      .to.equal('LyraResourceLimitError');
  });

  it('opens the newer half of a file saved for two versions and refuses the older format', () => {
    const newer = parseCfbf(buildPpt({ slides: [{ shapes: [pptShape(FULL, { text: { type: 4, text: 'New' } })] }] }), 'PowerPoint');
    const stream = (name: string): CfbfNodeSpec => ({ name, type: 2, data: readRootStream(newer, name)! });
    // The older format starts with the length of the author's name.
    const older: CfbfNodeSpec[] = [
      { name: 'Current User', type: 2, data: concat(longs(4), words(0x6e41, 0x6e6e)) },
      { name: 'PowerPoint Document', type: 2, data: new Uint8Array(64) },
    ];
    const both = { name: 'PP97_DUALSTORAGE', type: 1, children: [stream('Current User'), stream('PowerPoint Document')] } as const;
    expect(parsePpt(buildCfbf([...older, { ...both, children: [...both.children] }])).slides[0]!.map(textOf)).to.deep.equal([['New']]);
    expect(() => parsePpt(buildCfbf(older))).to.throw('The presentation version is not supported.');
  });

  it('takes the newest version of a slide from an incremental save', () => {
    const shape = (text: string): Uint8Array => pptShape(FULL, { text: { type: 4, text } });
    const save = (longsOfEdit: number[], directoryType = 0x1772): ArrayBuffer => {
      let file = new Uint8Array();
      let edit = 0;
      buildPpt({ slides: [{ shapes: [shape('Old')] }, { shapes: [shape('Kept')] }], patch: (document, offsets) => {
        file = document.slice();
        edit = offsets.edit;
      } });
      const slide = container(0x03ee, container(0x040c, container(0xf002, container(0xf003, container(0xf004), shape('New')))));
      const directory = record(directoryType, longs(2 | 1 << 20, file.length));
      const newest = record(0x0ff5, longs(0, 0, edit, file.length + slide.length, 1, 0, 0, ...longsOfEdit));
      return buildCfbf([
        { name: 'Current User', type: 2, data: record(0x0ff6, longs(20, 0xe391c05f, file.length + slide.length + directory.length, 0)) },
        { name: 'PowerPoint Document', type: 2, data: concat(file, slide, directory, newest) },
      ]);
    };
    expect(parsePpt(save([0])).slides.map((slide) => slide.map(textOf))).to.deep.equal([[['New']], [['Kept']]]);
    expect(failureOf(() => parsePpt(save([7]))), 'an encryption record').to.equal('BinaryFormatError');
    expect(failureOf(() => parsePpt(save([], 0x1771))), 'not a directory').to.equal('BinaryFormatError');
  });

  it('reads every kind of anchor and text record, and leaves out deleted shapes', () => {
    const text = (...records: Uint8Array[]): Uint8Array => container(0xf00d, ...records);
    const flags = (value: number): Uint8Array => record(0xf00a, longs(9, value), 1, 2);
    const bytes = text(record(0x0fa8, latin('lost')), record(0x0f9f, longs(0)), record(0x0fa8, latin('Caf\xe9')), record(0x0fa6, []));
    const wide = record(0xf010, longs(2_160, 0, 5_760, 4_320));
    const slide = parsePpt(buildPpt({
      pictures: [record(0xf01e, concat(new Uint8Array(17), TINY_PNG), 0x6e0)],
      slides: [{ outline: [{ type: 1, text: ' ' }, { type: 0, text: 'Unplaced' }], shapes: [
        container(0xf004, flags(0), wide, bytes), container(0xf004, bytes), container(0xf004, flags(8), wide, bytes), record(0xf012, []),
        pptShape(FULL, { picture: 1 }), container(0xf004, record(0xf00b, words(0x0104, 1, 0, 0x4105, 1, 0), 2, 3), wide),
        container(0xf003, container(0xf004), pptChild([0, 0, 576, 432], 'No frame')),
        pptGroup([576, 432, 1_152, 864], [0, 0], pptChild([5, 5, 9, 9], 'Flat')),
      ] }],
    })).slides[0]!;
    expect(slide.map((shape) => [textOf(shape)[0], shape.box])).to.deep.equal([
      ['Café', { x: 0, y: 0.5, width: 1, height: 0.5 }], ['Café', { x: 0.05, y: 0.04, width: 0.9, height: 0.17 }],
      ['No frame', { x: 0, y: 0, width: 0.1, height: 0.1 }], ['Flat', { x: 0.1, y: 0.1, width: 0, height: 0 }],
      ['Unplaced', { x: 0.05, y: 0.04, width: 0.9, height: 0.17 }],
    ]);
  });

  it('steps over every optional field of a style record', () => {
    const paragraph = (count: number, align: number): Uint8Array => concat(
      longs(count), words(9), longs(0x3fffff), words(0, 1, 2, 3), longs(4), words(align, 5, 6, 7, 8, 9, 10, 2), longs(11, 12), words(13, 14, 15),
    );
    const letters = concat(longs(2), longs(0xffffff), words(4, 1, 2, 3, 4, 999), longs(5), words(6));
    const shape = parsePpt(buildPpt({ slides: [{ shapes: [pptShape(FULL, {
      text: { type: 4, text: 'ab\rcd', style: concat(paragraph(3, 3), paragraph(3, 9), letters) },
    })] }] })).slides[0]![0]!;
    const run = { bold: false, italic: false, underline: false, size: 0 };
    expect(shape.text!.paragraphs).to.deep.equal([
      { level: 4, bullet: false, align: 'justify', runs: [{ ...run, text: 'ab', underline: true }] },
      { level: 4, bullet: false, align: 'start', runs: [{ ...run, text: 'cd' }] },
    ]);
  });

  it('shows at most two thousand different pictures', () => {
    const shape = (picture: number): Uint8Array => pptShape([0, 0, 9, 9], { picture });
    const entries = Array.from({ length: 2_000 }, () => record(0xf007, new Uint8Array(36), 6, 2));
    const shown = (first: number): number => parsePpt(buildPpt({
      pictures: [...entries, pictureEntry()],
      slides: [{ shapes: entries.slice(first).map((_entry, index) => shape(index + first + 1)) }, { shapes: [shape(2_001)] }],
    })).slides[1]!.length;
    expect([shown(1), shown(0)]).to.deep.equal([1, 0]);
  });

  it('opens a presentation whose slide list or drawing is missing as empty', () => {
    /** Renames the first record of a type, which hides it from the reader. */
    const without = (type: number) => (file: Uint8Array): void => {
      const [low, high] = words(type);
      const at = file.findIndex((byte, index) => byte === low && file[index + 1] === high && index % 4 === 2);
      file.set(words(0x0123), at);
    };
    const slides = [{ shapes: [pptShape(FULL, { text: { type: 4, text: 'Hidden' } })] }];
    expect(parsePpt(buildPpt({ slides, patch: without(0x0ff0) })).slides).to.deep.equal([]);
    expect(parsePpt(buildPpt({ slides, patch: without(0x040c) })).slides).to.deep.equal([[]]);
    expect(failureOf(() => parsePpt(buildPpt({ slides, patch: (file, { directory }) => writeLong(file, directory + 8, 5 | 2 << 20) }))), 'dangling').to.equal('BinaryFormatError');
  });

  it('refuses a presentation without settings, a slide size or a well formed group', () => {
    const failure = (spec: Partial<PptSpec>): string | null => failureOf(() => parsePpt(buildPpt({ slides: [{}], ...spec })));
    expect(failure({ patch: (file) => file.set(words(0x03ea), 10) }), 'settings').to.equal('BinaryFormatError');
    expect(failure({ patch: (file) => writeLong(file, 16, 0) }), 'width').to.equal('BinaryFormatError');
    expect(failure({ patch: (file) => writeLong(file, 20, 100_001) }), 'height').to.equal('BinaryFormatError');
    expect(failure({ patch: (file, { edit }) => file.set(words(0x0ff4), edit + 2) }), 'edit').to.equal('BinaryFormatError');
    expect(failure({ slides: [{ shapes: [container(0xf003, record(0xf012, []))] }] }), 'group').to.equal('BinaryFormatError');
    expect(failureOf(() => parsePpt(buildCfbf([]))), 'no presentation').to.equal('BinaryFormatError');
  });

  it('counts stored picture bytes for every entry that names them', () => {
    const png = new Uint8Array(9 * 1024 * 1024);
    png.set(TINY_PNG);
    const read = (entries: number): string | null => failureOf(() => parsePpt(buildPpt({
      pictures: Array.from({ length: entries }, () => record(0xf007, new Uint8Array(36), 6, 2)),
      pictureStream: record(0xf01e, concat(new Uint8Array(17), png), 0x6e0),
      slides: Array.from({ length: entries }, (_value, index) => ({ shapes: [pptShape(FULL, { picture: index + 1 })] })),
    })));
    expect(read(4)).to.equal(null);
    expect(read(5)).to.equal('LyraResourceLimitError');
  });

  it('rejects duplicate slide persist IDs and budgets zero-count style runs', () => {
    const slidePersistDup = buildPpt({
      slides: [{ shapes: [pptShape(FULL, { text: { type: 4, text: 'One' } })] }, { shapes: [pptShape(FULL, { text: { type: 4, text: 'Two' } })] }],
      patch: (file) => {
        // Locate SLIDE_PERSIST (0x03f3) records and copy the first persist ID onto the second.
        const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
        const offsets: number[] = [];
        for (let at = 0; at + 12 <= file.length; at += 2) {
          if (view.getUint16(at + 2, true) === 0x03f3 && view.getUint32(at + 4, true) === 20) offsets.push(at);
        }
        expect(offsets.length).to.be.at.least(2);
        writeLong(file, offsets[1]! + 8, view.getUint32(offsets[0]! + 8, true));
      },
    });
    expect(failureOf(() => parsePpt(slidePersistDup))).to.equal('BinaryFormatError');

    // 200,001 zero-count paragraph style entries (10 bytes each) must hit MAX_RUNS without hanging.
    const zeroCountStyles = new Uint8Array(200_005 * 10);
    const overRuns = buildPpt({
      slides: [{ shapes: [pptShape(FULL, { text: { type: 4, text: 'a', style: zeroCountStyles } })] }],
    });
    expect(failureOf(() => parsePpt(overRuns))).to.equal('LyraResourceLimitError');
  });

  it('enforces shape limits on outline texts and multi-text boxes and keeps extreme group transforms finite', () => {
    const manyOutline = Array.from({ length: 2_001 }, () => ({ type: 4, text: 'x' }));
    expect(failureOf(() => parsePpt(buildPpt({ slides: [{ outline: manyOutline }] }))), 'outline texts')
      .to.equal('LyraResourceLimitError');

    const multiText = container(0xf004, container(0xf00d, ...Array.from({ length: 2_001 }, () => concat(
      record(0x0f9f, longs(4)),
      record(0x0fa8, latin('x')),
    ))));
    expect(failureOf(() => parsePpt(buildPpt({ slides: [{ shapes: [multiText] }] }))), 'multi-text box')
      .to.equal('LyraResourceLimitError');

    // Deeply nested group transforms that overflow double must never yield NaN or Infinity boxes.
    let extreme = pptChild([0, 0, 1_000_000_000, 1_000_000_000], 'Deep');
    for (let depth = 0; depth < 30; depth += 1) {
      extreme = pptGroup([0, 0, 1_000_000_000, 1_000_000_000], [1, 1], extreme);
    }
    const deck = parsePpt(buildPpt({ slides: [{ shapes: [extreme] }] }));
    for (const s of deck.slides[0]!) {
      expect(Object.values(s.box).every(Number.isFinite)).to.equal(true);
    }
  });

  it('leaves out a metafile past the picture budget instead of refusing the deck', () => {
    const shape = (picture: number): Uint8Array => pptShape(FULL, { picture });
    // Seven slides with a different metafile each, 6 MiB once inflated.
    const metafile = (index: number): Uint8Array => metafileBlip(0xf01a, buildEmf([emfText(`Slide ${index}`, 0, 0)]), 6 * 1024 * 1024);
    const deck = parsePpt(buildPpt({
      pictures: Array.from({ length: 7 }, (_, index) => metafile(index)),
      slides: Array.from({ length: 7 }, (_, index) => ({ shapes: [shape(index + 1)] })),
    }));
    expect(deck.slides.map((shapes) => shapes.length)).to.deep.equal([1, 1, 1, 1, 1, 1, 1]);
    expect(deck.storedPictures.length).to.equal(7);

    // A repeated metafile of 1 MiB stored bytes fills one slide's budget; the slide keeps its text.
    const noise = new Uint8Array(1024 * 1024);
    let seed = 1;
    for (let index = 0; index < noise.length; index += 1) noise[index] = (seed = (Math.imul(seed, 1_103_515_245) + 12_345) | 0) >>> 16;
    const crowded = parsePpt(buildPpt({
      pictures: [metafileBlip(0xf01a, noise)],
      slides: [{ shapes: [...Array.from({ length: 45 }, () => shape(1)), pptShape(FULL, { text: { type: 4, text: 'Kept' } })] }],
    }));
    expect(crowded.slides[0]!.filter(({ picture }) => picture).length).to.equal(39);
    expect(crowded.slides[0]!.flatMap(textOf)).to.deep.equal(['Kept']);
  });

  it('counts text in characters, however many bytes the file uses for one', () => {
    const failure = (length: number): string | null =>
      failureOf(() => parsePpt(buildPpt({ slides: [{ shapes: [pptShape(FULL, { text: { type: 4, text: '\u4e2d'.repeat(length) } })] }] })));
    expect([failure(1_100_000), failure(2_000_001)]).to.deep.equal([null, 'LyraResourceLimitError']);
  });

  it('ends damaged presentations in a bounded error or a deck', async () => {
    const spec: PptSpec = {
      pictures: [pictureEntry()],
      slides: [{
        outline: [{ type: 1, text: 'Text', style: concat(longs(5), words(0), longs(0), longs(5), longs(1), words(1)) }],
        shapes: [pptShape(FULL, { outline: 0, picture: 1 }), pptGroup(FULL, [10, 10], pptChild([0, 0, 5, 5], 'x'))],
      }],
    };
    await fc.assert(fc.property(
      fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 0, max: 255 })), { minLength: 1, maxLength: 8 }),
      (edits) => {
        const source = buildPpt({ ...spec, patch: (file) => file.set(damage(file, edits)) });
        expect([null, 'BinaryFormatError', 'LyraResourceLimitError']).to.include(failureOf(() => parsePpt(source)));
      },
    ), propertyRuns());
  });
});
