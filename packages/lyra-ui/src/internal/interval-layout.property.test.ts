import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { layoutOverlaps, packLanes, type TimeInterval } from './interval-layout.js';

const interval = fc.tuple(fc.integer({ min: 0, max: 1440 }), fc.integer({ min: 1, max: 600 }))
  .map(([start, length]): TimeInterval => ({ start, end: start + length }));
const intervals = fc.array(interval, { maxLength: 40 });
const overlaps = (a: TimeInterval, b: TimeInterval) => a.start < b.end && b.start < a.end;

/** Naive oracle: the largest number of intervals covering one point. */
function maxConcurrency(items: readonly TimeInterval[]): number {
  let best = 0;
  for (const point of items.map(item => item.start)) {
    best = Math.max(best, items.filter(item => item.start <= point && point < item.end).length);
  }
  return best;
}

describe('interval layout properties', () => {
  it('keeps every placement inside its cluster and overlapping intervals apart', async () => {
    await fc.assert(fc.property(intervals, (items) => {
      const placed = layoutOverlaps(items);
      expect(placed).to.have.length(items.length);
      placed.forEach((placement, index) => {
        expect(placement.span >= 1).to.equal(true);
        expect(placement.column + placement.span <= placement.columns).to.equal(true);
        placed.forEach((other, otherIndex) => {
          if (otherIndex === index || !overlaps(items[index]!, items[otherIndex]!)) return;
          const disjoint = placement.column + placement.span <= other.column || other.column + other.span <= placement.column;
          expect(disjoint, `${index} and ${otherIndex}`).to.equal(true);
          // Overlapping intervals share one cluster, so they share its width denominator.
          expect(placement.columns).to.equal(other.columns);
        });
      });
    }), propertyRuns());
  });

  it('widens every interval as far as no overlapping interval blocks it', async () => {
    await fc.assert(fc.property(intervals, (items) => {
      const placed = layoutOverlaps(items);
      placed.forEach((placement, index) => {
        const next = placement.column + placement.span;
        if (next >= placement.columns) return;
        const blocked = placed.some((other, otherIndex) => otherIndex !== index && other.column === next &&
          other.columns === placement.columns && overlaps(items[index]!, items[otherIndex]!));
        expect(blocked, `interval ${index} could widen into column ${next}`).to.equal(true);
      });
    }), propertyRuns());
  });

  it('uses exactly as many columns as the cluster’s peak concurrency', async () => {
    await fc.assert(fc.property(intervals, (items) => {
      const placed = layoutOverlaps(items);
      placed.forEach((placement, index) => {
        const cluster = items.filter((_, other) => placed[other]!.columns === placement.columns &&
          connected(items, index, other));
        expect(placement.columns).to.equal(maxConcurrency(cluster));
      });
    }), propertyRuns());
  });

  it('lays out a lone interval full width regardless of the others far away', async () => {
    await fc.assert(fc.property(intervals, interval, (items, lone) => {
      const shifted = { start: lone.start + 10_000, end: lone.end + 10_000 };
      const placed = layoutOverlaps([...items, shifted]);
      expect(placed[placed.length - 1]).to.deep.equal({ column: 0, span: 1, columns: 1 });
    }), propertyRuns());
  });

  it('packs lanes so that overlapping intervals never share one and the lane count is minimal', async () => {
    await fc.assert(fc.property(intervals, (items) => {
      const lanes = packLanes(items);
      items.forEach((item, index) => items.forEach((other, otherIndex) => {
        if (index !== otherIndex && overlaps(item, other)) expect(lanes[index]).not.to.equal(lanes[otherIndex]);
      }));
      const count = lanes.length ? Math.max(...lanes) + 1 : 0;
      expect(count).to.equal(maxConcurrency(items));
    }), propertyRuns());
  });
});

/** Whether two intervals belong to one transitively overlapping cluster. */
function connected(items: readonly TimeInterval[], a: number, b: number): boolean {
  const seen = new Set([a]);
  const queue = [a];
  while (queue.length) {
    const current = queue.shift()!;
    if (current === b) return true;
    items.forEach((item, index) => {
      if (!seen.has(index) && overlaps(item, items[current]!)) { seen.add(index); queue.push(index); }
    });
  }
  return false;
}

/** The same zero-length widening the implementation applies, so degenerate inputs compare. */
function naiveExtent(item: TimeInterval): TimeInterval {
  return item.end > item.start ? item : { start: item.start, end: item.start + Math.max(1e-9, Math.abs(item.start) * 1e-9) };
}

/**
 * Quadratic reference for `layoutOverlaps`: clusters are connected components of the overlap
 * graph, each interval in chronological order takes the first column holding no overlapping
 * cluster member, and widens column by column while no overlapping cluster member occupies the
 * next one. No sweep, no column-end bookkeeping and no binary search.
 */
