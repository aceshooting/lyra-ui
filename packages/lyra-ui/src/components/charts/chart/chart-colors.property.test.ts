import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { createSeriesColorScale } from './chart-colors.js';

it('folds exactly the unranked keys and keeps their color stable after grouping', async () => {
  const key = fc.oneof(fc.string(), fc.constantFrom('__other__', '__other__1', '__proto__', ''));
  await fc.assert(fc.property(fc.array(key), fc.integer({ min: 0, max: 12 }), key, (order, maxNamed, extra) => {
    const scale = createSeriesColorScale(order, { maxNamed, otherColor: 'silver' });
    const named = [...new Set(order)].slice(0, maxNamed);
    expect(named).not.to.include(scale.otherKey);
    for (const item of [...order, extra]) {
      const rank = named.indexOf(item);
      const folded = scale.fold(item);
      expect(folded).to.equal(rank < 0 ? scale.otherKey : item);
      expect(scale.fold(folded)).to.equal(folded);
      expect(scale.colorOf(folded)).to.equal(rank < 0 ? 'silver' : `var(--lr-color-chart-${rank % 8 + 1})`);
    }
  }), propertyRuns());
});

it('uses the seven named colors and the muted remainder when the requested rank limit is omitted or nonfinite', () => {
  const keys = Array.from({ length: 9 }, (_, index) => String(index));
  for (const options of [undefined, { maxNamed: Number.NaN }, { maxNamed: Infinity }]) {
    const scale = createSeriesColorScale(keys, options);
    expect(scale.fold('6')).to.equal('6');
    expect(scale.fold('7')).to.equal(scale.otherKey);
    expect(scale.colorOf('7')).to.equal('var(--lr-color-text-quiet)');
  }
});
