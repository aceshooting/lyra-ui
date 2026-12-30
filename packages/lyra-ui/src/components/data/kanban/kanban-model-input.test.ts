import { expect } from '@open-wc/testing';
import { applyKanbanMove, buildKanbanModel, cardLabel, cellKey, columnCount, previewCells, type LyraKanbanCard } from './kanban-model.js';

const columns = [{ id: 'todo', label: 'To do', limit: 3 }, { id: 'done', label: 'Done' }];
const cards = [{ id: 'a', column: 'todo', label: 'A' }, { id: 'b', column: 'done', label: 'B' }] as LyraKanbanCard[];
const to = { column: 'done', lane: null, index: 0 };

describe('kanban model input edges', () => {
  it('reads an unreadable column limit as no limit', () => {
    const hostile = Object.defineProperty({ id: 'todo', label: 'To do' }, 'limit', { get() { throw new Error('denied'); } });
    expect(buildKanbanModel([hostile, columns[1]], [], cards).columns.map((column) => column.limit)).to.deep.equal([null, null]);
  });

  it('changes nothing for an unknown card', () => {
    const model = buildKanbanModel(columns, [], cards);
    expect(previewCells(model, 'missing', to) === model.cells).to.equal(true);
    expect(previewCells(model, 'a', { ...to, column: 'missing' }) === model.cells).to.equal(true);
    const result = applyKanbanMove(cards, model, 'missing', to);
    expect(result).to.deep.equal(cards);
    expect(result === cards).to.equal(false);
  });

  it('appends a card moved to a column the board does not have, and counts no cards there', () => {
    const model = buildKanbanModel(columns, [], cards);
    const result = applyKanbanMove(cards, model, 'a', { ...to, column: 'archive' }) as LyraKanbanCard[];
    expect(result.map((card) => [card.id, card.column])).to.deep.equal([['b', 'done'], ['a', 'archive']]);
    expect([columnCount(model, 'archive'), columnCount(model, 'todo')]).to.deep.equal([0, 1]);
  });

  it('appends when the neighbour it was placed beside is not in the given source', () => {
    const model = buildKanbanModel(columns, [], cards);
    const result = applyKanbanMove([cards[0]], model, 'a', to) as LyraKanbanCard[];
    expect(result.map((card) => [card.id, card.column])).to.deep.equal([['a', 'done']]);
    expect(model.cells.get(cellKey('done', null))!.map((card) => card.id)).to.deep.equal(['b']);
  });
});

it('keeps cells apart whose ids contain the key separator', () => {
  const pairs = [['a', 'b\u0000c'], ['a\u0000b', 'c']] as const;
  const model = buildKanbanModel(
    pairs.map(([id]) => ({ id, label: id })), pairs.map(([, id]) => ({ id, label: id })),
    pairs.map(([column, lane], index) => ({ id: `k${index}`, column, lane, label: 'Card' })),
  );
  expect(pairs.map(([column, lane]) => model.cells.get(cellKey(column, lane))!.map((card) => card.id))).to.deep.equal([['k0'], ['k1']]);
});

it('uses the id for every blank label and skips every blank id', () => {
  const blanks = ['', ' ', '\u00a0', '\u2003', '\u3000'];
  expect(blanks.map((label) => cardLabel({ id: 'a', column: 'todo', label }))).to.deep.equal(blanks.map(() => 'a'));
  expect(buildKanbanModel(blanks.map((id) => ({ id, label: 'Blank' })), [], []).columns.length).to.equal(0);
});

for (const [columnCount, laneCount, shown] of [[10_000, 10_000, 1], [100, 101, 100], [100, 100, 100], [10_000, 0, 1]] as const) {
  it(`admits ${shown} of ${laneCount} lanes beside ${columnCount} columns`, () => {
    const list = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `i${index}`, label: `Item ${index}` }));
    const model = buildKanbanModel(list(columnCount), list(laneCount), []);
    expect([model.lanes.length, model.cells.size, model.lanesTruncated])
      .to.deep.equal([shown, columnCount * shown, laneCount > shown]);
  });
}

it('keeps a card identified and labelled by class getters after a move', () => {
  class Card {
    get id() { return 'a'; }
    get label() { return 'Alpha'; }
    column = 'todo';
  }
  const source = [new Card()];
  const moved = applyKanbanMove(source, buildKanbanModel(columns, [], source), 'a', to);
  const placed = buildKanbanModel(columns, [], moved).placements.get('a');
  expect([placed?.column, placed?.card.label]).to.deep.equal(['done', 'Alpha']);
});
