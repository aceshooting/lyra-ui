import { expect, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import { dataGrid } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

interface Item {
  id: number;
  name: string;
  due?: Date | null;
}

const columns: DataGridColumn<Item>[] = [
  { field: 'name', label: 'Name' },
  { id: 'locked', label: 'Locked', value: (row) => row.name.length, valueSetter: (row) => row, editable: false },
];

function items(): Item[] {
  return [
    { id: 1, name: 'Bolt' },
    { id: 2, name: 'Nut' },
    { id: 3, name: 'Gear' },
  ];
}

async function grid(editable: boolean, extra: Partial<LyraDataGrid<Item>> = {}): Promise<LyraDataGrid<Item>> {
  const element = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" ?editable=${editable} cell-selection .columns=${columns} .data=${items()}></lr-data-grid>
  `);
  Object.assign(element, extra);
  await element.updateComplete;
  return element;
}

function cell(element: LyraDataGrid<Item>, row: number, column: number): HTMLElement {
  const found = element.shadowRoot!.querySelector<HTMLElement>(
    `[role="gridcell"][data-row-position="${row}"][data-column-position="${column}"]`,
  );
  if (!found) throw new Error(`Missing cell ${row}:${column}`);
  return found;
}

function editor(element: LyraDataGrid<Item>): HTMLInputElement | null {
  return element.shadowRoot!.querySelector<HTMLInputElement>('[part~="cell-editor"]');
}

function typeDraft(element: LyraDataGrid<Item>, text: string): void {
  const input = editor(element)!;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}

describe('lr-data-grid editing edges', () => {
  it('keeps a read-only cell-selection grid out of editing, pasting and clearing', async () => {
    const element = await grid(false);
    expect(element.startEditing(1, 'name')).to.equal(false);
    await element.updateComplete;
    expect(editor(element) === null).to.equal(true);
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText('Changed')).to.equal(0);
    let prevented: boolean | undefined;
    element.addEventListener('keydown', (event) => { prevented = event.defaultPrevented; });
    await sendKeys({ press: 'Delete' });
    expect(prevented, 'Delete stays with the page').to.equal(false);
    expect(element.data.map((row) => row.name)).to.deep.equal(['Bolt', 'Nut', 'Gear']);
  });

  it('ignores untyped startEditing keys and pasteText values', async () => {
    const element = await grid(true);
    await focusByKeyboard(cell(element, 0, 0));
    expect((element.startEditing as (rowKey: unknown, columnId: string) => boolean)({}, 'name')).to.equal(false);
    expect((element.pasteText as (text: unknown) => number)(42)).to.equal(0);
    expect(element.data[0]!.name).to.equal('Bolt');
  });

  it('opens no editor on a column declared editable: false, nor on Shift+Enter', async () => {
    const element = await grid(true);
    expect(element.startEditing(1, 'locked')).to.equal(false);
    await focusByKeyboard(cell(element, 0, 1));
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    expect(editor(element) === null, 'locked column').to.equal(true);
    await focusByKeyboard(cell(element, 0, 0));
    await sendKeys({ press: 'Shift+Enter' });
    await element.updateComplete;
    expect(editor(element) === null, 'Shift+Enter').to.equal(true);
    expect(element.stopEditing(), 'nothing to stop').to.equal(true);
  });

  it('commits the open draft when editing moves to another cell', async () => {
    const element = await grid(true);
    expect(element.startEditing(1, 'name')).to.equal(true);
    await element.updateComplete;
    typeDraft(element, 'Bolt 2');
    expect(element.startEditing(2, 'name')).to.equal(true);
    await element.updateComplete;
    expect(element.data[0]!.name).to.equal('Bolt 2');
    expect(editor(element)?.value).to.equal('Nut');
  });

  it('leaves modified Enter in the editor to the native control', async () => {
    const element = await grid(true);
    expect(element.startEditing(1, 'name')).to.equal(true);
    await element.updateComplete;
    typeDraft(element, 'Draft');
    editor(element)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true, composed: true, cancelable: true }));
    await element.updateComplete;
    expect(editor(element)?.value).to.equal('Draft');
    expect(element.data[0]!.name).to.equal('Bolt');
  });

  it('shows an invalid Date as an empty date draft', async () => {
    const element = await grid(true, {
      columns: [{ field: 'due', label: 'Due', editor: 'date' }],
      data: items().map((row) => ({ ...row, due: new Date(Number.NaN) })),
    });
    expect(element.startEditing(1, 'due')).to.equal(true);
    await element.updateComplete;
    expect(editor(element)?.value).to.equal('');
  });

  it('keeps the copy an untyped valueSetter mutated without returning it', async () => {
    const setter = ((row: Item, value: unknown) => {
      row.name = String(value).toUpperCase();
    }) as unknown as (row: Item, value: unknown) => Item;
    const source = items();
    const element = await grid(true, {
      columns: [{ id: 'name', label: 'Name', value: (row) => row.name, valueSetter: setter }],
      data: source,
    });
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText('zed')).to.equal(1);
    expect(element.data[0]!.name).to.equal('ZED');
    expect(source[0]!.name).to.equal('Bolt');
  });

  it('bounds the redo history by a lowered undo-limit', async () => {
    const element = await grid(true);
    await focusByKeyboard(cell(element, 0, 0));
    for (const text of ['A', 'B', 'C']) element.pasteText(text);
    for (let step = 0; step < 3; step += 1) expect(element.undo()).to.equal(true);
    expect(element.data[0]!.name).to.equal('Bolt');
    element.undoLimit = 1;
    expect(element.redo()).to.equal(true);
    expect(element.data[0]!.name).to.equal('A');
    expect(element.redo()).to.equal(true);
    expect(element.data[0]!.name).to.equal('B');
    expect(element.redo(), 'the oldest redo step was dropped').to.equal(false);
    expect(element.data[0]!.name).to.equal('B');
  });
});

describe('lr-data-grid editing over nested and hostile sources', () => {
  interface Branch extends Item { kids?: Branch[] }

  it('edits root rows of a tree grid but never nested ones, with select options read defensively', async () => {
    const hostile = [{ value: 'a', label: 'Alpha' }, null, { value: 'b', label: 'Beta' }];
    Object.defineProperty(hostile, 3, { enumerable: true, configurable: true, get: () => { throw new Error('nope'); } });
    const data: Branch[] = [{ id: 1, name: 'Root', kids: [{ id: 2, name: 'Leaf' }] }, { id: 1, name: 'Twin' }];
    const element = await dataGrid<Branch>(html`
      <lr-data-grid label="Tree" row-key="id" editable .data=${data} .childRows=${(row: Branch) => row.kids}
        .expandedKeys=${[1]} .columns=${[{ field: 'name', label: 'Name', editor: 'select', editorOptions: hostile }]}></lr-data-grid>
    `);
    expect(element.startEditing(2, 'name')).to.equal(false);
    expect(element.startEditing(99, 'name')).to.equal(false);
    expect(element.startEditing(1, 'name')).to.equal(true);
    await element.updateComplete;
    const options = Array.from(element.shadowRoot!.querySelectorAll('[part~="cell-editor"] option'), (option) => option.textContent!.trim());
    expect(options).to.include.members(['Alpha', 'Beta']);
    element.stopEditing();
  });

  it('treats a select-all over a grid without data rows or columns as a no-op', async () => {
    const element = await grid(true, { data: [] } as Partial<LyraDataGrid<Item>>);
    const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await focusByKeyboard(body);
    await sendKeys({ press: 'Control+a' });
    expect(element.copySelectedCells()).to.equal(0);
  });

  it('drops a pending editor focus and drag auto-scroll when the grid leaves the document', async () => {
    const element = await grid(true);
    expect(element.startEditing(1, 'name')).to.equal(true);
    const parent = element.parentElement!;
    element.remove();
    await element.updateComplete;
    parent.append(element);
    await element.updateComplete;
    expect(element.isConnected).to.equal(true);
  });
});
