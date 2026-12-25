import { expect, html } from '@open-wc/testing';
import type { DataGridColumn } from './data-grid-types.js';
import { dataGrid } from '../../../../test/data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';

interface Item { id: number; name: string; team: string; children?: Item[] }
const columns: DataGridColumn<Item>[] = [{ field: 'name', label: 'Name' }, { field: 'team', label: 'Team' }];
const items = (): Item[] => [{ id: 1, name: 'Ada', team: 'A' }, { id: 2, name: 'Lin', team: 'B' }, { id: 3, name: 'Grace', team: 'A' }];
const cells = (el: LyraDataGrid<Item>): string[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="gridcell"][data-column-id="name"]')].map(cell => cell.textContent!.trim());

it('skips entries that are not objects in a flat and in a hierarchical grid', async () => {
  const data = [1, null, 'text', ...items()] as unknown as Item[];
  const flat = await dataGrid<Item>(html`<lr-data-grid label="Flat" .columns=${columns} .data=${data}></lr-data-grid>`);
  expect(cells(flat)).to.deep.equal(['Ada', 'Lin', 'Grace']);
  const tree = await dataGrid<Item>(html`<lr-data-grid label="Tree" .columns=${columns} .data=${data} .childRows=${(row: Item) => row.children}></lr-data-grid>`);
  expect(cells(tree)).to.deep.equal(['Ada', 'Lin', 'Grace']);
});

it('replaces a cell of an expanded hierarchical grid in place', async () => {
  const data = items();
  data[0]!.children = [{ id: 4, name: 'Child', team: 'A' }];
  const el = await dataGrid<Item>(html`<lr-data-grid label="Tree" row-key="id" .columns=${columns} .data=${data}
    .childRows=${(row: Item) => row.children} .expandedKeys=${[1]}></lr-data-grid>`);
  expect(el.updateCells([{ rowKey: 2, columnId: 'name', value: 'Linus' }])).to.equal(1);
  await el.updateComplete;
  expect(cells(el)).to.deep.equal(['Ada', 'Child', 'Linus', 'Grace']);
});

it('keeps the cell range while the grid is hidden in the middle of a drag', async () => {
  const el = await dataGrid<Item>(html`<lr-data-grid label="Drag" row-key="id" cell-selection .columns=${columns} .data=${items()}></lr-data-grid>`);
  const cell = (row: number, column: number) =>
    el.shadowRoot!.querySelector<HTMLElement>(`[role="gridcell"][data-row-position="${row}"][data-column-position="${column}"]`)!;
  const at = (type: string, target: HTMLElement, buttons: number): void => {
    const box = target.getBoundingClientRect();
    target.dispatchEvent(new PointerEvent(type, { pointerId: 41, isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons,
      clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true, composed: true }));
  };
  at('pointerdown', cell(0, 0), 1);
  at('pointermove', cell(1, 1), 1);
  const dragged = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'team' } };
  expect(el.cellRange).to.deep.equal(dragged);
  el.style.display = 'none';
  at('pointermove', cell(2, 0), 1);
  expect(el.cellRange).to.deep.equal(dragged);
  at('pointerup', cell(2, 0), 0);
  el.style.display = '';
  await el.updateComplete;
  at('pointermove', cell(2, 0), 1);
  expect(el.cellRange, 'the drag ended with the release').to.deep.equal(dragged);
});

it('offers only the readable options of a select editor and keeps an unlisted value unchanged', async () => {
  const editorOptions = [null, 'x', { value: 'A', label: 'Alpha' }, { value: {}, label: 'Object' }, { value: 'C' }];
  const el = await dataGrid<Item>(html`<lr-data-grid label="Edit" row-key="id" editable .data=${items()}
    .columns=${[{ field: 'team', label: 'Team', editor: 'select', editorOptions }] as unknown as DataGridColumn<Item>[]}></lr-data-grid>`);
  expect(el.startEditing(2, 'team')).to.equal(true);
  await el.updateComplete;
  const editor = el.shadowRoot!.querySelector<HTMLSelectElement>('select[part~="cell-editor"]')!;
  const labels = [...editor.options].map(option => option.textContent!.trim());
  expect(labels).to.include('Alpha');
  expect(labels).to.not.include('Object');
  expect(el.stopEditing()).to.equal(true);
  expect(el.data[1]!.team).to.equal('B');
});

it('shows a row that the data repeats once, with and without a row key', async () => {
  const [ada, lin] = items();
  const data = [ada!, lin!, ada!];
  for (const rowKey of [undefined, 'id', (row: Item) => row.id]) {
    const el = await dataGrid<Item>(html`<lr-data-grid label="Repeated" .rowKey=${rowKey} .columns=${columns} .data=${data}></lr-data-grid>`);
    expect(cells(el), String(rowKey)).to.deep.equal(['Ada', 'Lin']);
  }
});

it('replaces a cell of an expanded grouped grid in place', async () => {
  const el = await dataGrid<Item>(html`<lr-data-grid label="Grouped" row-key="id" .columns=${columns} .data=${items()} .groupBy=${'team'}></lr-data-grid>`);
  el.expandAllRows();
  await el.updateComplete;
  expect(el.updateCells([{ rowKey: 3, columnId: 'name', value: 'Hopper' }])).to.equal(1);
  await el.updateComplete;
  expect(el.getProcessedRows().map(row => row.name)).to.include('Hopper');
});
