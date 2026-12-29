import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { COMPOSITE, eot, fontBlock, pack, TRIANGLE } from '../../../../test/embedded-font-fixture.js';
import { propertyRuns } from '../../../../test/property-options.js';
import { EmbeddedFontAdmission } from './pptx-embedded-fonts.js';

const isAdmitted = (font: Uint8Array): boolean => new EmbeddedFontAdmission().admits(font);
const block = fontBlock({ glyphs: 3, data: [...COMPOSITE, 0, 0, ...TRIANGLE] });
const at = 12 + 16 * 4 + 60;
const plain = eot(pack(block));
const runs = eot(pack([200, ...block.slice(0, at), 200, 40, 7, ...block.slice(at + 40)], { runs: true }));
const changes = fc.array(fc.tuple(fc.nat({ max: 10_000 }), fc.integer({ min: 0, max: 255 })), { maxLength: 6 });
const changed = <Bytes extends Uint8Array | number[]>(bytes: Bytes, edits: readonly (readonly [number, number])[]): Bytes => {
  const copy = bytes.slice() as Bytes;
  for (const [position, value] of edits) copy[position % copy.length] = value;
  return copy;
};
/** The compressed flag stays set, because an uncompressed font is not read at all. */
const compressed = (font: Uint8Array): Uint8Array => { if (font.length > 12) font[12]! |= 4; return font; };

describe('damaged embedded fonts', () => {
  it('are accepted or left out, wherever the file is changed or ends', async () => {
    expect([plain, runs].map(isAdmitted)).to.deep.equal([true, true]);
    await fc.assert(fc.property(fc.constantFrom(plain, runs), changes, fc.nat({ max: 10_000 }), fc.boolean(), (font, edits, end, cut) => {
      const damaged = compressed(changed(font, edits));
      return typeof isAdmitted(cut ? damaged.slice(0, end % font.length) : damaged) === 'boolean';
    }), propertyRuns());
  });

  it('are accepted or left out when the unpacked tables and outlines are changed or end early', async () => {
    await fc.assert(fc.property(changes, fc.nat({ max: 10_000 }), fc.boolean(), (edits, end, cut) => {
      const damaged = changed(block, edits);
      return typeof isAdmitted(eot(pack(cut ? damaged.slice(0, 1 + end % block.length) : damaged))) === 'boolean';
    }), propertyRuns());
  });

  it('are accepted or left out when they hold any bytes as a packed block', async () => {
    await fc.assert(fc.property(fc.uint8Array({ minLength: 1, maxLength: 400 }), bytes =>
      typeof isAdmitted(eot([...bytes])) === 'boolean'), propertyRuns());
  });
});
