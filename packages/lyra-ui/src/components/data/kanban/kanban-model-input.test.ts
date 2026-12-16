import { expect } from '@open-wc/testing';
import { applyKanbanMove, buildKanbanModel, cellKey, columnCount, previewCells, type LyraKanbanCard } from './kanban-model.js';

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
