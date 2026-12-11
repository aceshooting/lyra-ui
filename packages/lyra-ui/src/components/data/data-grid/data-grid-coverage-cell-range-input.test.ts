import { expect, html, waitUntil } from '@open-wc/testing';
import { dataGrid } from '../../../../test/data-grid.js';
import type { DataGridCellRange } from './data-grid-types.js';

interface Row { id: number; name: string }

const rows: Row[] = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Grace' }];
const columns = [{ field: 'name', label: 'Name' }];

const hostileRange = (value: unknown): DataGridCellRange => value as DataGridCellRange;

describe('data-grid caller cell ranges and editing methods', () => {
  it('snapshots a numeric-keyed cell range and rejects malformed or throwing ends', async () => {
    const grid = await dataGrid<Row>(html`<lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>`);
    const caller = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'name' } };
    grid.cellRange = caller;
    expect(grid.cellRange).to.deep.equal(caller);
    expect(Object.isFrozen(grid.cellRange)).to.equal(true);
    expect(Object.isFrozen(grid.cellRange?.anchor)).to.equal(true);
    caller.anchor.rowKey = 9;
    expect(grid.cellRange?.anchor.rowKey).to.equal(1);

    const malformed: unknown[] = [
      { anchor: 'name', focus: { rowKey: 2, columnId: 'name' } },
      { anchor: { rowKey: Number.NaN, columnId: 'name' }, focus: { rowKey: 2, columnId: 'name' } },
      { anchor: { rowKey: 1, columnId: '' }, focus: { rowKey: 2, columnId: 'name' } },
      { anchor: { rowKey: 1, columnId: 'name' }, focus: { get rowKey(): never { throw new Error('revoked'); }, columnId: 'name' } },
      { get anchor(): never { throw new Error('revoked'); }, focus: { rowKey: 2, columnId: 'name' } },
    ];
    for (const value of malformed) {
      grid.cellRange = hostileRange(value);
      expect(grid.cellRange).to.equal(null);
    }
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelectorAll('[role="row"]').length).to.be.greaterThan(1);
  });

  it('answers the editing methods inertly until editing is enabled, then through the editing module', async () => {
    const grid = await dataGrid<Row>(html`<lr-data-grid label="People" row-key="id" .columns=${columns} .data=${rows}></lr-data-grid>`);
    const settled: string[] = [];
    grid.addEventListener('lr-copy', () => settled.push('copy'));
    grid.addEventListener('lr-copy-error', () => settled.push('copy-error'));
    expect([grid.canUndo, grid.canRedo, grid.undo(), grid.redo(), grid.copySelectedCells()]).to.deep.equal([false, false, false, false, 0]);

    grid.editable = true;
    grid.cellSelection = true;
    await grid.updateComplete;
    expect([grid.canUndo, grid.canRedo, grid.undo(), grid.redo()]).to.deep.equal([false, false, false, false]);
    grid.cellRange = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'name' } };
    await grid.updateComplete;
    expect(grid.pasteText('Augusta\nHopper')).to.equal(2);
    await grid.updateComplete;
    expect(grid.data.map((row) => row.name)).to.deep.equal(['Augusta', 'Hopper']);
    expect(grid.canUndo).to.equal(true);
    expect(grid.undo()).to.equal(true);
    await grid.updateComplete;
    expect(grid.data.map((row) => row.name)).to.deep.equal(['Ada', 'Grace']);
    expect(grid.canRedo).to.equal(true);
    expect(grid.redo()).to.equal(true);
    await grid.updateComplete;
    expect(grid.data.map((row) => row.name)).to.deep.equal(['Augusta', 'Hopper']);
    expect(grid.copySelectedCells()).to.equal(2);
    await waitUntil(() => settled.length === 1, 'the copy settles once');
  });
});
