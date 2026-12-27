import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { scatterColorDomain, scatterColorPosition, scatterColorSteps } from './scatter-color-scale.js';

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });
const anyNumber = fc.oneof(finite, fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY));

it('resolves an ordered domain whose midpoint stays inside it', async () => {
  await fc.assert(fc.property(fc.array(anyNumber, { maxLength: 40 }), fc.option(anyNumber), fc.option(anyNumber), fc.option(anyNumber),
    (values, min, max, midpoint) => {
      const domain = scatterColorDomain(values, min, max, midpoint);
      const finiteValues = values.filter(Number.isFinite);
      const hasBound = finiteValues.length > 0 || Number.isFinite(min ?? Number.NaN) || Number.isFinite(max ?? Number.NaN);
      expect(domain === undefined).to.equal(!hasBound);
      if (!domain) return;
      expect(domain.min).to.be.at.most(domain.max);
      expect(domain.midpoint).to.be.within(domain.min, domain.max);
    }), propertyRuns());
});

it('maps every value into 0..1, monotonically, with the midpoint on the neutral stop', async () => {
  await fc.assert(fc.property(finite, finite, finite, anyNumber, anyNumber, fc.constantFrom('sequential', 'diverging') as fc.Arbitrary<'sequential' | 'diverging'>,
    (a, b, mid, first, second, scale) => {
      const domain = scatterColorDomain([a, b], null, null, mid)!;
      const low = scatterColorPosition(Math.min(first, second), domain, scale);
      const high = scatterColorPosition(Math.max(first, second), domain, scale);
      expect(low).to.be.within(0, 1);
      expect(high).to.be.within(0, 1);
      if (Number.isFinite(first) && Number.isFinite(second)) expect(low).to.be.at.most(high);
      if (scale === 'diverging' && domain.max > domain.min) expect(scatterColorPosition(domain.midpoint, domain, scale)).to.equal(0.5);
    }), propertyRuns());
});

it('snaps quantised positions onto evenly spaced class centres', async () => {
  await fc.assert(fc.property(finite, fc.integer({ min: -4, max: 64 }), (value, steps) => {
    const classes = scatterColorSteps(steps);
    expect(classes === 0 || (classes >= 2 && classes <= 32)).to.equal(true);
    const domain = scatterColorDomain([0, 100], null, null, null)!;
    const position = scatterColorPosition(value, domain, 'sequential', steps);
    if (classes) expect(Number.isInteger(Math.round(position * (classes - 1) * 1e9) / 1e9)).to.equal(true);
  }), propertyRuns());
});

it('treats a non-finite class count as continuous and a single-value domain as its centre', () => {
  expect(scatterColorSteps(Number.NaN)).to.equal(0);
  expect(scatterColorSteps(Number.POSITIVE_INFINITY)).to.equal(0);
  const flat = scatterColorDomain([7, 7], null, null, null)!;
  expect(scatterColorPosition(7, flat, 'sequential')).to.equal(0.5);
  expect(scatterColorPosition(7, flat, 'diverging')).to.equal(0.5);
});
