import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { fitToolbar, GROW_SLACK, rowWidth, shownControls, type ToolbarFit } from './row-fit.js';

const START: ToolbarFit = { compact: false, folded: 0 };
const width = fc.integer({ min: 1, max: 300 });
const controls = fc.array(
  fc.tuple(width, width, fc.boolean()).map(([a, b, pinned]) => ({ full: Math.max(a, b), small: Math.min(a, b), pinned })),
  { maxLength: 8 },
);
const row = fc.record({ available: fc.integer({ min: 0, max: 1200 }), gap: fc.integer({ min: 0, max: 16 }), more: width });

describe('composer row fit', () => {
  it('leaves items without a size out of the row', () => {
    expect(rowWidth([], 8)).to.equal(0);
    expect(rowWidth([10, 0, 20], 8)).to.equal(38);
  });

  it('shows what has room, folds from the end and never folds a pinned control', async () => {
    await fc.assert(fc.property(controls, row, (items, size) => {
      const fit = fitToolbar(items, size, START);
      const shown = shownControls(items, fit.folded);
      const free = items.filter(item => !item.pinned);
      const widths = shown.map(item => fit.compact ? item.small : item.full);
      if (fit.folded > 0) widths.push(size.more);
      expect(shown.filter(item => !item.pinned)).to.deep.equal(free.slice(0, free.length - fit.folded));
      expect(shown.length).to.equal(items.length - fit.folded);
      if (fit.folded < free.length) expect(rowWidth(widths, size.gap)).to.be.at.most(size.available);
      if (fit.compact) expect(rowWidth(items.map(item => item.full), size.gap)).to.be.greaterThan(size.available);
    }), propertyRuns());
  });

  it('keeps its answer while the row changes by less than the slack', async () => {
    await fc.assert(fc.property(controls, row, fc.integer({ min: 0, max: GROW_SLACK - 1 }), (items, size, more) => {
      const narrow = fitToolbar(items, size, START);
      const wider = fitToolbar(items, { ...size, available: size.available + more }, narrow);
      expect(wider).to.deep.equal(narrow);
      expect(fitToolbar(items, size, wider)).to.deep.equal(narrow);
    }), propertyRuns());
  });
});
