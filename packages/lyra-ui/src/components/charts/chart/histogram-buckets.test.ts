import { expect } from '@open-wc/testing';
import type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';
import {
  binnedBuckets, distributionBuckets, histogramBinRange, histogramBinUpperInclusive, histogramSampleBucketIndex,
  invalidateHistogramBuckets, resolveDistributionBins, snapshotHistogramDistribution,
} from './histogram-buckets.js';

const LEFT_TO_RIGHT_ISOLATE = String.fromCharCode(0x2066);
const POP_DIRECTIONAL_ISOLATE = String.fromCharCode(0x2069);

function distribution(): LyraHistogramDistribution {
  return {
    revision: 'r', counts: { sourceCount: 10, validCount: 8, invalidCount: 2 },
    domain: { min: -1, max: 3 }, edges: [0, 1, 2], binCounts: [2, 3], belowCount: 1, aboveCount: 2,
  };
}

/** The plain object `binnedBuckets` reads from a histogram host. */
function host(source: unknown) {
  return { distribution: source as LyraHistogramDistribution | null, bins: 5, values: [] as number[], effectiveLocale: 'en' };
}

describe('histogram distribution admission', () => {
  it('copies an exact distribution into a frozen snapshot', () => {
    const snapshot = snapshotHistogramDistribution(distribution());
    expect(snapshot.binCounts).to.deep.equal([2, 3]);
    expect(snapshot.edges).to.deep.equal([0, 1, 2]);
    expect([snapshot.belowCount, snapshot.aboveCount]).to.deep.equal([1, 2]);
    expect(Object.isFrozen(snapshot) && Object.isFrozen(snapshot.edges) && Object.isFrozen(snapshot.binCounts)).to.equal(true);
  });

  it('rejects a distribution or nested record that is not an object', () => {
    expect(() => snapshotHistogramDistribution(null)).to.throw(TypeError, 'Invalid distribution');
    expect(() => snapshotHistogramDistribution(7)).to.throw(TypeError, 'Invalid distribution');
    expect(() => snapshotHistogramDistribution({ ...distribution(), counts: 5 })).to.throw(TypeError, 'Invalid distribution');
    expect(() => snapshotHistogramDistribution({ ...distribution(), domain: 'wide' })).to.throw(TypeError, 'Invalid distribution');
  });

  it('admits an all-invalid distribution only with a null domain', () => {
    const empty = {
      revision: 'r', counts: { sourceCount: 2, validCount: 0, invalidCount: 2 },
      edges: [], binCounts: [], belowCount: 0, aboveCount: 0,
    };
    expect(snapshotHistogramDistribution({ ...empty, domain: null }).domain).to.equal(null);
    expect(() => snapshotHistogramDistribution({ ...empty, domain: { min: 0, max: 1 } })).to.throw(TypeError, 'Invalid empty domain');
  });

  it('rejects edges or counts that are not arrays', () => {
    expect(() => snapshotHistogramDistribution({ ...distribution(), edges: 'abc' })).to.throw(TypeError, 'Invalid bins');
    expect(() => snapshotHistogramDistribution({ ...distribution(), binCounts: 'abc' })).to.throw(TypeError, 'Invalid bins');
  });

  it('rejects bin counts that exceed the valid observations and outliers that contradict the domain', () => {
    expect(() => snapshotHistogramDistribution({ ...distribution(), binCounts: [9, 1] })).to.throw(TypeError, 'Invalid bin count');
    // The domain says nothing exceeds the last edge although two observations are counted above it.
    expect(() => snapshotHistogramDistribution({ ...distribution(), domain: { min: -1, max: 2 } })).to.throw(TypeError, 'Invalid outlier domain');
    // The domain says nothing sits below the first edge although one observation is counted there.
    expect(() => snapshotHistogramDistribution({ ...distribution(), domain: { min: 0, max: 3 } })).to.throw(TypeError, 'Invalid outlier domain');
  });
});

