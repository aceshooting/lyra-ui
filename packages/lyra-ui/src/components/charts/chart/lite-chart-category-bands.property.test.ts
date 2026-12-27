import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { categoryBandLabelX, resolveCategoryBands, resolveMissingCategories } from './lite-chart-category-bands.js';

it('resolves inclusive key and index ranges against the displayed source rows', async () => {
  const key = fc.integer({ min: 0, max: 40 });
  await fc.assert(fc.property(fc.uniqueArray(key), key, key, (rows, start, end) => {
    const sample = [...rows].sort((a, b) => a - b);
    const keys = Array.from({ length: 41 }, (_, index) => String(index));
    const band = { start: keys[start]!, end, label: 'Season' };
    const inside = sample.filter(index => start <= index && index <= end);
    expect(resolveCategoryBands([band], keys, keys.length, sample)).to.deep.equal(
      inside.length ? [{ band, start: inside[0], end: inside.at(-1) }] : [],
    );
  }), propertyRuns());
});

it('retains only declared eligible categories in the displayed sample and uses the first matching key', async () => {
  const key = fc.integer({ min: 0, max: 19 });
  await fc.assert(fc.property(fc.array(key), fc.array(key), fc.uniqueArray(key), (labels, declarations, sample) => {
    const keys = labels.map(String);
    const missing = declarations.map((index, position) => position % 2 ? index : String(index));
    const expected = sample.filter(index => index % 3 === 0 && missing.some(input =>
      typeof input === 'number' ? input === index : keys.indexOf(input) === index));
    expect([...resolveMissingCategories(missing, keys, sample, index => index % 3 === 0)]).to.deep.equal(expected);
  }), propertyRuns());
});

it('shifts a fitted label only as far as needed to keep it within the plot', async () => {
  const coordinate = fc.integer({ min: 0, max: 2000 });
  await fc.assert(fc.property(coordinate, coordinate, coordinate, coordinate, (left, span, offset, length) => {
    const width = Math.min(span, length);
    const right = left + span;
    const center = left + Math.min(offset, span);
    const shifted = categoryBandLabelX(center, left, right, width);
    expect(shifted - width / 2).to.be.at.least(left);
    expect(shifted + width / 2).to.be.at.most(right);
    if (center !== shifted) {
      expect(Math.min(shifted - width / 2 - left, right - shifted - width / 2)).to.equal(0);
    }
  }), propertyRuns());
});
