import { expect } from '@open-wc/testing';
import { domainFraction, logDomainFraction, logarithmicTicks, niceDomain } from './lite-chart-scale.js';
import { overridesSharedInputLimit } from './lite-chart-inputs.js';

const least = Number.MIN_VALUE;

it('keeps finite, ordered ticks where no readable step is representable', () => {
  const linear = niceDomain(0, least, false, 4);
  expect([linear.lo, linear.hi]).to.deep.equal([0, least]);
  for (const ticks of [linear.ticks, logarithmicTicks(least, 2 * least, 4)!]) {
    expect(ticks.length).to.be.greaterThan(1);
    expect(ticks.every((tick, index) => Number.isFinite(tick) && (index === 0 || tick > ticks[index - 1]!))).to.equal(true);
  }
});

it('places a value that has no position at the start of its axis', () => {
  expect(logDomainFraction(Number.NaN, 1, 10)).to.equal(0);
  expect(logDomainFraction(1000, 1, 10)).to.equal(1);
  expect(domainFraction(5, 0, 10)).to.equal(0.5);
});

it('uses the built-in limit message where no application translated either text', () => {
  expect(overridesSharedInputLimit({}, 'x-none', 'chartInputLimit')).to.equal(false);
  expect(overridesSharedInputLimit({ chartInputLimit: 'Too many' }, 'x-none', 'liteChartInputLimit')).to.equal(true);
  expect(overridesSharedInputLimit({ liteChartInputLimit: 'Mine' }, 'x-none', 'liteChartInputLimit')).to.equal(false);
});
