import { expect } from '@open-wc/testing';
import { concat, container, failureOf, latin, longs, pictureEntry, record, TINY_PNG } from '../../test/legacy-office-fixtures.js';
import { BinaryReader, BinaryWorkBudget } from './binary-reader.js';
import {
  officeRecordAt, officeRecords, pictureDataUrl, pictureOrNull, rasterPicture, readBlip, readFileBlock, shownPicture, type OfficePicture,
} from './office-art.js';

const START = [0xff, 0xd8] as const;
const frame = (width: number, height: number): number[] => [0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 0];
const budget = (limit = 100): BinaryWorkBudget => new BinaryWorkBudget(limit, 'too many');
const blip = (bytes: Uint8Array): OfficePicture | null => {
  const reader = new BinaryReader(bytes);
  return readBlip(reader, officeRecordAt(reader, 0));
};

it('lists sibling records and refuses ones that leave their container', () => {
  const siblings = concat(record(1, [1, 2], 3), container(2, record(3, [])), [0, 0]);
  const reader = new BinaryReader(siblings);
  expect(officeRecords(reader, 0, siblings.length, budget()).map(({ type, instance, start, end }) => [type, instance, start, end]))
    .to.deep.equal([[1, 3, 8, 10], [2, 0, 18, 26]]);
  expect(failureOf(() => officeRecords(reader, 0, siblings.length, budget(1)))).to.equal('LyraResourceLimitError');
  expect(failureOf(() => officeRecordAt(reader, siblings.length - 2)), 'cut header').to.equal('BinaryFormatError');
  expect(failureOf(() => officeRecordAt(new BinaryReader(record(1, [1, 2, 3]).slice(0, 10)), 0)), 'cut data').to.equal('BinaryFormatError');
});

it('accepts PNG and JPEG pictures of a plausible size only', () => {
  const accepted: Record<string, number[]> = {
    plain: [...START, ...frame(3, 2)],
    'metadata before the frame': [...START, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc4, 0, 3, 9, ...frame(3, 2)],
    'fill bytes': [...START, 0xff, 0xff, ...frame(3, 2)],
  };
  for (const [name, bytes] of Object.entries(accepted)) expect(rasterPicture(Uint8Array.from(bytes))?.mimeType, name).to.equal('image/jpeg');
  expect(rasterPicture(TINY_PNG)?.mimeType).to.equal('image/png');
  const huge = TINY_PNG.slice();
  huge.set([0, 0, 255, 255, 0, 0, 255, 255], 16);
  const refused: Record<string, Uint8Array> = {
    empty: new Uint8Array(0), text: latin('GIF89a, or anything else'), 'short PNG': TINY_PNG.slice(0, 20), 'damaged PNG': concat([0x89], TINY_PNG),
    'PNG of 4 billion pixels': huge, 'empty JPEG': Uint8Array.from([...START, ...frame(0, 2)]),
    'JPEG of 4 billion pixels': Uint8Array.from([...START, ...frame(65_535, 65_535)]),
    'no marker': concat(START, new Uint8Array(20)), 'a segment without a length': concat(START, [0xff, 0xe0, 0, 1], frame(3, 2)),
    'no frame': concat(START, [0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xd9]), 'segments without end': concat(START, new Uint8Array(20_000).fill(0xff)),
    'more than ten megabytes': concat(START, frame(3, 2), new Uint8Array(10 * 1024 * 1024)),
  };
  for (const [name, bytes] of Object.entries(refused)) expect(rasterPicture(bytes), name).to.equal(null);
});

it('reads picture records by their own headers', () => {
  const metafile = (size: number, stored: number, compression: number, data: number[]): Uint8Array =>
    concat(new Uint8Array(16), longs(size, 0, 0, 0, 0, 0, 0, stored), [compression, 0xfe], data);
  expect(blip(record(0xf01e, concat(new Uint8Array(33), TINY_PNG), 0x6e1)), 'two identifiers').to.deep.equal({ mimeType: 'image/png', bytes: TINY_PNG });
  expect(blip(record(0xf01f, concat(new Uint8Array(17), [1, 2]), 0x7a8))).to.deep.equal({ format: 'dib', bytes: Uint8Array.of(1, 2), size: 0, drawn: null });
  expect(blip(record(0xf01a, metafile(5, 2, 0, [1, 2, 3]), 0x3d4))).to.deep.equal({ format: 'emf', bytes: Uint8Array.of(1, 2), size: 5, drawn: null });
  const plain = blip(record(0xf01b, metafile(3, 3, 0xfe, [1, 2, 3]), 0x216));
  expect(plain).to.deep.equal({ format: 'wmf', bytes: Uint8Array.of(1, 2, 3), size: 0, drawn: null });
  expect(shownPicture(plain!), 'not drawn yet').to.equal(null);
  for (const [name, bytes] of Object.entries({
    'another format': record(0xf029, new Uint8Array(40)), 'no data': record(0xf01e, new Uint8Array(17)),
    'an empty metafile': record(0xf01a, metafile(0, 1, 0, [1])), 'a huge metafile': record(0xf01a, metafile(0x7fffffff, 1, 0, [1])),
    'more than is stored': record(0xf01a, metafile(9, 2, 0, [1])),
  })) expect(blip(bytes), name).to.equal(null);
});

it('finds a picture in its entry or in the delayed stream, and loses only a damaged one', () => {
  const entry = (offset: number): BinaryReader => {
    const bytes = new Uint8Array(36);
    bytes.set(longs(offset), 28);
    return new BinaryReader(record(0xf007, bytes, 6, 2));
  };
  const delayed = new BinaryReader(concat([0, 0], record(0xf01e, concat(new Uint8Array(17), TINY_PNG), 0x6e0)));
  const find = (reader: BinaryReader, stream: BinaryReader | null): OfficePicture | null =>
    pictureOrNull(() => readFileBlock(reader, officeRecordAt(reader, 0), stream));
  const png = { mimeType: 'image/png', bytes: TINY_PNG };
  expect(find(new BinaryReader(pictureEntry()), null)).to.deep.equal(png);
  expect(find(entry(2), delayed)).to.deep.equal(png);
  expect(pictureDataUrl(find(entry(2), delayed) as { mimeType: 'image/png'; bytes: Uint8Array })).to.match(/^data:image\/png;base64,iVBOR/);
  for (const [offset, stream] of [[2, null], [0xffffffff, delayed], [9_999, delayed]] as const) expect(find(entry(offset), stream)).to.equal(null);
  expect(find(new BinaryReader(record(0xf007, new Uint8Array(20))), null), 'short entry').to.equal(null);
  expect(failureOf(() => pictureOrNull(() => { budget(0).spend(); return null; })), 'a ceiling ends the document').to.equal('LyraResourceLimitError');
});
