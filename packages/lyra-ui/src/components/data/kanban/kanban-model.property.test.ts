import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { applyKanbanMove, buildKanbanModel, cellKey, columnLimit, type LyraKanbanCard } from './kanban-model.js';

const columnIds = ['a', 'b', 'c'];
const laneIds = ['x', 'y'];

const board = fc.record({
  lanes: fc.boolean(),
  // Unique ids: a later duplicate is dropped at admission and is not a move participant.
  cards: fc.uniqueArray(fc.record({
    id: fc.constantFrom('1', '2', '3', '4', '5', '6', '7', '8'),
    column: fc.constantFrom(...columnIds, 'missing'),
    lane: fc.constantFrom(...laneIds, 'gone'),
    label: fc.string({ maxLength: 4 }),
  }), { maxLength: 8, selector: (card) => card.id }),
});

describe('kanban model', () => {
  it('moves exactly one card to the requested cell and index, keeping every other entry and order', async () => {
    await fc.assert(fc.property(board, fc.nat(20), fc.nat(20), fc.nat(20), fc.nat(20), (input, pick, column, lane, index) => {
      const columns = columnIds.map((id) => ({ id, label: id }));
      const lanes = input.lanes ? laneIds.map((id) => ({ id, label: id })) : [];
      const source = Object.freeze(input.cards.slice()) as readonly LyraKanbanCard[];
      const model = buildKanbanModel(columns, lanes, source);
      const ids = [...model.placements.keys()];
      if (ids.length === 0) return;
      const id = ids[pick % ids.length]!;
      const toLane = input.lanes ? laneIds[lane % laneIds.length]! : null;
      const toColumn = columnIds[column % columnIds.length]!;
      const from = model.placements.get(id)!;
      const targetSize = model.cells.get(cellKey(toColumn, toLane))!.filter((card) => card.id !== id).length;
      const to = { column: toColumn, lane: toLane, index: index % (targetSize + 1) };
      const result = applyKanbanMove(source, model, id, to) as LyraKanbanCard[];
      // The source array is never mutated, and its length is kept.
      expect(result.length).to.equal(source.length);
      // Every other entry keeps its identity and relative order.
      const kept = result.filter((entry) => source.includes(entry));
      expect(kept.length).to.equal(source.length - 1);
      expect(kept.every((entry, i) => entry === source.filter((card) => card !== from.card)[i])).to.equal(true);
      const after = buildKanbanModel(columns, lanes, result);
      const placed = after.placements.get(id)!;
      expect({ column: placed.column, lane: placed.lane, index: placed.index }).to.deep.equal(to);
      expect(after.placements.size).to.equal(model.placements.size);
    }), propertyRuns());
  });

  it('admits only whole, non-negative limits', async () => {
    await fc.assert(fc.property(fc.anything(), (value) => {
      const limit = columnLimit(value);
      expect(limit === null || (Number.isSafeInteger(limit) && limit >= 0)).to.equal(true);
    }), propertyRuns());
  });
});
