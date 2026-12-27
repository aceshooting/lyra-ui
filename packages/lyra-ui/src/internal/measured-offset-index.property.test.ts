import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { MeasuredOffsetIndex } from './measured-offset-index.js';

const height = fc.oneof(fc.integer({ min: 1, max: 500 }), fc.constantFrom(Number.NaN, Infinity, -5, 0));
const clamp = (h: number, fallback: number): number => (Number.isFinite(h) ? Math.min(Math.max(h, 1), Number.MAX_SAFE_INTEGER) : fallback);

describe('measured offset index properties', () => {
  it('matches naive prefix sums after arbitrary updates', async () => {
    await fc.assert(fc.property(
      fc.array(fc.integer({ min: 1, max: 200 }), { maxLength: 60 }),
      fc.array(fc.tuple(fc.integer({ min: -3, max: 70 }), height), { maxLength: 40 }),
      (initial, updates) => {
        const index = new MeasuredOffsetIndex(10);
        index.reset(initial, 10);
        const naive = [...initial];
        for (const [i, h] of updates) {
          index.set(i, h);
          if (i >= 0 && i < naive.length) naive[i] = clamp(h, naive[i]!);
        }
        let sum = 0;
        for (let i = 0; i <= naive.length; i += 1) {
          expect(index.offsetOf(i)).to.equal(sum);
          if (i < naive.length) sum += naive[i]!;
        }
        expect(index.total).to.equal(sum);
        if (naive.length === 0) {
          expect(index.indexAt(5)).to.equal(-1);
          expect(index.indexBefore(5)).to.equal(-1);
          return;
        }
        for (const probe of [0, 1, sum / 3, sum - 1, sum, sum + 100, -4, Number.NaN]) {
          const target = Number.isFinite(probe) ? Math.max(0, probe) : 0;
          let expected = 0;
          let running = 0;
          for (let i = 0; i < naive.length; i += 1) {
            if (running + naive[i]! <= target) { running += naive[i]!; expected = i + 1; } else break;
          }
          expect(index.indexAt(probe)).to.equal(Math.min(expected, naive.length - 1));
          const firstExcluded = naive.findIndex((_, i) => index.offsetOf(i) >= target);
          const expectedBefore = firstExcluded === -1 ? naive.length - 1 : Math.max(0, firstExcluded - 1);
          expect(index.indexBefore(probe)).to.equal(expectedBefore);
        }
      }
    ), propertyRuns());
  });

  it('keeps heights through resize and gives new items the estimate', () => {
    const index = new MeasuredOffsetIndex(20, 3);
    index.set(1, 50);
    index.resize(5);
    expect(index.total).to.equal(20 + 50 + 20 + 20 + 20);
    index.resize(2);
    expect(index.total).to.equal(70);
  });

  it('appends incrementally with the same offsets as a full reset', async () => {
    await fc.assert(fc.property(
      fc.array(fc.array(fc.integer({ min: 1, max: 300 }), { maxLength: 12 }), { maxLength: 8 }),
      (batches) => {
        const incremental = new MeasuredOffsetIndex(10);
        for (const batch of batches) incremental.append(batch);
        const all = batches.flat();
        const full = new MeasuredOffsetIndex(10);
        full.reset(all, 10);
        for (let i = 0; i <= all.length; i += 1) expect(incremental.offsetOf(i)).to.equal(full.offsetOf(i));
        expect(incremental.length).to.equal(all.length);
      }
    ), propertyRuns());
  });

  it('resets copied or owned heights to the same clamped offsets as appending them', async () => {
    await fc.assert(fc.property(
      fc.array(fc.oneof(height, fc.integer({ min: -4, max: 6 }).map((half) => half / 2), fc.constant(-0)), { maxLength: 40 }),
      (heights) => {
        const input = [...heights];
        const copied = new MeasuredOffsetIndex(10, 0, { minimumHeight: 0 });
        copied.reset(input, 10);
        expect(input).to.deep.equal(heights);
        const owned = new MeasuredOffsetIndex(10, 0, { minimumHeight: 0 });
        owned.reset([...heights], 10, true);
        const appended = new MeasuredOffsetIndex(10, 0, { minimumHeight: 0 });
        appended.append(heights);
        for (let i = 0; i <= heights.length; i += 1) {
          expect(copied.offsetOf(i)).to.equal(appended.offsetOf(i));
          expect(owned.offsetOf(i)).to.equal(appended.offsetOf(i));
          expect(Object.is(owned.heightAt(i), appended.heightAt(i))).to.equal(true);
        }
      }
    ), propertyRuns());
  });

  it('keeps subpixel and zero heights with a zero minimum', () => {
    const index = new MeasuredOffsetIndex(10, 0, { minimumHeight: 0 });
    index.append([0.5, 0, 2.25, Number.NaN]);
    expect([0, 1, 2, 3].map((i) => index.heightAt(i))).to.deep.equal([0.5, 0, 2.25, 10]);
    expect(index.total).to.equal(12.75);
    expect(index.indexAt(0.5)).to.equal(2);
    expect(index.indexBefore(0.5)).to.equal(0);
    expect(index.indexBefore(0.75)).to.equal(2);
    expect(index.indexBefore(2.75)).to.equal(2);
    index.set(2, -4);
    expect(index.heightAt(2)).to.equal(0);
    const defaults = new MeasuredOffsetIndex(10, 2);
    defaults.set(0, 0);
    expect(defaults.heightAt(0)).to.equal(1);
  });

  it('saturates reported offsets at the maximum and recovers when a huge height shrinks', () => {
    const index = new MeasuredOffsetIndex(10, 3, { maximumTotal: Number.MAX_VALUE });
    index.set(1, Number.MAX_VALUE);
    index.set(2, Number.MAX_VALUE);
    expect(index.total).to.equal(Number.MAX_VALUE);
    expect(index.offsetOf(1)).to.equal(10);
    index.append([Number.MAX_VALUE]);
    expect(index.total).to.equal(Number.MAX_VALUE);
    index.set(1, 5);
    index.set(2, 6);
    index.set(3, 7);
    expect(index.total).to.equal(28);
    expect(index.indexAt(16)).to.equal(2);
    const safe = new MeasuredOffsetIndex(1, 2);
    safe.set(0, Number.MAX_SAFE_INTEGER);
    safe.set(1, Number.MAX_SAFE_INTEGER);
    expect(safe.total).to.equal(Number.MAX_SAFE_INTEGER);
    safe.set(0, 3);
    expect(safe.total).to.equal(Number.MAX_SAFE_INTEGER);
    safe.set(1, 4);
    expect(safe.total).to.equal(7);
  });

  it('early-returns on same-length resize and grows directly across power-of-two boundaries', () => {
    const index = new MeasuredOffsetIndex(12, 0);
    index.resize(0);
    expect(index.length).to.equal(0);
    expect(index.total).to.equal(0);
    for (const target of [1, 2, 4, 7, 16, 16, 33]) {
      index.resize(target);
      expect(index.length).to.equal(target);
      expect(index.total).to.equal(target * 12);
      for (let i = 0; i <= target; i += 1) expect(index.offsetOf(i)).to.equal(i * 12);
    }
    index.set(5, 50);
    index.resize(33);
    expect(index.heightAt(5)).to.equal(50);
    expect(index.total).to.equal(32 * 12 + 50);
  });

  it('appends without NaN subtraction overflow when preceding heights reach MAX_VALUE', () => {
    const index = new MeasuredOffsetIndex(10, 0, { maximumTotal: Number.MAX_VALUE });
    index.append([Number.MAX_VALUE, Number.MAX_VALUE, 5, 6, 7, 8]);
    expect(Number.isNaN(index.total)).to.equal(false);
    expect(index.total).to.equal(Number.MAX_VALUE);
    index.set(0, 1);
    index.set(1, 2);
    expect(index.total).to.equal(1 + 2 + 5 + 6 + 7 + 8);
    expect(index.offsetOf(4)).to.equal(1 + 2 + 5 + 6);
  });

  it('skips the rebuild on a same-length resize and grows or appends without whole-index work', () => {
    // These paths differ from a full rebuild only in cost, so the internal passes are counted.
    interface IndexInternals {
      rebuild(heights: number[]): void;
      rawOffset(count: number): number;
    }
    const internals = MeasuredOffsetIndex.prototype as unknown as IndexInternals;
    const { rebuild, rawOffset } = internals;
    const arrayFrom = Array.from;
    let rebuilds = 0;
    let walks = 0;
    let copies = 0;
    const counted = (run: () => void): { rebuilds: number; walks: number; copies: number } => {
      rebuilds = walks = copies = 0;
      internals.rebuild = function (heights) { rebuilds += 1; rebuild.call(this, heights); };
      internals.rawOffset = function (count) { walks += 1; return rawOffset.call(this, count); };
      Array.from = ((...args: Parameters<typeof arrayFrom>) => {
        copies += 1;
        return arrayFrom.apply(Array, args);
      }) as typeof Array.from;
      try {
        run();
      } finally {
        internals.rebuild = rebuild;
        internals.rawOffset = rawOffset;
        Array.from = arrayFrom;
      }
      return { rebuilds, walks, copies };
    };
    const none = { rebuilds: 0, walks: 0, copies: 0 };

    const index = new MeasuredOffsetIndex(12, 33);
    expect(counted(() => index.resize(33)), 'same length').to.deep.equal(none);
    expect(counted(() => index.resize(64)), 'growth').to.deep.equal(none);
    expect(index.total).to.equal(64 * 12);
    expect(counted(() => index.resize(10)).rebuilds, 'shrinking does rebuild').to.equal(1);

    const huge = new MeasuredOffsetIndex(10, 0, { maximumTotal: Number.MAX_VALUE });
    huge.append([Number.MAX_VALUE, Number.MAX_VALUE, 1, 1]);
    expect(counted(() => huge.append([5, 6])), 'append behind an overflowing prefix').to.deep.equal(none);
    huge.set(0, 1);
    huge.set(1, 1);
    expect(huge.total).to.equal(15);
  });
});

it('recovers exact offsets after growing with an estimate whose sum leaves the safe range', () => {
  const index = new MeasuredOffsetIndex(Number.MAX_SAFE_INTEGER, 3);
  expect(index.total).to.equal(Number.MAX_SAFE_INTEGER);
  for (let position = 0; position < 3; position += 1) index.set(position, 10);
  expect([index.offsetOf(1), index.offsetOf(2), index.total]).to.deep.equal([10, 20, 30]);
});
