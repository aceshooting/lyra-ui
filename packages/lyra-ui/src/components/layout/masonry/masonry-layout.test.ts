import { expect } from '@open-wc/testing';
import {
  computeMasonryLayout,
  DEFAULT_MASONRY_MIN_COLUMN_WIDTH,
  MAX_MASONRY_COLUMNS,
  MIN_MASONRY_COLUMNS,
  normalizeMasonryColumns,
  normalizeMasonryPacking,
  resolveMasonryColumnCount,
  resolveMasonryColumnWidth,
} from './masonry-layout.js';

describe('masonry-layout', () => {
  it('normalizes columns across auto, numeric strings, out-of-range numbers, and hostile inputs', () => {
    expect(normalizeMasonryColumns(undefined)).to.equal('auto');
    expect(normalizeMasonryColumns(null)).to.equal('auto');
    expect(normalizeMasonryColumns('')).to.equal('auto');
    expect(normalizeMasonryColumns('   ')).to.equal('auto');
    expect(normalizeMasonryColumns('auto')).to.equal('auto');
    expect(normalizeMasonryColumns('  AUTO  ')).to.equal('auto');
    expect(normalizeMasonryColumns('bogus')).to.equal('auto');
    expect(normalizeMasonryColumns('NaN')).to.equal('auto');
    expect(normalizeMasonryColumns('Infinity')).to.equal('auto');
    expect(normalizeMasonryColumns(Number.NaN)).to.equal('auto');
    expect(normalizeMasonryColumns(Number.POSITIVE_INFINITY)).to.equal('auto');
    expect(normalizeMasonryColumns({} as unknown)).to.equal('auto');

    expect(normalizeMasonryColumns('3')).to.equal(3);
    expect(normalizeMasonryColumns('3.9')).to.equal(3);
    expect(normalizeMasonryColumns(0)).to.equal(MIN_MASONRY_COLUMNS);
    expect(normalizeMasonryColumns(-5)).to.equal(MIN_MASONRY_COLUMNS);
    expect(normalizeMasonryColumns('0')).to.equal(MIN_MASONRY_COLUMNS);
    expect(normalizeMasonryColumns(25)).to.equal(MAX_MASONRY_COLUMNS);
    expect(normalizeMasonryColumns('99')).to.equal(MAX_MASONRY_COLUMNS);
    for (let c = MIN_MASONRY_COLUMNS; c <= MAX_MASONRY_COLUMNS; c += 1) {
      expect(normalizeMasonryColumns(c)).to.equal(c);
    }
  });

  it('normalizes packing strategies safely', () => {
    expect(normalizeMasonryPacking('balanced')).to.equal('balanced');
    expect(normalizeMasonryPacking('sequential')).to.equal('sequential');
    expect(normalizeMasonryPacking('unknown')).to.equal('balanced');
    expect(normalizeMasonryPacking(null)).to.equal('balanced');
  });

  it('computes auto column counts from container width, minColumnWidth, and column gap', () => {
    // 3 columns of 240px + 2 gaps of 12px = 744px exact fit
    expect(resolveMasonryColumnCount(744, 'auto', 240, 12)).to.equal(3);
    expect(resolveMasonryColumnCount(743, 'auto', 240, 12)).to.equal(2);
    // 320px narrow container collapses to 1 column with default 240px minimum
    expect(resolveMasonryColumnCount(320, 'auto', DEFAULT_MASONRY_MIN_COLUMN_WIDTH, 12)).to.equal(1);
    expect(resolveMasonryColumnCount(0, 'auto', 240, 12)).to.equal(1);
    // Capped at MAX_MASONRY_COLUMNS (12)
    expect(resolveMasonryColumnCount(10000, 'auto', 100, 8)).to.equal(MAX_MASONRY_COLUMNS);
    // Fixed column counts bypass auto math
    expect(resolveMasonryColumnCount(320, 4, 240, 12)).to.equal(4);
    expect(resolveMasonryColumnCount(320, 12, 240, 12)).to.equal(12);
    // Hostile NaN / negative inputs degrade safely
    expect(resolveMasonryColumnCount(Number.NaN, 'auto', Number.NaN, -10)).to.equal(1);
    expect(resolveMasonryColumnWidth(100, 4, 50)).to.equal(0);
    expect(resolveMasonryColumnWidth(320, 3, 10)).to.equal(100);
  });

  it('packs items shortest-column-first under balanced mode and round-robin under sequential mode', () => {
    const heights = [300, 100, 150, 80, 120];
    const balanced = computeMasonryLayout({
      containerWidth: 620,
      columns: 3,
      minColumnWidth: 200,
      columnGap: 10,
      rowGap: 10,
      packing: 'balanced',
      itemHeights: heights,
      rtl: false,
    });

    expect(balanced.columns).to.equal(3);
    expect(balanced.columnWidth).to.equal(200);
    // Row 1 fills columns 0, 1, 2 in order: heights [300, 100, 150]
    expect(balanced.items[0]).to.deep.equal({ index: 0, column: 0, x: 0, y: 0, width: 200, height: 300 });
    expect(balanced.items[1]).to.deep.equal({ index: 1, column: 1, x: 210, y: 0, width: 200, height: 100 });
    expect(balanced.items[2]).to.deep.equal({ index: 2, column: 2, x: 420, y: 0, width: 200, height: 150 });
    // Item 3 (80px) goes into shortest column (col 1, height 100 -> 190)
    expect(balanced.items[3]).to.deep.equal({ index: 3, column: 1, x: 210, y: 110, width: 200, height: 80 });
    // Item 4 (120px) goes into shortest column (col 2, height 150 -> 280)
    expect(balanced.items[4]).to.deep.equal({ index: 4, column: 2, x: 420, y: 160, width: 200, height: 120 });
    expect(balanced.height).to.equal(300);

    const sequential = computeMasonryLayout({
      containerWidth: 620,
      columns: 3,
      minColumnWidth: 200,
      columnGap: 10,
      rowGap: 10,
      packing: 'sequential',
      itemHeights: heights,
      rtl: false,
    });

    // Sequential puts item 3 in col 0 (y = 310 -> 390) and item 4 in col 1 (y = 110 -> 230)
    expect(sequential.items[3]).to.deep.equal({ index: 3, column: 0, x: 0, y: 310, width: 200, height: 80 });
    expect(sequential.items[4]).to.deep.equal({ index: 4, column: 1, x: 210, y: 110, width: 200, height: 120 });
    expect(sequential.height).to.equal(390);
  });

  it('mirrors physical X coordinates under RTL while preserving logical column indices', () => {
    const rtl = computeMasonryLayout({
      containerWidth: 620,
      columns: 3,
      minColumnWidth: 200,
      columnGap: 10,
      rowGap: 12,
      packing: 'balanced',
      itemHeights: [200, 100, 150, 80],
      rtl: true,
    });

    // Logical col 0 aligns to physical right (x = 420), col 1 in middle (x = 210), col 2 at left (x = 0)
    expect(rtl.items[0]!.column).to.equal(0);
    expect(rtl.items[0]!.x).to.equal(420);
    expect(rtl.items[1]!.column).to.equal(1);
    expect(rtl.items[1]!.x).to.equal(210);
    expect(rtl.items[2]!.column).to.equal(2);
    expect(rtl.items[2]!.x).to.equal(0);
    // Item 3 goes to shortest col 1 -> x = 210, y = 112
    expect(rtl.items[3]!.column).to.equal(1);
    expect(rtl.items[3]!.x).to.equal(210);
    expect(rtl.items[3]!.y).to.equal(112);
  });

  it('handles empty, zero-height, NaN, negative, and non-array hostile inputs cleanly', () => {
    const empty = computeMasonryLayout({
      containerWidth: 600,
      columns: 3,
      minColumnWidth: 200,
      columnGap: 12,
      rowGap: 12,
      packing: 'balanced',
      itemHeights: [],
      rtl: false,
    });
    expect(empty.columns).to.equal(3);
    expect(empty.height).to.equal(0);
    expect(empty.items.length).to.equal(0);

    const nonArray = computeMasonryLayout({
      containerWidth: 600,
      columns: 2,
      minColumnWidth: 200,
      columnGap: 10,
      rowGap: 10,
      packing: 'balanced',
      itemHeights: null as unknown as number[],
      rtl: false,
    });
    expect(nonArray.items.length).to.equal(0);
    expect(nonArray.height).to.equal(0);

    const hostile = computeMasonryLayout({
      containerWidth: Number.NaN,
      columns: 'auto',
      minColumnWidth: -100,
      columnGap: Number.POSITIVE_INFINITY,
      rowGap: Number.NEGATIVE_INFINITY,
      packing: 'balanced',
      itemHeights: [Number.NaN, -50, Number.POSITIVE_INFINITY, 0, 120],
      rtl: false,
    });
    expect(hostile.columns).to.equal(1);
    expect(hostile.columnWidth).to.equal(0);
    expect(hostile.height).to.equal(120);
    expect(hostile.items.every((item) => Number.isFinite(item.x) && Number.isFinite(item.y) && item.height >= 0)).to.be.true;
  });

  it('computes a 1,000-item 12-column balanced layout within budget with zero overlap', () => {
    const heights = Array.from({ length: 1000 }, (_, i) => 60 + ((i * 73) % 260));
    const start = performance.now();
    const result = computeMasonryLayout({
      containerWidth: 3200,
      columns: 12,
      minColumnWidth: 240,
      columnGap: 16,
      rowGap: 16,
      packing: 'balanced',
      itemHeights: heights,
      rtl: false,
    });
    const elapsedMs = performance.now() - start;

    expect(result.columns).to.equal(12);
    expect(result.items.length).to.equal(1000);
    expect(elapsedMs).to.be.lessThan(100);

    // Verify no overlap within any column
    const bottomByCol = new Float64Array(12);
    const seenByCol = new Uint32Array(12);
    for (const item of result.items) {
      if (seenByCol[item.column]! > 0) {
        expect(item.y).to.be.at.least(bottomByCol[item.column]! + 16);
      }
      bottomByCol[item.column] = item.y + item.height;
      seenByCol[item.column] = seenByCol[item.column]! + 1;
    }
    expect(result.height).to.equal(Math.max(...bottomByCol));
  });

  it('guards against null, hostile getters, revoked proxies, and sparse huge itemHeights arrays', () => {
    expect(computeMasonryLayout(null as never)).to.deep.equal({
      columns: 1,
      columnWidth: 0,
      height: 0,
      items: [],
    });
    expect(computeMasonryLayout([] as never).items.length).to.equal(0);

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    expect(computeMasonryLayout(revoked.proxy as never).items.length).to.equal(0);

    const throwingInput = {};
    Object.defineProperty(throwingInput, 'containerWidth', {
      get() {
        throw new Error('hostile getter');
      },
    });
    expect(computeMasonryLayout(throwingInput as never).items.length).to.equal(0);

    const throwingHeights: number[] = [];
    Object.defineProperty(throwingHeights, '0', {
      get() {
        throw new Error('hostile index');
      },
    });
    throwingHeights.length = 2;
    const fromThrowingHeights = computeMasonryLayout({
      containerWidth: 400,
      columns: 2,
      minColumnWidth: 150,
      columnGap: 10,
      rowGap: 10,
      packing: 'balanced',
      itemHeights: throwingHeights,
      rtl: false,
    });
    expect(fromThrowingHeights.items.length).to.equal(2);
    expect(fromThrowingHeights.items.every((item) => item.height === 0)).to.equal(true);

    // A dense array is placed in full, however long.
    const dense = computeMasonryLayout({
      containerWidth: 240, columns: 1, minColumnWidth: 240, columnGap: 0, rowGap: 0,
      packing: 'balanced', itemHeights: new Array<number>(10_001).fill(1), rtl: false,
    });
    expect([dense.items.length, dense.height]).to.deep.equal([10_001, 10_001]);

    // Sparse huge array is bounded and never hangs the thread.
    const sparseHuge: number[] = [];
    sparseHuge[0] = 50;
    sparseHuge.length = 1_000_000_000;
    const start = performance.now();
    const bounded = computeMasonryLayout({
      containerWidth: 600,
      columns: 2,
      minColumnWidth: 200,
      columnGap: 10,
      rowGap: 10,
      packing: 'balanced',
      itemHeights: sparseHuge,
      rtl: false,
    });
    expect(performance.now() - start).to.be.lessThan(250);
    expect(bounded.items.length).to.equal(10_000);
    expect(bounded.items[0]!.height).to.equal(50);
  });
});
