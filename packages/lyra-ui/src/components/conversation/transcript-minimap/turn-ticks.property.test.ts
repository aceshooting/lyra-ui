import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { firstTurnOf, tickCount, tickOfTurn, turnsInView } from './turn-ticks.js';

describe('transcript minimap: ticks and turns', () => {
  it('gives every turn exactly one tick, in order', async () => {
    await fc.assert(fc.property(fc.integer({ min: 1, max: 20_000 }), fc.integer({ min: 0, max: 5000 }), fc.nat(), (turns, height, seed) => {
      const ticks = tickCount(turns, height);
      expect(ticks).to.equal(Math.min(turns, 500, Math.floor(height / 8)));
      if (ticks === 0) return;
      const turn = seed % turns;
      const tick = tickOfTurn(turn, ticks, turns);
      expect(firstTurnOf(tick, ticks, turns)).to.be.at.most(turn);
      expect(firstTurnOf(tick + 1, ticks, turns)).to.be.greaterThan(turn);
      expect(firstTurnOf(ticks, ticks, turns)).to.equal(turns);
    }), propertyRuns());
  });

  it('finds the same turns in view as a look at every turn', async () => {
    const rowsOf = fc.array(fc.integer({ min: 0, max: 60 }), { maxLength: 20 }).map(rows => [...rows].sort((a, b) => a - b));
    await fc.assert(fc.property(rowsOf, fc.nat(60), fc.nat(10), (rows, start, length) => {
      const end = start + length;
      const last = rows.reduce((found, row, turn) => row <= end ? turn : found, -1);
      const first = rows.reduce((found, row, turn) => row <= start ? turn : found, 0);
      expect(turnsInView(rows, start, end)).to.deep.equal(last < 0 ? null : { first, last });
    }), propertyRuns());
  });
});
