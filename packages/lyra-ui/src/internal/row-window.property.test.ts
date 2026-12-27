import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { rowWindow } from './row-window.js';

const input = fc.record({
  count: fc.integer({ min: 0, max: 20_000 }),
  rowSize: fc.integer({ min: 1, max: 80 }),
  viewport: fc.integer({ min: 0, max: 2_000 }),
  scrollTop: fc.integer({ min: -500, max: 2_000_000 }),
  overscan: fc.integer({ min: 0, max: 10 }),
  pinned: fc.option(fc.integer({ min: -5, max: 20_005 }), { nil: undefined }),
});

describe('row window properties', () => {
  it('stays in bounds and covers every row intersecting the viewport', async () => {
    await fc.assert(fc.property(input, (options) => {
      const { start, endExclusive } = rowWindow(options);
      expect(start >= 0 && start <= endExclusive && endExclusive <= options.count).to.equal(true);
      if (!options.count) return;
      const top = Math.min(Math.max(options.scrollTop, 0), Math.max(0, options.count * options.rowSize - options.viewport));
      const first = Math.min(Math.floor(top / options.rowSize), options.count - 1);
      const last = Math.min(Math.ceil((top + options.viewport) / options.rowSize), options.count);
      expect(start <= Math.max(0, first - options.overscan)).to.equal(true);
      expect(endExclusive >= Math.min(options.count, Math.max(last, first + 1) + options.overscan)).to.equal(true);
      expect(endExclusive - start <= Math.ceil(options.viewport / options.rowSize) + 2 + 2 * options.overscan).to.equal(true);
    }), propertyRuns());
  });

  it('reports a pinned row only when it is a real row outside the window', async () => {
    await fc.assert(fc.property(input, (options) => {
      const result = rowWindow(options);
      if (result.pinned === undefined) {
        const valid = options.pinned !== undefined && options.pinned >= 0 && options.pinned < options.count;
        if (valid) expect(options.pinned! >= result.start && options.pinned! < result.endExclusive).to.equal(true);
        return;
      }
      expect(result.pinned).to.equal(options.pinned);
      expect(result.pinned < result.start || result.pinned >= result.endExclusive).to.equal(true);
    }), propertyRuns());
  });

  it('treats non-finite input as an empty window', () => {
    expect(rowWindow({ scrollTop: Number.NaN, viewport: 100, rowSize: Number.NaN, count: 10 })).to.deep.equal({ start: 0, endExclusive: 0 });
    expect(rowWindow({ scrollTop: Number.NaN, viewport: 100, rowSize: 10, count: 50, overscan: 2 })).to.deep.equal({ start: 0, endExclusive: 12 });
  });
});

it('keeps five rows on each side by default', () => {
  expect(rowWindow({ count: 100, rowSize: 10, viewport: 100, scrollTop: 500 })).to.include({ start: 45, endExclusive: 65 });
});
