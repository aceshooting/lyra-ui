import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { resolveCategoryBands } from './lite-chart-category-bands.js';

it('resolves inclusive key and index ranges against the displayed source rows', () => {
  const key = fc.integer({ min: 0, max: 40 });
  fc.assert(fc.property(fc.uniqueArray(key), key, key, (rows, start, end) => {
    const sample = [...rows].sort((a, b) => a - b);
    const keys = Array.from({ length: 41 }, (_, index) => String(index));
    const band = { start: keys[start]!, end, label: 'Season' };
    const inside = sample.filter(index => start <= index && index <= end);
    expect(resolveCategoryBands([band], keys, keys.length, sample)).to.deep.equal(
      inside.length ? [{ band, start: inside[0], end: inside.at(-1) }] : [],
    );
  }), propertyRuns());
});