function naiveLayout(input: readonly TimeInterval[]): { column: number; span: number; columns: number }[] {
  const items = input.map(naiveExtent);
  const cluster = items.map(() => -1);
  items.forEach((_, seed) => {
    if (cluster[seed] !== -1) return;
    cluster[seed] = seed;
    const stack = [seed];
    while (stack.length) {
      const current = stack.pop()!;
      items.forEach((item, other) => {
        if (cluster[other] === -1 && overlaps(item, items[current]!)) { cluster[other] = seed; stack.push(other); }
      });
    }
  });
  const order = items.map((_, index) => index).sort((a, b) =>
    items[a]!.start - items[b]!.start || items[b]!.end - items[a]!.end || a - b);
  const column = items.map(() => -1);
  for (const index of order) {
    const taken = (candidate: number) => items.some((other, otherIndex) => column[otherIndex] === candidate &&
      cluster[otherIndex] === cluster[index] && overlaps(other, items[index]!));
    let candidate = 0;
    while (taken(candidate)) candidate += 1;
    column[index] = candidate;
  }
  return items.map((item, index) => {
    const columns = Math.max(...items.map((_, other) => cluster[other] === cluster[index] ? column[other]! + 1 : 0));
    let span = 1;
    while (column[index]! + span < columns && !items.some((other, otherIndex) => otherIndex !== index &&
      cluster[otherIndex] === cluster[index] && column[otherIndex] === column[index]! + span && overlaps(other, item))) {
      span += 1;
    }
    return { column: column[index]!, span, columns };
  });
}

describe('interval layout oracle', () => {
  // Small coordinates force dense clusters, shared starts/ends and zero-length or reversed items.
  const dense = fc.array(fc.tuple(fc.integer({ min: 0, max: 40 }), fc.integer({ min: -2, max: 12 }))
    .map(([start, length]): TimeInterval => ({ start, end: start + length })), { maxLength: 60 });

  it('matches the quadratic reference column, span and columns for every interval', async () => {
    await fc.assert(fc.property(fc.oneof(intervals, dense), (items) => {
      expect(layoutOverlaps(items)).to.deep.equal(naiveLayout(items));
    }), propertyRuns());
  });
});

describe('interval layout examples', () => {
  it('packs equal starts without rechecking all previously occupied lanes', () => {
    let reads = 0;
    const run = Array.from({ length: 256 }, () => ({
      get start() { reads += 1; return 10; },
      end: 15,
    }));
    const items = [{ start: 0, end: 20 }, { start: 0, end: 10 }, ...run, { start: 20, end: 30 }];
    const expected = [0, 1, ...run.map((_, index) => index + 1), 0];
    expect(packLanes(items)).to.deep.equal(expected);
    expect(reads).to.be.lessThan(32 * run.length);
    reads = 0;
    expect(layoutOverlaps(items).map(item => item.column)).to.deep.equal(expected);
    expect(reads).to.be.lessThan(32 * run.length);
  });

  it('places three mutually overlapping intervals in three columns and reuses a freed column', () => {
    const placed = layoutOverlaps([
      { start: 540, end: 600 },
      { start: 540, end: 660 },
      { start: 570, end: 630 },
      { start: 615, end: 645 },
    ]);
    expect(placed).to.deep.equal([
      { column: 1, span: 1, columns: 3 },
      { column: 0, span: 1, columns: 3 },
      { column: 2, span: 1, columns: 3 },
      { column: 1, span: 1, columns: 3 },
    ]);
  });

  it('reuses a freed column and widens into a following column nobody overlapping uses', () => {
    const placed = layoutOverlaps([
      { start: 0, end: 120 },
      { start: 0, end: 30 },
      { start: 60, end: 90 },
    ]);
    expect(placed[2]).to.deep.equal({ column: 1, span: 1, columns: 2 });
    const wide = layoutOverlaps([{ start: 0, end: 30 }, { start: 0, end: 60 }, { start: 10, end: 20 }, { start: 40, end: 50 }]);
    expect(wide[3]).to.deep.equal({ column: 1, span: 2, columns: 3 });
  });

  it('lays out a large overlapping cluster accurately without cubic blowup', () => {
    const cluster: TimeInterval[] = [
      // One long anchor plus 400 staggered intervals and a late short tail forming one cluster.
      { start: 0, end: 1000 },
      ...Array.from({ length: 400 }, (_, index) => ({ start: index * 2, end: index * 2 + 100 })),
      { start: 910, end: 990 },
    ];
    const placed = layoutOverlaps(cluster);
    expect(placed).to.have.length(cluster.length);
    const cols = placed[0]!.columns;
    expect(cols).to.equal(maxConcurrency(cluster));
    expect(placed.every(entry => entry.columns === cols && entry.span >= 1 && entry.column + entry.span <= cols)).to.equal(true);
    // The final short tail after earlier columns drain widens across all remaining freed columns.
    expect(placed[placed.length - 1]!.span).to.equal(cols - 1);
  });
});
