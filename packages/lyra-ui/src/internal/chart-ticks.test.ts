import { expect } from '@open-wc/testing';
import { boundedTicks, niceStep } from './chart-ticks.js';

describe('chart-ticks', () => {
  it('picks 1/2/5 steps across decades', () => {
    expect(niceStep(10, 5)).to.equal(2);
    expect(niceStep(1000, 5)).to.equal(200);
    expect(niceStep(0.1, 5)).to.be.closeTo(0.02, 1e-12);
    expect(niceStep(100, 5)).to.equal(20);
  });
  it('returns 1 for degenerate ranges', () => {
    for (const r of [0, -5, NaN, Infinity]) expect(niceStep(r, 5)).to.equal(1);
  });
  it('produces ascending aligned ticks', () => {
    expect(boundedTicks(0, 100, 25)).to.deep.equal([0, 25, 50, 75, 100]);
    expect(boundedTicks(3, 47, 10)).to.deep.equal([10, 20, 30, 40, 50]);
  });
  it('accepts descending endpoints', () => {
    expect(boundedTicks(100, 0, 50)).to.deep.equal([0, 50, 100]);
  });
  it('is bounded and degenerate-safe', () => {
    expect(boundedTicks(0, 1e9, 1).length).to.be.at.most(64);
    expect(boundedTicks(0, 1e9, 1, 5).length).to.equal(5);
    expect(boundedTicks(5, 5, 1)).to.deep.equal([5]);
    expect(boundedTicks(0, 10, 0)).to.deep.equal([0, 10]);
    expect(boundedTicks(0, Number.MAX_VALUE, Number.MAX_VALUE / 4).length).to.be.at.most(64);
    expect(boundedTicks(NaN, 1, 1)).to.deep.equal([]);
  });
  it('never returns -0 from boundedTicks', () => {
    for (const ticks of [
      boundedTicks(-1, 1, 0.3),
      boundedTicks(-0.5, 0.5, 1),
      boundedTicks(-0, 10, 0),
      boundedTicks(-0, -0, 1),
    ]) {
      expect(ticks.some((tick) => Object.is(tick, -0))).to.equal(false);
    }
  });
  it('falls back cleanly in niceStep when multiplication overflows or underflows', () => {
    for (const [range, target] of [
      [Number.MAX_VALUE, 1],
      [1.5e308, 1],
      [Number.MIN_VALUE, 1],
      [Number.MIN_VALUE, 10],
      [1e-323, 1],
      [1e-320, 1e10],
    ] as const) {
      const step = niceStep(range, target);
      expect(Number.isFinite(step) && step > 0, `niceStep(${range}, ${target}) = ${step}`).to.equal(true);
    }
  });
});

it('uses one interval and the default tick cap when the requested counts are not finite', () => {
  expect(niceStep(10, Number.NaN)).to.equal(10);
  expect(boundedTicks(0, 3, 1, Number.NaN)).to.deep.equal([0, 1, 2, 3]);
});

it('keeps a finite step when the next nice step would overflow', () => {
  // Engines differ in the last digits of a power this large.
  expect(niceStep(1.7e308, 1) / 1e308).to.be.closeTo(1, 1e-12);
});
