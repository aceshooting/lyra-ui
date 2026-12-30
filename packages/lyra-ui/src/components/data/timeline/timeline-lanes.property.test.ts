import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { stackLanes } from './timeline-cluster.js';

const THRESHOLD = 0.015;

/** The rule itself: the lowest lane whose last occupant is far enough away, item by item. */
function plainLanes(offsets: readonly number[]): number[] {
  const tails: number[] = [];
  const lanes = new Array<number>(offsets.length).fill(0);
  for (const index of offsets.map((_, at) => at).sort((a, b) => offsets[a]! - offsets[b]!)) {
    const open = tails.findIndex((tail) => offsets[index]! - tail >= THRESHOLD);
    const lane = open < 0 ? tails.length : open;
    tails[lane] = offsets[index]!;
    lanes[index] = lane;
  }
  return lanes;
}

describe('timeline lanes', () => {
  it('give every offset the lowest open lane, also at ties and around the threshold', async () => {
    const near = fc.integer({ min: 0, max: 40 }).chain((step) =>
      fc.constantFrom(-Number.EPSILON, 0, Number.EPSILON).map((off) => Math.max(0, step * (THRESHOLD / 3) + off)));
    const offset = fc.oneof(near, fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom(0, 1));
    await fc.assert(fc.property(fc.array(offset, { maxLength: 80 }), (offsets) => {
      expect(stackLanes(offsets, THRESHOLD)).to.deep.equal(plainLanes(offsets));
    }), propertyRuns());
  });

  it('reuses lanes from the first when the later ones are still taken', () => {
    expect(stackLanes([0, 0.01, 0.015, 0.024, 0.025], THRESHOLD)).to.deep.equal([0, 1, 0, 2, 1]);
    expect(stackLanes([], THRESHOLD)).to.deep.equal([]);
  });
});
