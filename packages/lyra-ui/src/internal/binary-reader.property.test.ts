import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { failureOf } from '../../test/legacy-office-fixtures.js';
import { BinaryReader, BinaryWorkBudget } from './binary-reader.js';

const READS = { u8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4 } as const;

it('reads exactly the ranges inside its own view and rejects every other one', async () => {
  const position = fc.oneof(fc.integer({ min: -4, max: 24 }), fc.double(), fc.constantFrom(2 ** 31, 2 ** 32, 2 ** 53));
  await fc.assert(fc.property(
    fc.array(fc.integer({ min: 0, max: 255 }), { maxLength: 16 }), position, position,
    fc.constantFrom(...Object.keys(READS) as (keyof typeof READS)[]),
    (values, offset, length, read) => {
      // Neighbouring bytes on both sides must stay out of reach.
      const reader = new BinaryReader(Uint8Array.from([255, 255, ...values, 255, 255]).subarray(2, 2 + values.length));
      const inside = (size: number): boolean => Number.isInteger(offset) && Number.isInteger(size)
        && offset >= 0 && size >= 0 && offset + size <= values.length;
      expect(failureOf(() => reader[read](offset)), read).to.equal(inside(READS[read]) ? null : 'BinaryFormatError');
      expect(reader.has(offset, length), 'has').to.equal(inside(length));
      expect(failureOf(() => reader.slice(offset, length)), 'slice').to.equal(inside(length) ? null : 'BinaryFormatError');
    },
  ), propertyRuns());
});

it('reads little-endian values and confines a sub-reader', () => {
  const reader = new BinaryReader(Uint8Array.of(0xfe, 0xff, 0xff, 0xff, 0, 0, 0x80, 0x3f));
  expect([reader.u8(0), reader.u16(0), reader.i16(0), reader.u32(0), reader.i32(0), reader.f32(4)])
    .to.deep.equal([254, 65_534, -2, 4_294_967_294, -2, 1]);
  expect(failureOf(() => reader.sub(4, 2).u32(0))).to.equal('BinaryFormatError');
});

it('stops work at the ceiling and refuses invalid amounts', () => {
  const budget = new BinaryWorkBudget(3, 'Too much.');
  budget.spend(3);
  expect(failureOf(() => budget.spend())).to.equal('LyraResourceLimitError');
  expect(failureOf(() => new BinaryWorkBudget(3, '').spend(Number.NaN))).to.equal('LyraResourceLimitError');
  expect(failureOf(() => new BinaryWorkBudget(3, '').spend(-1))).to.equal('LyraResourceLimitError');
});
