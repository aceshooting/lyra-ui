import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { domainFraction, logarithmicTicks, logDomainFraction, niceDomain } from './lite-chart-scale.js';
import '../../lr-lite-chart.js';

it('preserves the order of distinct finite values across narrow and wide scientific domains', async () => {
  const element = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" without-zero-baseline
    style="inline-size:500px;block-size:240px" .labels=${['First', 'Middle', 'Last']}
    .datasets=${[{ label: 'Values', data: [1, 2, 3] }]}></lr-lite-chart>`);
  const positions = () => [...element.shadowRoot!.querySelectorAll('[part="point"]')]
    .map(point => Number(point.getAttribute('cy')));
  await waitUntil(() => {
    const ys = positions();
    return ys.length === 3 && ys[0]! > ys[2]!;
  }, 'the initial chart must have a measured plot');

  await fc.assert(fc.asyncProperty(
    fc.integer({ min: -280, max: 280 }),
    fc.constantFrom(Number.EPSILON, 4 * Number.EPSILON, 1e-10, 0.01, 1, 10),
    fc.constantFrom('linear', 'logarithmic'),
    fc.boolean(),
    async (exponent, increment, scale, negative) => {
      const base = 10 ** exponent;
      const values = [base, base * (1 + increment), base * (1 + 2 * increment)];
      if (scale === 'linear' && negative) values.reverse().forEach((value, index) => { values[index] = -value; });
      expect(values[0]).to.be.lessThan(values[1]!);
      expect(values[1]).to.be.lessThan(values[2]!);
      element.scaleType = scale;
      element.datasets = [{ label: 'Values', data: values }];
      await element.updateComplete;
      const ys = positions();
      expect(ys.length).to.equal(3);
      expect(ys.every(Number.isFinite)).to.equal(true);
      expect(ys[0]).to.be.greaterThan(ys[1]!);
      expect(ys[1]).to.be.greaterThan(ys[2]!);
    },
  ), propertyRuns());
});

it('degrades to finite positions and ticks for unusable or subnormal domains', () => {
  expect(logDomainFraction(5, 0, 10)).to.equal(0.5);
  expect(logDomainFraction(5, Number.NaN, 10)).to.equal(0);
  expect(domainFraction(Number.NaN, 0, 0)).to.equal(0);
  expect(domainFraction(Number.NaN, -Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(0);
  const least = Number.MIN_VALUE;
  for (const { lo, hi, ticks } of [niceDomain(0, least, false, 4), niceDomain(-Number.MAX_VALUE, Number.MAX_VALUE, false, 4)]) {
    expect(ticks.length).to.be.greaterThan(1);
    expect(ticks.every(tick => Number.isFinite(tick) && tick >= lo && tick <= hi)).to.equal(true);
  }
  expect(logarithmicTicks(least, 2 * least, 4)).to.deep.equal([least, 2 * least]);
  expect(logarithmicTicks(1e300, 1e300 * (1 + Number.EPSILON), 4) === undefined).to.equal(true);
});
