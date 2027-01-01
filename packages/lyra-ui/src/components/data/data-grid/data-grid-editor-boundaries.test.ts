import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { dataGrid } from '../../../../test/data-grid.js';
import { focusByKeyboard, holdKey } from '../../../../test/wtr-focus.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';

interface Item {
  id: number;
  name: string;
  amount: number;
  checked?: boolean;
  derived?: boolean;
}

const items = (): Item[] => [
  { id: 1, name: 'Bolt', amount: 3 },
  { id: 2, name: 'Nut', amount: 5 },
  { id: 3, name: 'Gear', amount: 1 },
];

const columns: DataGridColumn<Item>[] = [
  { field: 'name', label: 'Name', validate: (value) => Boolean(String(value).trim()) },
  { field: 'amount', label: 'Amount', editor: 'number' },
  { field: 'checked', label: 'Checked', editor: 'checkbox' },
];

function cell(grid: LyraDataGrid<Item>, row: number, columnId: string): HTMLElement {
  return grid.shadowRoot!.querySelector<HTMLElement>(
    `[role="gridcell"][data-row-position="${row}"][data-column-id="${columnId}"]`,
  )!;
}

function editor(grid: LyraDataGrid<Item>): HTMLInputElement | null {
  return grid.shadowRoot!.querySelector<HTMLInputElement>('[part~="cell-editor"]');
}

function draft(control: HTMLInputElement, value: string): void {
  control.value = value;
  control.dispatchEvent(new Event('input'));
}

it('does not replace admitted rows when a truncated source cannot be copied for an edit', async () => {
  const rows = items();
  const last = rows[2]!;
  // The unadmitted row is needed when publishing a complete replacement, but never while rendering.
  Object.defineProperty(rows, '2', {
    configurable: true,
    get() { throw new Error('Unadmitted row is temporarily unavailable'); },
  });
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" max-rows="2" editable
      .columns=${columns} .data=${rows}></lr-data-grid>
  `);
  const requests: string[] = [];
  const committed: string[][] = [];
  grid.addEventListener('lr-cell-edit-request', (event) => { requests.push(event.detail.source); });
  grid.addEventListener('lr-cell-edit', (event) => { committed.push(event.detail.data.map((row) => row.name)); });
  await focusByKeyboard(cell(grid, 0, 'name'));
  const admitted = grid.data;

  expect(grid.pasteText('Washer')).to.equal(0);
  expect(requests).to.deep.equal(['paste']);
  expect(committed).to.deep.equal([]);
  expect(grid.data === admitted).to.equal(true);
  expect(grid.canUndo).to.equal(false);

  Object.defineProperty(rows, '2', { configurable: true, value: last });
  expect(grid.pasteText('Washer')).to.equal(1);
  expect(requests).to.deep.equal(['paste', 'paste']);
  expect(committed).to.deep.equal([['Washer', 'Nut', 'Gear']]);
  expect(rows[0]!.name).to.equal('Bolt');
});

it('keeps undo for readable cells when a computed value cannot be read from its new row', async () => {
  let settled = false;
  const custom: DataGridColumn<Item>[] = [
    {
      id: 'name',
      label: 'Name',
      value: (row) => {
        if (row.derived && !settled) throw new Error('Derived name is available only after the commit');
        return row.name;
      },
      valueSetter: (row, value) => ({ ...row, name: String(value), derived: true }),
    },
    columns[1]!,
  ];
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable
      .columns=${custom} .data=${items()}></lr-data-grid>
  `);
  grid.addEventListener('lr-cell-edit', () => { settled = true; }, { once: true });
  await focusByKeyboard(cell(grid, 0, 'name'));

  expect(grid.pasteText('Washer\t17')).to.equal(2);
  expect(grid.data.map(({ name, amount }) => [name, amount])).to.deep.equal([
    ['Washer', 17], ['Nut', 5], ['Gear', 1],
  ]);
  expect(grid.undo()).to.equal(true);
  expect(grid.data.map(({ name, amount }) => [name, amount])).to.deep.equal([
    ['Washer', 3], ['Nut', 5], ['Gear', 1],
  ]);
  expect(grid.canUndo).to.equal(false);
});

