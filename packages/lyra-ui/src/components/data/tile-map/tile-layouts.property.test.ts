import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { customPosition, TILE_MAP_LAYOUTS, tileMapFraction, tileMapStateName } from './tile-layouts.js';

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });

it('maps finite regional values monotonically across the scale, including opposite extremes', async () => {
  await fc.assert(fc.property(fc.tuple(finite, finite, finite, finite), values => {
    const [min, a, b, max] = values.sort((left, right) => left - right);
    const low = tileMapFraction(a, min, max);
    const high = tileMapFraction(b, min, max);
    expect(low).to.be.within(0, 1);
    expect(high).to.be.within(low, 1);
    expect(tileMapFraction(min, min, max)).to.equal(min === max ? 0.5 : 0);
    expect(tileMapFraction(max, min, max)).to.equal(min === max ? 0.5 : 1);
  }), propertyRuns());
  expect(tileMapFraction(0, -Number.MAX_VALUE, Number.MAX_VALUE)).to.equal(0.5);
});

it('preserves bounded integer coordinates and drops malformed or out-of-range positions', async () => {
  const part = fc.oneof(fc.integer({ min: -8, max: 72 }), finite, fc.string(), fc.constant(null));
  await fc.assert(fc.property(part, part, (column, row) => {
    const valid = [column, row].every(value => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 63);
    expect(customPosition({ R: [column, row] }, 'R')).to.deep.equal(valid ? [column, row] : undefined);
  }), propertyRuns());
});

it('gives every built-in region a distinct square inside the public coordinate bounds', () => {
  for (const layout of Object.values(TILE_MAP_LAYOUTS)) {
    const occupied = new Set<number>();
    for (const [x, y] of layout.values()) {
      expect(x).to.be.within(0, 63);
      expect(y).to.be.within(0, 63);
      occupied.add(y * 64 + x);
    }
    expect(occupied.size).to.equal(layout.size);
  }
  expect(TILE_MAP_LAYOUTS['us-states'].size).to.equal(51);
});

it('names a state by its code and falls back to an unknown code', () => {
  expect([tileMapStateName('CA'), tileMapStateName('ZZ')]).to.deep.equal(['California', 'ZZ']);
});
