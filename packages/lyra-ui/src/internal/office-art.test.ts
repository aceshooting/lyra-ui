import { expect } from '@open-wc/testing';
import { concat, failureOf, latin, longs, pictureEntry, record, TINY_PNG, words } from '../../test/legacy-office-fixtures.js';
import { BinaryReader, BinaryWorkBudget } from './binary-reader.js';
import { isStoredPicture, officeRecordAt, officeRecords, pictureDataUrl, pictureOrNull, readBlip, readFileBlock, type OfficePicture, type RasterPicture } from './office-art.js';

const budget = (limit = 100): BinaryWorkBudget => new BinaryWorkBudget(limit, 'Too many records.');
const raster = (picture: OfficePicture | null): RasterPicture | null => isStoredPicture(picture) ? null : picture;
const blip = (bytes: Uint8Array): RasterPicture | null => {
  const reader = new BinaryReader(bytes);
  return raster(readBlip(reader, officeRecordAt(reader, 0)));
};

it('lists sibling records, ignores a short tail and rejects a record longer than its container', () => {
  const reader = new BinaryReader(concat(record(1, [7]), record(2, []), [0, 0, 0]));
  expect(officeRecords(reader, 0, reader.length, budget()).map(({ type, start, end }) => [type, start, end]))
    .to.deep.equal([[1, 8, 9], [2, 17, 17]]);
  const long = new BinaryReader(concat(words(0, 1), longs(0xffffffff), [1, 2]));
  expect(failureOf(() => officeRecords(long, 0, long.length, budget()))).to.equal('BinaryFormatError');
  const many = new BinaryReader(new Uint8Array(8 * 20));
  expect(failureOf(() => officeRecords(many, 0, many.length, budget(10)))).to.equal('LyraResourceLimitError');
});

it('returns only complete PNG and JPEG pictures of a plausible size', () => {
  const png = blip(record(0xf01e, concat(new Uint8Array(33), TINY_PNG), 0x6e1));
  expect(png?.mimeType).to.equal('image/png');
  expect(png?.bytes.length).to.equal(TINY_PNG.length);
  const jpeg = (width: number, height: number): Uint8Array => concat(
    [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8], [height >> 8, height & 255, width >> 8, width & 255], [1, 1, 0x11, 0],
  );
  expect(blip(record(0xf01d, concat(new Uint8Array(17), jpeg(2, 3)), 0x46a))?.mimeType).to.equal('image/jpeg');
  expect(blip(record(0xf01d, concat(new Uint8Array(17), jpeg(65_535, 65_535)), 0x46a)), 'too many pixels').to.equal(null);
  const padded = (segments: number): Uint8Array => {
    const file = jpeg(2, 3);
    return concat(file.slice(0, 2), ...Array.from({ length: segments }, () => [0xff, 0xe1, 0, 2]), file.slice(2));
  };
  expect(blip(record(0xf01d, concat(new Uint8Array(17), padded(300)), 0x46a))?.mimeType).to.equal('image/jpeg');
  expect(blip(record(0xf01d, concat(new Uint8Array(17), padded(5_000)), 0x46a)), 'endless metadata').to.equal(null);
  expect(blip(record(0xf01e, concat(new Uint8Array(17), latin('<svg onload=alert(1)>')), 0x6e0)), 'mislabelled').to.equal(null);
  expect(blip(record(0xf01a, new Uint8Array(100))), 'metafile without a size').to.equal(null);
  expect(blip(record(0xf01e, [1, 2, 3], 0x6e0)), 'shorter than its prefix').to.equal(null);
});

it('reads embedded and delayed file blocks, and loses only a malformed picture', () => {
  const embedded = new BinaryReader(pictureEntry());
  expect(raster(readFileBlock(embedded, officeRecordAt(embedded, 0), null))?.mimeType).to.equal('image/png');
  const delayed = new BinaryReader(concat([1, 2, 3, 4], record(0xf01e, concat(new Uint8Array(17), TINY_PNG), 0x6e0)));
  const entry = (offset: number): (() => ReturnType<typeof readFileBlock>) => {
    const reader = new BinaryReader(record(0xf007, concat(new Uint8Array(28), longs(offset, 0))));
    return () => readFileBlock(reader, officeRecordAt(reader, 0), delayed);
  };
  expect(raster(entry(4)())?.mimeType).to.equal('image/png');
  expect(entry(0xffffffff)()).to.equal(null);
  expect(failureOf(entry(5_000))).to.equal('BinaryFormatError');
  expect(pictureOrNull(entry(5_000))).to.equal(null);
  expect(failureOf(() => pictureOrNull(() => { budget(0).spend(); return null; }))).to.equal('LyraResourceLimitError');
});

it('encodes a picture once, across chunk borders', () => {
  const bytes = Uint8Array.from({ length: 0x6000 + 5 }, (_value, index) => index & 255);
  const picture = { mimeType: 'image/png' as const, bytes };
  const url = pictureDataUrl(picture);
  expect(url.startsWith('data:image/png;base64,')).to.equal(true);
  expect(atob(url.slice(22)).length).to.equal(bytes.length);
  expect(pictureDataUrl(picture)).to.equal(url);
});
