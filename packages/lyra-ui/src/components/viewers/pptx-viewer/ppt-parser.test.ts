import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import {
  buildEmf, buildPpt, concat, container, damage, failureOf, longs, pictureEntry, pptChild, pptGroup, pptShape, record, TINY_PNG, words, writeLong, type PptSpec,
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

  it('ends damaged presentations in a bounded error or a deck', () => {
    const spec: PptSpec = {
      pictures: [pictureEntry()],
      slides: [{
        outline: [{ type: 1, text: 'Text', style: concat(longs(5), words(0), longs(0), longs(5), longs(1), words(1)) }],
        shapes: [pptShape(FULL, { outline: 0, picture: 1 }), pptGroup(FULL, [10, 10], pptChild([0, 0, 5, 5], 'x'))],
      }],
    };
    fc.assert(fc.property(
      fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 0, max: 255 })), { minLength: 1, maxLength: 8 }),
      (edits) => {
        const source = buildPpt({ ...spec, patch: (file) => file.set(damage(file, edits)) });
        expect([null, 'BinaryFormatError', 'LyraResourceLimitError']).to.include(failureOf(() => parsePpt(source)));
      },
    ), propertyRuns());
  });
});
