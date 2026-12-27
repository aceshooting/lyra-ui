import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { buildCfbf } from '../../test/cfbf-fixture.js';
import { damage, failureOf, writeLong } from '../../test/legacy-office-fixtures.js';
import { propertyRuns } from '../../test/property-options.js';
import { parseCfbf, readRootStream } from './cfbf.js';

const sample = (): ArrayBuffer => buildCfbf([
  { name: 'Small', type: 2, data: Uint8Array.of(1, 2, 3) },
  { name: 'Large', type: 2, data: new Uint8Array(9_000).fill(7) },
]);

it('reads small and large root streams and names the format in its errors', () => {
  const archive = parseCfbf(sample(), 'Word');
  expect([...readRootStream(archive, 'Small')!]).to.deep.equal([1, 2, 3]);
  expect(readRootStream(archive, 'Large')!.length).to.equal(9_000);
  expect(readRootStream(archive, 'Missing')).to.equal(null);
  expect(() => parseCfbf(new ArrayBuffer(600), 'Word')).to.throw('The file is not a compound document of the Word format.');
});

it('finds streams whatever the case of their names', () => {
  expect(readRootStream(parseCfbf(sample(), 'Word'), 'SMALL')!.length).to.equal(3);
});

it('accepts a short last sector for the bytes it holds and fails past them', () => {
  // Moves the last 296 bytes of the large stream into a new sector at the end of the file.
  const read = (bytes: number): Uint8Array | null => {
    const source = new Uint8Array(sample());
    const sector = source.length / 512 - 1;
    const short = new Uint8Array(source.length + bytes);
    short.set(source);
    short.fill(9, source.length);
    const fat = (new DataView(source.buffer).getUint32(76, true) + 1) * 512;
    writeLong(short.buffer, fat + 16 * 4, sector);
    writeLong(short.buffer, fat + sector * 4, 0xfffffffe);
    return readRootStream(parseCfbf(short.buffer, 'Word'), 'Large');
  };
  expect([...read(296)!.slice(8_702, 8_706)]).to.deep.equal([7, 7, 9, 9]);
  expect(failureOf(() => read(295))).to.equal('Error');
});

it('rejects a sector chain that returns to itself', () => {
  const source = sample();
  const view = new DataView(source);
  const fat = (view.getUint32(76, true) + 1) * 512;
  // Every allocation entry points at sector zero.
  for (let entry = 0; entry < 128; entry += 1) writeLong(source, fat + entry * 4, 0);
  expect(failureOf(() => readRootStream(parseCfbf(source, 'Word'), 'Large'))).to.be.oneOf(['Error', 'LyraResourceLimitError']);
});

it('ends damaged files in a bounded error or a result', async () => {
  const source = new Uint8Array(sample());
  await fc.assert(fc.property(
    fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 0, max: 255 })), { maxLength: 12 }),
    fc.double({ min: 0, max: 1, noNaN: true }),
    (edits, keep) => {
      const failure = failureOf(() => {
        const archive = parseCfbf(damage(source, edits, keep).buffer as ArrayBuffer, 'Word');
        readRootStream(archive, 'Small');
        readRootStream(archive, 'Large');
      });
      expect([null, 'Error', 'LyraResourceLimitError']).to.include(failure);
    },
  ), propertyRuns());
});

it('refuses to read a storage entry as a stream', () => {
  const archive = parseCfbf(sample(), 'Word');
  expect(archive.entries[0]!.objectType).to.not.equal(2);
  expect(failureOf(() => archive.readStream(archive.entries[0]!))).to.equal('Error');
});
