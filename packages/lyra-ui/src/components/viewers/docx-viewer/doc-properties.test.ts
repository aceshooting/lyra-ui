import { expect } from '@open-wc/testing';
import { concat, failureOf, longs, words } from '../../../../test/legacy-office-fixtures.js';
import { BinaryReader } from '../../../internal/binary-reader.js';
import { PLAIN_PARAGRAPH, readCharacterRuns, readHeadingStyles, readParagraphRuns } from './doc-properties.js';

const property = (opcode: number, ...operand: number[]): Uint8Array => concat(words(opcode), operand);
const OUTLINE = property(0x2640, 3);

/** A formatting page of `entryBytes` entries whose formats are stored from its end. */
function page(positions: readonly number[], formats: readonly Uint8Array[], entryBytes: number): Uint8Array {
  const bytes = new Uint8Array(512);
  bytes.set(longs(...positions));
  let end = 510;
  formats.forEach((format, index) => {
    if (format.length === 0) return;
    end = (end - format.length) & ~1;
    bytes.set(format, end);
    bytes[positions.length * 4 + index * entryBytes] = end / 2;
  });
  bytes[511] = formats.length;
  return bytes;
}
const table = (count: number): BinaryReader =>
  new BinaryReader(longs(...new Array<number>(count + 1).fill(0), ...Array.from({ length: count }, (_value, index) => index)));

/** The paragraph format stored for `properties`, by their usual, odd-sized form. */
const paragraph = (properties: Uint8Array, style = 0): unknown => {
  const content = concat(words(style), properties, properties.length % 2 ? [] : [0]);
  const file = page([0, 9], [concat([(content.length + 1) / 2], content)], 13);
  return readParagraphRuns(new BinaryReader(file), table(1)).at(0)?.format;
};
const bold = (...properties: Uint8Array[]): Uint8Array => {
  const content = concat(property(0x0835, 1), ...properties);
  return concat([content.length], content);
};

it('steps over properties of any length, and ends at a cut one', () => {
  const outlined = { ...PLAIN_PARAGRAPH, outline: 3 };
  const skipped: Record<string, Uint8Array> = {
    'fixed lengths': concat(property(0x442d, 1, 2), property(0x6424, 1, 2, 3, 4), property(0xe000, 1, 2, 3)),
    'counted': property(0xc601, 2, 9, 9), 'table definition': property(0xd608, 3, 0, 9, 9),
    'tab changes': property(0xc615, 2, 0, 0), 'long tab changes': property(0xc615, 255, 1, 9, 9, 9, 9, 1, 9, 9, 9),
  };
  for (const [name, bytes] of Object.entries(skipped)) expect(paragraph(concat(bytes, OUTLINE)), name).to.deep.equal(outlined);
  for (const [name, bytes] of Object.entries({
    'no length': words(0xc601), 'no table length': property(0xd608, 3), 'no tab count': property(0xc615, 255),
    'no added tabs': property(0xc615, 255, 9), 'past the end': property(0xc601, 200),
  })) {
    // Padding to an even length would lengthen one of the two.
    expect(paragraph(concat(OUTLINE, bytes)), name).to.deep.equal(outlined);
    expect(paragraph(concat(OUTLINE, OUTLINE, bytes)), `${name}, unpadded`).to.deep.equal(outlined);
  }
  const levels = concat(property(0x260a, 200), property(0x460b, 1, 0));
  expect(paragraph(levels)).to.deep.equal({ ...PLAIN_PARAGRAPH, listLevel: 8 });
  expect(paragraph(concat(levels, property(0x460b, 1, 0xf8))), 'a list taken away again').to.deep.equal(PLAIN_PARAGRAPH);
  const empty = page([0, 5, 9], [Uint8Array.of(1, 0), new Uint8Array(0)], 13);
  const runs = readParagraphRuns(new BinaryReader(empty), table(1));
  expect([runs.at(0)?.format, runs.at(5)?.format, runs.at(9)]).to.deep.equal([PLAIN_PARAGRAPH, PLAIN_PARAGRAPH, undefined]);
});

it('reads raised and lowered text, and clips runs that overlap', () => {
  const position = (value: number): Uint8Array => bold(property(0x2a48, value));
  const file = concat(
    page([0, 10, 10, 20], [position(2), position(1), position(3)], 1), page([5, 8, 30], [position(1), position(1)], 1),
  );
  const runs = readCharacterRuns(new BinaryReader(file), table(2));
  const seen = [0, 9, 10, 20, 29].map((at) => runs.at(at)).map((run) => [run?.start, run?.end, run?.format.position]);
  // The run at 5 lies inside an earlier one; the one from 8 starts where its forerunner ends.
  expect(seen).to.deep.equal([[0, 10, 2], [0, 10, 2], [10, 30, 1], [10, 30, 1], [10, 30, 1]]);
  expect(runs.at(30)).to.equal(undefined);
});

it('refuses formatting pages that contradict themselves', () => {
  const read = (bytes: Uint8Array): string | null => failureOf(() => readCharacterRuns(new BinaryReader(bytes), table(1)));
  expect(read(page([9, 5], [bold()], 1)), 'falling positions').to.equal('BinaryFormatError');
  const crowded = page([0, 1], [bold()], 1);
  crowded[511] = 255;
  expect(read(crowded), 'too many entries').to.equal('BinaryFormatError');
  expect(read(new Uint8Array(100)), 'cut page').to.equal('BinaryFormatError');
  expect(failureOf(() => readCharacterRuns(new BinaryReader(new Uint8Array(0)), new BinaryReader(new Uint8Array(0))))).to.equal(null);
});

it('follows style bases to a heading, within a bounded chain', () => {
  const styles = (...bases: number[]): BinaryReader => new BinaryReader(concat(
    words(2, bases.length), ...bases.map((base) => (base < 0 ? concat(words(3), [0, 0, 0, 0]) : words(4, 0, base << 4))),
  ));
  const headings = [0xfff, ...new Array<number>(9).fill(0)];
  // Style 10 is based on heading 2; 11 has no base; 12 names a style that does not exist.
  expect(readHeadingStyles(styles(...headings, 2, -1, 99)).slice(9)).to.deep.equal([9, 2, 0, 0]);
  const chain = readHeadingStyles(styles(...headings, 1, ...Array.from({ length: 20 }, (_value, index) => index + 10)));
  expect([chain[11], chain[24], chain[30]]).to.deep.equal([1, 1, 0]);
});

it('gives text without a stored format the plain one', () => {
  const file = page([0, 5, 9], [bold(), new Uint8Array(0)], 1);
  const runs = readCharacterRuns(new BinaryReader(file), table(1));
  expect([runs.at(0)?.format.bold, runs.at(5)?.format.bold]).to.deep.equal([true, false]);
  // A tab list whose stated counts lie past the end of the properties.
  expect(paragraph(concat(OUTLINE, words(0xc615), [255]))).to.deep.equal({ ...PLAIN_PARAGRAPH, outline: 3 });
});

it('budgets empty formatting pages in the outer page loop', () => {
  const emptyPage = new Uint8Array(512);
  const count = 200_001;
  const pageTable = new Uint8Array((count + 1) * 4 + count * 4);
  expect(failureOf(() => readCharacterRuns(new BinaryReader(emptyPage), new BinaryReader(pageTable))))
    .to.equal('LyraResourceLimitError');
});
