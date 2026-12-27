import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { MAX_WINDOW_COUNT, pageSequence, paginationItems, type PaginationItem } from './pagination-model.js';

const layout = fc.record({
  totalPages: fc.oneof(fc.integer({ min: 1, max: 300 }), fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER })),
  siblingCount: fc.integer({ min: 0, max: MAX_WINDOW_COUNT }),
  boundaryCount: fc.integer({ min: 0, max: MAX_WINDOW_COUNT }),
  position: fc.double({ min: 0, max: 1, noNaN: true }),
});

const pagesOf = (items: readonly PaginationItem[]): number[] =>
  items.flatMap(item => item.type === 'page' ? [item.page] : []);

describe('pagination model properties', () => {
  it('builds an inclusive integer sequence that is empty when the bounds cross', async () => {
    await fc.assert(fc.property(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -50, max: 50 }), (from, to) => {
      const sequence = pageSequence(from, to);
      expect(sequence.length).to.equal(Math.max(0, to - from + 1));
      expect(sequence.every((page, index) => page === from + index)).to.equal(true);
    }), propertyRuns());
  });

  it('lists ordered in-range pages around the current one, pinning both boundaries', async () => {
    await fc.assert(fc.property(layout, ({ totalPages, siblingCount, boundaryCount, position }) => {
      const current = Math.min(totalPages, 1 + Math.floor(position * totalPages));
      const items = paginationItems(current, totalPages, siblingCount, boundaryCount);
      const pages = pagesOf(items);
      expect(pages.every((page, index) => Number.isSafeInteger(page) && page >= 1 && page <= totalPages
        && (index === 0 || page > pages[index - 1]!)), 'ordered in-range pages').to.equal(true);
      expect(pages, 'current page').to.include(current);
      const leading = Math.min(boundaryCount, totalPages);
      expect(pages.slice(0, leading), 'leading boundary').to.deep.equal(pageSequence(1, leading));
      expect(pages.slice(pages.length - leading), 'trailing boundary')
        .to.deep.equal(pageSequence(totalPages - leading + 1, totalPages));
    }), propertyRuns());
  });

  it('elides only runs of two or more pages and aims each gap inside the run it replaces', async () => {
    await fc.assert(fc.property(layout, ({ totalPages, siblingCount, boundaryCount, position }) => {
      const current = Math.min(totalPages, 1 + Math.floor(position * totalPages));
      const items = paginationItems(current, totalPages, siblingCount, boundaryCount);
      items.forEach((item, index) => {
        if (item.type !== 'gap') return;
        const before = items[index - 1], after = items[index + 1];
        const previous = before?.type === 'page' ? before.page : 0;
        const next = after?.type === 'page' ? after.page : totalPages + 1;
        expect(next - previous, 'a gap stands for at least two pages').to.be.at.least(3);
        expect(item.target > previous && item.target < next, 'gap target inside the run').to.equal(true);
      });
    }), propertyRuns());
  });

  it('keeps the same slot count on every page of one layout', async () => {
    await fc.assert(fc.property(layout, ({ totalPages, siblingCount, boundaryCount, position }) => {
      const current = Math.min(totalPages, 1 + Math.floor(position * totalPages));
      const count = paginationItems(current, totalPages, siblingCount, boundaryCount).length;
      expect(count).to.equal(paginationItems(1, totalPages, siblingCount, boundaryCount).length);
      expect(count).to.equal(paginationItems(totalPages, totalPages, siblingCount, boundaryCount).length);
      expect(count).to.be.at.most(Math.min(totalPages, boundaryCount * 2 + siblingCount * 2 + 3));
    }), propertyRuns());
  });
});
