import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { projectMapLayers } from './map-layers-control.js';

const row = fc.record({
  id: fc.integer({ min: 0, max: 30 }).map(value => 'choice-' + value),
  label: fc.string({ minLength: 1, maxLength: 15 }).map(value => 'Choice ' + value),
});

it('bounds layer choices and keeps the first visible label associated with an ID', async () => {
  await fc.assert(fc.property(fc.array(row, { minLength: 1, maxLength: 50 }), entries => {
    const basemaps = entries.map(({ id, label }) => ({ id: ' ' + id, label }));
    const first = new Map<string, string>();
    for (const { id, label } of entries.slice(0, 24)) {
      if (!first.has(id)) first.set(id, label.trim());
    }
    const result = projectMapLayers({ basemaps }, 'Layers', 'Basemap', false);
    expect(result?.basemaps.map(({ id, label }) => [id, label])).to.deep.equal([...first]);
  }), propertyRuns());
});

it('ignores accessor-backed input while retaining neighboring own-data choices', () => {
  let reads = 0;
  const result = projectMapLayers({
    get basemaps() { reads++; return []; },
    groups: [{ id: 'group', label: 'Groups', overlays: [
      { get id() { reads++; return 'ignored'; }, label: 'Ignored', visible: true },
      { id: 'roads', label: 'Roads', visible: true },
      { id: 'roads', label: 'Duplicate', visible: false },
    ] }],
  }, 'Layers', 'Basemap', true);
  expect(reads).to.equal(0);
  expect(result?.groups[0]?.overlays).to.deep.equal([{ disabled: false, id: 'roads', label: 'Roads', visible: true }]);
  expect(result?.disabled).to.equal(true);
});
