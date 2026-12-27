import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { KeyedLegendVisibility } from './chart-keyed-visibility.js';
import { MAX_CHART_INPUT_ENTRIES } from './chart-input-projection.js';

it('projects only present hidden identities after reordering and keeps absent ones on a toggle', async () => {
  const identity = fc.oneof(fc.integer({ min: 0, max: 16 }), fc.string({ maxLength: 4 }));
  await fc.assert(fc.property(fc.uniqueArray(identity, { minLength: 1 }), fc.array(identity), (keys, hidden) => {
    const visibility = new KeyedLegendVisibility();
    const source = [...keys].reverse();
    const view = visibility.resolve(source, hidden, source.length)!;
    expect(view.indexes).to.deep.equal(source.flatMap((key, index) => hidden.includes(key) ? [index] : []));
    const key = source[0]!;
    const expected = new Set(hidden);
    const wasHidden = expected.has(key);
    if (wasHidden) expected.delete(key);
    else expected.add(key);
    expect(view.toggle(0, wasHidden)).to.deep.equal({ key, hidden: [...expected] });
  }), propertyRuns());
});

it('retires an absent preference at capacity and keeps every other hidden current identity', () => {
  const hidden = Array.from({ length: MAX_CHART_INPUT_ENTRIES }, (_, index) => index);
  const keys = [0, MAX_CHART_INPUT_ENTRIES];
  const view = new KeyedLegendVisibility().resolve(keys, hidden, keys.length)!;
  const next = view.toggle(1, false);
  expect(next.hidden.length).to.equal(MAX_CHART_INPUT_ENTRIES);
  expect(next.hidden).to.include(0);
  expect(next.hidden).not.to.include(1);
  expect(next.hidden.at(-1)).to.equal(MAX_CHART_INPUT_ENTRIES);
});