describe('histogram distribution labels', () => {
  it('labels every explicit bin with an isolated range and the exact count', () => {
    const buckets = distributionBuckets(snapshotHistogramDistribution(distribution()), 'en');
    expect(buckets.map(bucket => bucket.count)).to.deep.equal([2, 3]);
    expect(buckets.every(bucket => bucket.label.startsWith(LEFT_TO_RIGHT_ISOLATE) && bucket.label.endsWith(POP_DIRECTIONAL_ISOLATE))).to.equal(true);
    expect(buckets[0]!.label).to.contain('0');
    expect(buckets[1]!.label).to.contain('2');
  });

  it('joins the range endpoints itself when the engine has no range formatter', () => {
    const prototype = Intl.NumberFormat.prototype as { formatRange?: unknown };
    const original = Object.getOwnPropertyDescriptor(prototype, 'formatRange');
    try {
      Reflect.deleteProperty(prototype, 'formatRange');
      const labels = distributionBuckets(snapshotHistogramDistribution(distribution()), 'en').map(bucket => bucket.label);
      expect(labels).to.deep.equal([
        `${LEFT_TO_RIGHT_ISOLATE}0\u20131${POP_DIRECTIONAL_ISOLATE}`,
        `${LEFT_TO_RIGHT_ISOLATE}1\u20132${POP_DIRECTIONAL_ISOLATE}`,
      ]);
    } finally {
      if (original) Object.defineProperty(prototype, 'formatRange', original);
    }
  });
});

describe('histogram distribution buckets for a host', () => {
  it('reuses the buckets of an unchanged distribution until it is explicitly refreshed', () => {
    const source = host(distribution());
    const first = binnedBuckets(source);
    expect(first.map(bucket => bucket.count)).to.deep.equal([2, 3]);
    expect(binnedBuckets(source) === first).to.equal(true);
    invalidateHistogramBuckets(source);
    const refreshed = binnedBuckets(source);
    expect(refreshed === first).to.equal(false);
    expect(refreshed.map(bucket => bucket.count)).to.deep.equal([2, 3]);
  });

  it('yields no buckets for a distribution that fails admission and recovers once it is replaced', () => {
    const source = host(7);
    expect(binnedBuckets(source)).to.deep.equal([]);
    source.distribution = distribution();
    expect(binnedBuckets(source).map(bucket => bucket.count)).to.deep.equal([2, 3]);
  });
});

describe('histogram bin boundaries and tail bins', () => {
  it('rejects a revoked array and a NaN edge', () => {
    const revoked = Proxy.revocable([0, 1], {});
    revoked.revoke();
    expect(binnedBuckets({ ...host(null), values: revoked.proxy }).every(bucket => bucket.count === 0)).to.equal(true);
    expect(() => snapshotHistogramDistribution({ ...distribution(), edges: [0, Number.NaN, 2] })).to.throw(TypeError, 'Invalid edge');
  });

  it('adds a tail bin only on a side with a finite outer edge', () => {
    const open = (edges: number[]) => resolveDistributionBins({ ...distribution(), edges }, true);
    expect(open([-Infinity, 0, 1]).edges).to.deep.equal([-Infinity, 0, 1, Infinity]);
    expect(open([0, 1, Infinity]).edges).to.deep.equal([-Infinity, 0, 1, Infinity]);
    expect(open([-Infinity, 0, 1]).counts).to.deep.equal([2, 3, 2]);
    expect(open([0, 1, Infinity]).counts).to.deep.equal([1, 2, 3]);
    expect(open([0, 1, Infinity]).upperInclusive).to.deep.equal([false, false, false]);
    expect(open([-Infinity, 0, 1]).upperInclusive).to.deep.equal([false, true, false]);
    // With no finite span to size the precision from, each open bin formats its own finite bound.
    const unbounded = distributionBuckets({ ...distribution(), edges: [-Infinity, 0.25, Infinity] }, 'en');
    expect(unbounded.map(bucket => bucket.label.slice(1, -1))).to.deep.equal(['< 0.25', '≥ 0.25']);
  });

  it('reports ranges, closure and sample placement for distributions and explicit edges', () => {
    const prepared = host(distribution());
    expect(histogramBinRange(prepared, 1)).to.deep.equal([1, 2]);
    expect(histogramBinRange(prepared, 2)).to.equal(undefined);
    expect(histogramBinUpperInclusive(prepared, 1)).to.equal(true);
    expect(histogramBinUpperInclusive(prepared, -1)).to.equal(false);
    expect(histogramSampleBucketIndex(prepared, 1)).to.equal(-1);

    const explicit = { ...host(null), values: [0, 1, 2], binEdges: [0, 1, 2], withTailBins: false };
    expect([-1, 0, 1, 2, 3, Number.NaN].map(value => histogramSampleBucketIndex(explicit, value)))
      .to.deep.equal([-1, 0, 1, 1, -1, -1]);
    const tailed = { ...explicit, withTailBins: true };
    expect([-1, 0, 3].map(value => histogramSampleBucketIndex(tailed, value))).to.deep.equal([0, 1, 3]);
    expect([0, 3, 9].map(index => histogramBinUpperInclusive(tailed, index))).to.deep.equal([false, false, false]);
  });
});