it('rejects inline checkbox editing and lets invalid blur retire before the next keyboard commit', async () => {
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable
      .columns=${columns} .data=${items()}></lr-data-grid>
  `);
  const outside = await fixture<HTMLButtonElement>(html`<button>Outside the grid</button>`);
  const invalid: string[] = [];
  grid.addEventListener('lr-cell-edit-invalid', (event) => {
    invalid.push(...event.detail.rejected.map(({ columnId }) => columnId));
  });
  await focusByKeyboard(cell(grid, 1, 'checked'));
  expect(grid.startEditing(2, 'checked')).to.equal(false);
  expect(grid.editingCell).to.equal(null);
  expect(grid.startEditing(2, 'name')).to.equal(true);
  await waitUntil(() => editor(grid) !== null && grid.shadowRoot!.activeElement === editor(grid));
  draft(editor(grid)!, '');

  await sendKeys({ press: 'Shift+Enter' });
  await waitUntil(() => invalid.length === 1 && editor(grid)?.getAttribute('aria-invalid') === 'true');
  expect(grid.editingCell?.columnId).to.equal('name');
  await focusByKeyboard(outside);
  await waitUntil(() => grid.editingCell === null && editor(grid) === null);
  expect(document.activeElement === outside).to.equal(true);
  expect(grid.data[1]!.name).to.equal('Nut');
  expect(grid.canUndo).to.equal(false);
  expect(invalid).to.deep.equal(['name', 'name']);

  await focusByKeyboard(cell(grid, 1, 'amount'));
  expect(grid.startEditing(2, 'amount')).to.equal(true);
  await waitUntil(() => editor(grid) !== null && grid.shadowRoot!.activeElement === editor(grid));
  draft(editor(grid)!, '42');
  await sendKeys({ press: 'Shift+Enter' });
  await waitUntil(() => grid.shadowRoot!.activeElement === cell(grid, 0, 'amount'));
  expect(grid.data[1]!.amount).to.equal(42);
});

it('routes a host-targeted clipboard command through the focused cell and leaves unrelated focus alone', async () => {
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable cell-selection
      .columns=${columns} .data=${items()}></lr-data-grid>
  `);
  const outside = await fixture<HTMLButtonElement>(html`<button>Outside the grid</button>`);
  const copied: string[] = [];
  grid.addEventListener('lr-copy', (event) => copied.push(event.detail.text));
  const transfer = new DataTransfer();
  await focusByKeyboard(cell(grid, 0, 'name'));
  const copying = new ClipboardEvent('copy', { clipboardData: transfer, bubbles: true, cancelable: true, composed: true });
  // Some engines send native clipboard commands to the shadow host instead of the inner cell.
  grid.dispatchEvent(copying);
  expect(copying.defaultPrevented).to.equal(true);
  expect(copied).to.deep.equal(['Bolt']);

  await focusByKeyboard(outside);
  const external = new ClipboardEvent('copy', {
    clipboardData: new DataTransfer(), bubbles: true, cancelable: true, composed: true,
  });
  grid.dispatchEvent(external);
  expect(external.defaultPrevented).to.equal(false);
  expect(document.activeElement === outside).to.equal(true);
  expect(copied).to.deep.equal(['Bolt']);
});

it('commits an adopted grid editor when focus moves to the surrounding document', async () => {
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable
      .columns=${columns} .data=${items()}></lr-data-grid>
  `);
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Parts grid"></iframe>`);
  const outside = await fixture<HTMLButtonElement>(html`<button>Outside the frame</button>`);
  const destination = frame.contentDocument!;
  destination.body.append(destination.adoptNode(grid));
  await grid.updateComplete;
  await focusByKeyboard(cell(grid, 0, 'amount'), destination.body);
  expect(grid.startEditing(1, 'amount')).to.equal(true);
  await waitUntil(() => editor(grid) !== null && grid.shadowRoot!.activeElement === editor(grid));
  draft(editor(grid)!, '12');

  await focusByKeyboard(outside);
  await waitUntil(() => grid.editingCell === null && grid.data[0]!.amount === 12);
  expect(destination.hasFocus()).to.equal(false);
  expect(document.activeElement === outside).to.equal(true);

  await focusByKeyboard(cell(grid, 0, 'amount'), destination.body);
  expect(grid.startEditing(1, 'amount')).to.equal(true);
  await waitUntil(() => editor(grid)?.value === '12' && grid.shadowRoot!.activeElement === editor(grid));
  draft(editor(grid)!, '25');
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => grid.editingCell === null && grid.data[0]!.amount === 25);
  expect(destination.activeElement === grid).to.equal(true);
});

it('keeps the editor opened by an invalid edit listener when the first draft loses focus', async () => {
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable
      .columns=${columns} .data=${items()}></lr-data-grid>
  `);
  expect(grid.startEditing(1, 'name')).to.equal(true);
  await waitUntil(() => editor(grid) !== null && grid.shadowRoot!.activeElement === editor(grid));
  draft(editor(grid)!, '');
  let opened = false;
  grid.addEventListener('lr-cell-edit-invalid', () => {
    opened = grid.startEditing(2, 'amount');
  }, { once: true });
  editor(grid)!.blur();
  await Promise.resolve();
  await grid.updateComplete;
  expect(opened).to.equal(true);
  expect(grid.data[0]!.name).to.equal('Bolt');
  expect(grid.editingCell).to.deep.equal({ rowKey: 2, columnId: 'amount' });
  expect(editor(grid)?.value).to.equal('5');
  expect(grid.shadowRoot!.activeElement === editor(grid)).to.equal(true);
});

it('toggles a checkbox only once when F2 is held', async () => {
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable
      .columns=${columns} .data=${items()}></lr-data-grid>
  `);
  await focusByKeyboard(cell(grid, 0, 'checked'));
  await holdKey('F2');
  expect(grid.data[0]!.checked).to.equal(true);
  await sendKeys({ press: 'F2' });
  expect(grid.data[0]!.checked).to.equal(false);
});

it('keeps the editor open while the Enter key that opened it is held', async () => {
  const grid = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable
      .columns=${columns} .data=${items()}></lr-data-grid>
  `);
  await focusByKeyboard(cell(grid, 0, 'name'));
  await holdKey('Enter', () => waitUntil(() => editor(grid) !== null && grid.shadowRoot!.activeElement === editor(grid)));
  expect(grid.editingCell).to.deep.equal({ rowKey: 1, columnId: 'name' });
  await sendKeys({ press: 'Enter' });
  expect(grid.editingCell).to.equal(null);
});
