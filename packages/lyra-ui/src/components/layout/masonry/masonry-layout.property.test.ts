import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  computeMasonryLayout,
  MAX_MASONRY_COLUMNS,
  MIN_MASONRY_COLUMNS,
  type MasonryColumns,
  type LyraMasonryPacking,
} from './masonry-layout.js';

const columnsArb: fc.Arbitrary<MasonryColumns> = fc.oneof(
  fc.constant<'auto'>('auto'),
  fc.integer({ min: -4, max: 20 }),
);

const packingArb: fc.Arbitrary<LyraMasonryPacking> = fc.constantFrom('balanced', 'sequential');

describe('masonry-layout properties', () => {
  it('never overlaps items in the same column and preserves finite non-negative bounds', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0, max: 4000, noNaN: true, noDefaultInfinity: true }),
        columnsArb,
        fc.double({ min: 1, max: 800, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 64, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 64, noNaN: true, noDefaultInfinity: true }),
        packingArb,
        fc.array(fc.double({ min: 0, max: 1200, noNaN: true, noDefaultInfinity: true }), {
          minLength: 0,
          maxLength: 80,
        }),
        fc.boolean(),
        (containerWidth, columns, minColumnWidth, columnGap, rowGap, packing, itemHeights, rtl) => {
          const result = computeMasonryLayout({
            containerWidth,
            columns,
            minColumnWidth,
            columnGap,
            rowGap,
            packing,
            itemHeights,
            rtl,
          });

          expect(result.columns).to.be.at.least(MIN_MASONRY_COLUMNS);
          expect(result.columns).to.be.at.most(MAX_MASONRY_COLUMNS);
          expect(Number.isFinite(result.columnWidth) && result.columnWidth >= 0).to.be.true;
          expect(Number.isFinite(result.height) && result.height >= 0).to.be.true;
          expect(result.items.length).to.equal(itemHeights.length);

          const colBottom = new Float64Array(result.columns);
          const colCount = new Uint32Array(result.columns);
          let expectedMax = 0;

          for (let i = 0; i < result.items.length; i += 1) {
            const item = result.items[i]!;
            expect(item.index).to.equal(i);
            expect(item.column).to.be.at.least(0);
            expect(item.column).to.be.below(result.columns);
            expect(Number.isFinite(item.x) && item.x >= 0).to.be.true;
            expect(Number.isFinite(item.y) && item.y >= 0).to.be.true;
            expect(item.width).to.equal(result.columnWidth);
            if (packing === 'sequential') {
              expect(item.column).to.equal(i % result.columns);
            }
            if (colCount[item.column]! > 0) {
              expect(item.y).to.be.closeTo(colBottom[item.column]! + rowGap, 1e-6);
            } else {
              expect(item.y).to.equal(0);
            }
            colBottom[item.column] = item.y + item.height;
            colCount[item.column] = colCount[item.column]! + 1;
            if (colBottom[item.column]! > expectedMax) expectedMax = colBottom[item.column]!;
          }

          expect(result.height).to.be.closeTo(expectedMax, 1e-6);
        },
      ),
      propertyRuns(),
    );
  });

  it('mirrors LTR and RTL X coordinates symmetrically across the column span', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 100, max: 3000, noNaN: true, noDefaultInfinity: true }),
        columnsArb,
        fc.double({ min: 40, max: 500, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 40, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 40, noNaN: true, noDefaultInfinity: true }),
        packingArb,
        fc.array(fc.double({ min: 10, max: 500, noNaN: true, noDefaultInfinity: true }), {
          minLength: 1,
          maxLength: 40,
        }),
        (containerWidth, columns, minColumnWidth, columnGap, rowGap, packing, itemHeights) => {
          const ltr = computeMasonryLayout({
            containerWidth,
            columns,
            minColumnWidth,
            columnGap,
            rowGap,
            packing,
            itemHeights,
            rtl: false,
          });
          const rtl = computeMasonryLayout({
            containerWidth,
            columns,
            minColumnWidth,
            columnGap,
            rowGap,
            packing,
            itemHeights,
            rtl: true,
          });

          expect(rtl.columns).to.equal(ltr.columns);
          expect(rtl.columnWidth).to.equal(ltr.columnWidth);
          expect(rtl.height).to.equal(ltr.height);

          const maxX = (ltr.columns - 1) * (ltr.columnWidth + columnGap);
          for (let i = 0; i < ltr.items.length; i += 1) {
            expect(rtl.items[i]!.column).to.equal(ltr.items[i]!.column);
            expect(rtl.items[i]!.y).to.equal(ltr.items[i]!.y);
            expect(rtl.items[i]!.x + ltr.items[i]!.x).to.be.closeTo(maxX, 1e-6);
          }
        },
      ),
      propertyRuns(),
    );
  });
});
