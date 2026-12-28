import { expect, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridCellEditDetail, DataGridCellEditRequestDetail, DataGridColumn } from './data-grid-types.js';
import { dataGrid } from '../../../../test/data-grid.js';
import { withClipboard } from '../../../../test/clipboard.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, sendWheel } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';

interface Item {
  id: number;
  name: string;
  qty: number | null;
  done: boolean;
  size: string | null;
  meta?: { note: string };
  due?: Date | string | null;
}

const columns: DataGridColumn<Item>[] = [
  { field: 'name', label: 'Name', validate: (value) => (String(value).trim() ? true : 'Name is required') },
  { field: 'qty', label: 'Quantity', editor: 'number' },
  { field: 'done', label: 'Done', editor: 'checkbox' },
  {
    field: 'size',
    label: 'Size',
    editor: 'select',
    editorOptions: [
      { value: 's', label: 'Small' },
      { value: 'l', label: 'Large' },
    ],
  },
  { id: 'computed', label: 'Computed', value: (row) => row.name.length },
];

function items(): Item[] {
  return [
    { id: 1, name: 'Bolt', qty: 3, done: false, size: 's' },
    { id: 2, name: 'Nut', qty: 5, done: true, size: 'l' },
    { id: 3, name: 'Gear', qty: 1, done: false, size: null },
  ];
}

async function editableGrid(extra: Partial<LyraDataGrid<Item>> = {}): Promise<LyraDataGrid<Item>> {
  const element = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable cell-selection .columns=${columns} .data=${items()}></lr-data-grid>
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

function editor(element: LyraDataGrid<Item>): HTMLInputElement | HTMLSelectElement | null {
  return element.shadowRoot!.querySelector('[part~="cell-editor"]');
}

function names(element: LyraDataGrid<Item>): string[] {
  return element.data.map((row) => `${row.name}:${row.qty}:${row.done}:${row.size}`);
}

function clipboardEvent(type: 'copy' | 'cut' | 'paste', data?: Record<string, string>): ClipboardEvent {
  const transfer = new DataTransfer();
  for (const [format, value] of Object.entries(data ?? {})) transfer.setData(format, value);
  return new ClipboardEvent(type, { clipboardData: transfer, bubbles: true, cancelable: true, composed: true });
}

/**
 * Dispatches a synthetic paste on a cell. An engine that hides clipboard data from untrusted paste
 * events (Firefox) cannot exercise the native path, so the same text goes through `pasteText()`.
 */
function paste(element: LyraDataGrid<Item>, target: HTMLElement, data: Record<string, string>): boolean {
  const event = clipboardEvent('paste', data);
  const readable = Object.entries(data).some(([format, value]) => event.clipboardData!.getData(format) === value);
  if (!readable) {
    element.pasteText(data['text/plain'] ?? '');
    return true;
  }
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('data-grid editing', () => {
  it('leaves a grid without editable untouched', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    const target = cell(element, 0, 0);
    expect(target.getAttribute('part')).to.equal('cell');
    expect(target.hasAttribute('aria-readonly')).to.equal(false);
    expect(target.hasAttribute('aria-selected')).to.equal(false);
    expect(element.pasteText('X')).to.equal(0);
    expect(element.startEditing(1, 'name')).to.equal(false);
    expect(names(element)[0]).to.equal('Bolt:3:false:s');
  });

  it('opens with Enter, commits with Enter, and moves down', async () => {
    const element = await editableGrid();
    const requests: DataGridCellEditRequestDetail<Item>[] = [];
    const commits: DataGridCellEditDetail<Item>[] = [];
    element.addEventListener('lr-cell-edit-request', (event) => requests.push(event.detail));
    element.addEventListener('lr-cell-edit', (event) => commits.push(event.detail));
    await focusByKeyboard(cell(element, 0, 0));
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    expect(editor(element)!.getAttribute('aria-label')).to.equal('Name');
    expect(cell(element, 0, 0).getAttribute('part')).to.include('cell-editing');
    await sendKeys({ type: 'Washer' });
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    await waitUntil(() => element.shadowRoot!.activeElement?.getAttribute('data-row-position') === '1');
    expect(names(element)[0]).to.equal('Washer:3:false:s');
    expect(requests.map((detail) => `${detail.source}:${detail.changes[0]!.previousValue}>${detail.changes[0]!.value}`))
      .to.deep.equal(['editor:Bolt>Washer']);
    expect(requests[0]!.changes[0]!.columnId).to.equal('name');
    expect(requests[0]!.changes[0]!.columnKey).to.equal('name');
    expect(commits[0]!.changes[0]!.columnKey).to.equal('name');
    expect(commits[0]!.changes[0]!.nextRow.name).to.equal('Washer');
    expect(commits[0]!.data.map((row) => row.name)).to.deep.equal(element.data.map((row) => row.name));
    expect(editor(element) === null, 'no editor').to.equal(true);
  });

  it('starts editing from a letter outside the basic plane', async () => {
    const element = await editableGrid();
    cell(element, 0, 0).dispatchEvent(new KeyboardEvent('keydown', { key: '\u{1e900}', bubbles: true, composed: true, cancelable: true }));
    await waitUntil(() => editor(element) !== null);
    expect(editor(element)!.value).to.equal('\u{1e900}');
  });

  it('starts editing from a typed character and cancels with a prevented Escape', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 1, 1));
    await sendKeys({ press: '7' });
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    expect(editor(element)!.value).to.equal('7');
    let escapeDefaultPrevented = false;
    element.addEventListener('keydown', (event) => { if (event.key === 'Escape') escapeDefaultPrevented = event.defaultPrevented; });
    await sendKeys({ press: 'Escape' });
    await element.updateComplete;
    expect(escapeDefaultPrevented).to.equal(true);
    expect(editor(element) === null, 'no editor').to.equal(true);
    expect(element.shadowRoot!.activeElement?.getAttribute('data-row-position')).to.equal('1');
    expect(names(element)[1]).to.equal('Nut:5:true:l');
  });

  it('keeps an invalid draft open with a described error and reports it', async () => {
    const element = await editableGrid();
    const invalid: string[] = [];
    element.addEventListener('lr-cell-edit-invalid', (event) => invalid.push(event.detail.rejected[0]!.message));
    await focusByKeyboard(cell(element, 0, 0));
    await sendKeys({ press: 'F2' });
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    await sendKeys({ press: 'Backspace' });
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    const control = editor(element)!;
    expect(control.getAttribute('aria-invalid')).to.equal('true');
    const error = element.shadowRoot!.querySelector('[part="cell-editor-error"]')!;
    expect(control.getAttribute('aria-describedby')).to.equal(error.id);
    expect(error.textContent).to.equal('Name is required');
    expect(invalid).to.deep.equal(['Name is required']);
    expect(cell(element, 0, 0).getAttribute('part')).to.include('cell-invalid');
    await expect(element).to.be.accessible();
    expect(names(element)[0]).to.equal('Bolt:3:false:s');
  });

  it('refuses a paste over the limits as a whole, and says so until another paste is accepted', async () => {
    const element = await editableGrid();
    const notice = () => element.shadowRoot!.querySelector('[part="paste-limit"]')?.textContent ?? null;
    await focusByKeyboard(cell(element, 0, 0));
    const before = names(element);
    expect(element.pasteText(Array.from({ length: 50_001 }, () => 'A\tB').join('\n'))).to.equal(0);
    await element.updateComplete;
    expect(names(element)).to.deep.equal(before);
    expect(notice()).to.equal('The data cannot be displayed because it exceeds the limit of 100,000.');
    expect(element.shadowRoot!.querySelector('[part="live-region"]')!.textContent).to.equal(notice());
    await expect(element).to.be.accessible();
    element.strings = { largeDataLimit: 'Limit: {limit}' };
    expect(element.pasteText('x'.repeat(1_000_001))).to.equal(0);
    await element.updateComplete;
    expect(notice()).to.equal('Limit: 1,000,000');
    expect(element.pasteText('Washer')).to.equal(1);
    await element.updateComplete;
    expect(notice()).to.equal(null);
    // Exactly the limit is still a complete paste.
    expect(element.pasteText(Array.from({ length: 50_000 }, () => 'Rivet\t9').join('\n'))).to.equal(6);
    expect(element.data.map((row) => row.name)).to.deep.equal(['Rivet', 'Rivet', 'Rivet']);
  });

  it('parses locale numbers and rejects unparsable text', async () => {
    const element = await editableGrid();
    element.lang = 'de';
    element.strings = { valueInvalid: 'Ungültiger Wert.' };
    await element.updateComplete;
    await focusByKeyboard(cell(element, 0, 1));
    expect(element.pasteText('1.234,5')).to.equal(1);
    expect(element.data[0]!.qty).to.equal(1234.5);
    const rejected: string[] = [];
    element.addEventListener('lr-cell-edit-invalid', (event) => rejected.push(event.detail.rejected[0]!.message));
    expect(element.pasteText('abc')).to.equal(0);
    expect(rejected).to.deep.equal(['Ungültiger Wert.']);
  });

  it('toggles a checkbox column with Enter and edits a select column', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 0, 2));
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    expect(element.data[0]!.done).to.equal(true);
    await focusByKeyboard(cell(element, 2, 3));
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    const select = editor(element) as HTMLSelectElement;
    expect(select.localName).to.equal('select');
    expect(select.value).to.equal('');
    select.value = 'l';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    expect(element.data[2]!.size).to.equal('l');
  });

  it('marks cells that cannot be edited aria-readonly', async () => {
    const element = await editableGrid();
    expect(cell(element, 0, 4).getAttribute('aria-readonly')).to.equal('true');
    expect(cell(element, 0, 0).hasAttribute('aria-readonly')).to.equal(false);
    expect(element.startEditing(1, 'computed')).to.equal(false);
  });

  it('lets a listener veto, or retire by replacing data, a proposed edit', async () => {
    const element = await editableGrid();
    const veto = (event: Event): void => event.preventDefault();
    element.addEventListener('lr-cell-edit-request', veto);
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText('Vetoed')).to.equal(0);
    element.removeEventListener('lr-cell-edit-request', veto);
    const replacement = items();
    const replace = (): void => { element.data = replacement; };
    element.addEventListener('lr-cell-edit-request', replace, { once: true });
    let committed = false;
    element.addEventListener('lr-cell-edit', () => { committed = true; });
    expect(element.pasteText('Stale')).to.equal(0);
    expect(committed).to.equal(false);
    expect(element.data[0]!.name).to.equal('Bolt');
    expect(element.canUndo).to.equal(false);
  });

  for (const when of ['a rejected cell is reported', 'a value is parsed']) {
    it(`does not paste into rows that replace the target rows while ${when}`, async () => {
      let parsing: (() => void) | undefined;
      const element = await editableGrid({ columns: columns.map((column) => column.field === 'qty'
        ? { ...column, parseValue: (text: string) => { parsing?.(); return Number(text); }, validate: (value: unknown) => Number.isFinite(value) || 'Number needed' }
        : column) });
      await focusByKeyboard(cell(element, 0, 0));
      const replacement = items().map((row) => ({ ...row, name: `New ${row.id}` }));
      const replace = (): void => { parsing = undefined; element.data = replacement; };
      if (when === 'a value is parsed') parsing = replace;
      else element.addEventListener('lr-cell-edit-invalid', replace, { once: true });
      const edits: string[] = [];
      for (const type of ['lr-cell-edit-request', 'lr-cell-edit'] as const) element.addEventListener(type, () => edits.push(type));
      expect(element.pasteText('Stale\tnot a number')).to.equal(0);
      expect(edits).to.deep.equal([]);
      expect(element.data.map((row) => row.name)).to.deep.equal(['New 1', 'New 2', 'New 3']);
      expect(element.canUndo).to.equal(false);
    });
  }

  const refreshes = {
    'a value is parsed': 'parse', 'a rejected cell is reported': 'lr-cell-edit-invalid', 'the edit is requested': 'lr-cell-edit-request',
  } as const;
  for (const [when, trigger] of Object.entries(refreshes)) {
    it(`does not paste over a row that is refreshed in place while ${when}`, async () => {
      let parsing: (() => void) | undefined;
      const element = await editableGrid({ columns: columns.map((column) => column.field === 'qty'
        ? { ...column, parseValue: (text: string) => { parsing?.(); return Number(text); }, validate: (value: unknown) => Number.isFinite(value) || 'Number needed' }
        : column) });
      await focusByKeyboard(cell(element, 0, 0));
      const row = element.data[0]!;
      const refresh = (): void => { parsing = undefined; row.name = 'Fresh'; element.requestUpdate(); };
      if (trigger === 'parse') parsing = refresh;
      else element.addEventListener(trigger, refresh, { once: true });
      let committed = 0;
      element.addEventListener('lr-cell-edit', () => { committed += 1; });
      expect(element.pasteText('Stale\tnot a number')).to.equal(0);
      expect([row.name, element.data[0]!.name, committed, element.canUndo]).to.deep.equal(['Fresh', 'Fresh', 0, false]);
      // The refresh only ends the paste that was under way.
      expect(element.pasteText('Next')).to.equal(1);
      expect(element.data[0]!.name).to.equal('Next');
    });
  }

  it('does not undo over a row that is refreshed in place while the undo is requested', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText('Edited')).to.equal(1);
    const row = element.data[0]!;
    element.addEventListener('lr-cell-edit-request', () => { row.name = 'Fresh'; element.requestUpdate(); }, { once: true });
    expect(element.undo()).to.equal(false);
    expect(element.data[0]!.name).to.equal('Fresh');
  });

  it('keeps row identity without rowKey so selection survives an edit', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" editable selectable="multiple" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    element.selectedRows = [element.data[0]!];
    await element.updateComplete;
    const key = element.selectedRowKeys[0];
    expect(element.startEditing(key!, 'name')).to.equal(true);
    await element.updateComplete;
    (editor(element) as HTMLInputElement).value = 'Renamed';
    editor(element)!.dispatchEvent(new Event('input'));
    expect(element.stopEditing()).to.equal(true);
    await element.updateComplete;
    expect(element.selectedRows.map((row) => row.name)).to.deep.equal(['Renamed']);
    expect(element.selectedRowKeys).to.deep.equal([key]);
  });

  it('undoes and redoes with the keyboard and the API, within undo-limit', async () => {
    const element = await editableGrid();
    element.undoLimit = 2;
    await focusByKeyboard(cell(element, 0, 0));
    element.pasteText('A');
    element.pasteText('B');
    element.pasteText('C');
    expect(element.data[0]!.name).to.equal('C');
    await sendKeys({ press: 'Control+z' });
    await element.updateComplete;
    expect(element.data[0]!.name).to.equal('B');
    expect(element.undo()).to.equal(true);
    expect(element.data[0]!.name).to.equal('A');
    expect(element.undo(), 'the limit dropped the oldest step').to.equal(false);
    await sendKeys({ press: 'Control+y' });
    await element.updateComplete;
    expect(element.data[0]!.name).to.equal('B');
    expect(element.redo()).to.equal(true);
    expect(element.canRedo).to.equal(false);
    element.pasteText('D');
    element.undo();
    element.pasteText('E');
    expect(element.canRedo, 'a new edit clears redo').to.equal(false);
    element.undoLimit = 0;
    element.pasteText('F');
    expect(element.canUndo).to.equal(false);
  });

  it('clears the selected range with Delete', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 0, 1));
    await sendKeys({ press: 'Shift+ArrowDown' });
    await element.updateComplete;
    await sendKeys({ press: 'Delete' });
    await element.updateComplete;
    expect(element.data.map((row) => row.qty)).to.deep.equal([null, null, 1]);
  });

  it('cancels an edit whose row a data change removed', async () => {
    const element = await editableGrid();
    expect(element.startEditing(2, 'name')).to.equal(true);
    await element.updateComplete;
    element.data = items().filter((row) => row.id !== 2);
    await element.updateComplete;
    expect(element.editingCell).to.equal(null);
    expect(editor(element) === null, 'no editor').to.equal(true);
  });
});

describe('data-grid cell ranges', () => {
  it('extends with Shift+Arrow (mirrored under RTL), marks aria-selected and reports user changes', async () => {
    const element = await editableGrid();
    element.dir = 'rtl';
    await element.updateComplete;
    const changes: string[] = [];
    element.addEventListener('lr-cell-range-change', (event) => {
      const range = event.detail.range;
      changes.push(range ? `${range.anchor.rowKey}/${range.anchor.columnId}>${range.focus.rowKey}/${range.focus.columnId}` : 'null');
    });
    await focusByKeyboard(cell(element, 0, 0));
    await sendKeys({ press: 'Shift+ArrowLeft' });
    await sendKeys({ press: 'Shift+ArrowDown' });
    await element.updateComplete;
    expect(changes).to.deep.equal(['1/name>1/qty', '1/name>2/qty']);
    expect(element.shadowRoot!.querySelector('[role="treegrid"], [role="grid"]')!.getAttribute('aria-multiselectable')).to.equal('true');
    expect(cell(element, 1, 1).getAttribute('aria-selected')).to.equal('true');
    expect(cell(element, 1, 1).getAttribute('part')).to.include('cell-selected');
    expect(cell(element, 2, 0).getAttribute('aria-selected')).to.equal('false');
    await expect(element).to.be.accessible();
    await sendKeys({ press: 'Escape' });
    await element.updateComplete;
    expect(element.cellRange).to.equal(null);
    element.cellRange = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 3, columnId: 'done' } };
    await element.updateComplete;
    expect(changes.length, 'programmatic writes do not emit').to.equal(3);
    expect(cell(element, 2, 2).getAttribute('aria-selected')).to.equal('true');
  });

  it('selects every cell with Ctrl+A and extends with Shift+click', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 0, 0));
    await sendKeys({ press: 'Control+a' });
    await element.updateComplete;
    expect(element.cellRange).to.deep.equal({ anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 3, columnId: 'computed' } });
    await sendKeys({ press: 'ArrowRight' });
    await element.updateComplete;
    expect(element.cellRange).to.equal(null);
    await focusByKeyboard(cell(element, 0, 0));
    const press = new MouseEvent('mousedown', { bubbles: true, composed: true, cancelable: true, shiftKey: true, button: 0 });
    cell(element, 1, 2).dispatchEvent(press);
    await element.updateComplete;
    expect(press.defaultPrevented).to.equal(true);
    expect(element.cellRange).to.deep.equal({ anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'done' } });
  });

  it('keeps header Shift+Arrow as column reordering', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" cell-selection reorderable .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    await focusByKeyboard(element.shadowRoot!.querySelector<HTMLElement>('[role="columnheader"][data-column-id="name"]')!);
    await sendKeys({ press: 'Shift+ArrowRight' });
    await element.updateComplete;
    expect(element.columnOrder[1]).to.equal('name');
  });
});

describe('data-grid cell clipboard', () => {
  it('copies the range as TSV and an HTML table, escaping formulas', async () => {
    const element = await editableGrid();
    element.data = [{ id: 1, name: '=SUM(A1)', qty: 3, done: false, size: 's' }, ...items().slice(1)];
    await element.updateComplete;
    element.cellRange = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'qty' } };
    await element.updateComplete;
    const copies: string[] = [];
    element.addEventListener('lr-copy', (event) => copies.push(event.detail.text));
    const event = clipboardEvent('copy');
    cell(element, 0, 0).dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(true);
    expect(event.clipboardData!.getData('text/plain')).to.equal("'=SUM(A1)\t3\r\nNut\t5");
    expect(event.clipboardData!.getData('text/html')).to.include('<td>Nut</td><td>5</td>');
    expect(copies).to.deep.equal(["'=SUM(A1)\t3\r\nNut\t5"]);
  });

  it('cuts by copying and clearing editable cells', async () => {
    const element = await editableGrid();
    element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 2, columnId: 'qty' } };
    await element.updateComplete;
    element.addEventListener('lr-copy', () => {
      element.cellRange = { anchor: { rowKey: 3, columnId: 'qty' }, focus: { rowKey: 3, columnId: 'qty' } };
    }, { once: true });
    const event = clipboardEvent('cut');
    cell(element, 0, 1).dispatchEvent(event);
    expect(event.clipboardData!.getData('text/plain')).to.equal('3\r\n5');
    expect(element.data.map((row) => row.qty)).to.deep.equal([null, null, 1]);
  });

  it('cuts the copied rectangle when a formatter moves the selection', async () => {
    let moveSelection: (() => void) | undefined;
    const element = await editableGrid({ columns: columns.map((column) => column.field === 'qty'
      ? { ...column, formatter: (value: unknown) => { moveSelection?.(); return String(value); } }
      : column) });
    element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 2, columnId: 'qty' } };
    await element.updateComplete;
    moveSelection = () => {
      moveSelection = undefined;
      element.cellRange = { anchor: { rowKey: 3, columnId: 'qty' }, focus: { rowKey: 3, columnId: 'qty' } };
    };
    const event = clipboardEvent('cut');
    cell(element, 0, 1).dispatchEvent(event);
    expect(event.clipboardData!.getData('text/plain')).to.equal('3\r\n5');
    expect(element.data.map((row) => row.qty)).to.deep.equal([null, null, 1]);
  });

  const cutModelChanges: Record<string, (element: LyraDataGrid<Item>) => void> = {
    'the data array': (element) => { element.data = [...element.data]; },
    'the row identity rule': (element) => { element.rowKey = (row) => row.id; },
    'the column setter': (element) => {
      element.columns = columns.map((column) => column.field === 'qty'
        ? { ...column, valueSetter: (row) => ({ ...row, qty: 99 }) }
        : column);
    },
    'editing permission': (element) => { element.editable = false; },
  };

  for (const [label, change] of Object.entries(cutModelChanges)) {
    it(`does not clear a native cut after a copy listener changes ${label}`, async () => {
      const element = await editableGrid();
      element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 2, columnId: 'qty' } };
      await element.updateComplete;
      const edits: string[] = [];
      element.addEventListener('lr-cell-edit-request', (event) => edits.push(event.detail.source));
      element.addEventListener('lr-copy', () => change(element), { once: true });

      const event = clipboardEvent('cut');
      cell(element, 0, 1).dispatchEvent(event);

      expect(event.clipboardData!.getData('text/plain')).to.equal('3\r\n5');
      expect(element.data.map((row) => row.qty)).to.deep.equal([3, 5, 1]);
      expect(edits).to.deep.equal([]);
    });
  }

  it('does not clear replacement rows when a native cut parser changes the data', async () => {
    let replaceRows: (() => void) | undefined;
    const element = await editableGrid({ columns: columns.map((column) => column.field === 'qty'
      ? { ...column, parseValue: () => { replaceRows?.(); return null; } }
      : column) });
    element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 2, columnId: 'qty' } };
    await element.updateComplete;
    replaceRows = () => {
      replaceRows = undefined;
      element.data = items().map((row, index) => ({ ...row, qty: 100 + index }));
    };
    const event = clipboardEvent('cut');
    cell(element, 0, 1).dispatchEvent(event);

    expect(event.clipboardData!.getData('text/plain')).to.equal('3\r\n5');
    expect(element.data.map((row) => row.qty)).to.deep.equal([100, 101, 102]);
  });

  it('does not run a cut setter after a request listener changes the columns', async () => {
    let setters = 0;
    const element = await editableGrid({ columns: columns.map((column) => column.field === 'qty'
      ? { ...column, valueSetter: (row) => { setters += 1; return { ...row, qty: null }; } }
      : column) });
    element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 2, columnId: 'qty' } };
    await element.updateComplete;
    element.addEventListener('lr-cell-edit-request', () => { element.columns = columns; }, { once: true });

    const event = clipboardEvent('cut');
    cell(element, 0, 1).dispatchEvent(event);

    expect(event.clipboardData!.getData('text/plain')).to.equal('3\r\n5');
    expect(element.data.map((row) => row.qty)).to.deep.equal([3, 5, 1]);
    expect(setters).to.equal(0);
  });

  async function cutThroughClipboard(
    element: LyraDataGrid<Item>,
    whilePending: () => void,
  ): Promise<string> {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let startWrite!: () => void;
    let completeWrite!: () => void;
    const started = new Promise<void>((resolve) => { startWrite = resolve; });
    const complete = new Promise<void>((resolve) => { completeWrite = resolve; });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText() { startWrite(); return complete; } },
    });
    try {
      await focusByKeyboard(cell(element, 0, 1));
      element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 2, columnId: 'qty' } };
      await element.updateComplete;
      const copied = oneEvent(element, 'lr-copy');
      const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';
      await sendKeys({ press: `${modifier}+x` });
      await started;
      whilePending();
      completeWrite();
      const event = await copied;
      // The cut continuation runs after copy notification and may schedule another update.
      await nextFrame();
      return event.detail.text;
    } finally {
      completeWrite();
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  }

  for (const [label, change] of Object.entries(cutModelChanges)) {
    it(`does not clear an asynchronous cut after ${label} changes`, async () => {
      const element = await editableGrid();
      const edits: string[] = [];
      element.addEventListener('lr-cell-edit-request', (event) => edits.push(event.detail.source));

      expect(await cutThroughClipboard(element, () => change(element))).to.equal('3\r\n5');
      expect(element.data.map((row) => row.qty)).to.deep.equal([3, 5, 1]);
      expect(edits).to.deep.equal([]);
    });
  }

  it('preserves borrowed row edits refreshed while an asynchronous cut is pending', async () => {
    const element = await editableGrid();
    const edits: string[] = [];
    element.addEventListener('lr-cell-edit-request', (event) => edits.push(event.detail.source));

    expect(await cutThroughClipboard(element, () => {
      element.data[0]!.qty = 99;
      element.requestUpdate();
    })).to.equal('3\r\n5');
    expect(element.data.map((row) => row.qty)).to.deep.equal([99, 5, 1]);
    expect(edits).to.deep.equal([]);
  });

  it('does not clear a native cut across a synchronous reconnect', async () => {
    const element = await editableGrid();
    element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 2, columnId: 'qty' } };
    await element.updateComplete;
    const container = element.parentNode!;
    element.addEventListener('lr-copy', () => {
      element.remove();
      container.appendChild(element);
    }, { once: true });
    const event = clipboardEvent('cut');
    cell(element, 0, 1).dispatchEvent(event);

    expect(event.clipboardData!.getData('text/plain')).to.equal('3\r\n5');
    expect(element.data.map((row) => row.qty)).to.deep.equal([3, 5, 1]);
  });

  it('clears only the copied cells when selection changes during an asynchronous cut', async () => {
    const element = await editableGrid();
    expect(await cutThroughClipboard(element, () => {
      element.cellRange = { anchor: { rowKey: 3, columnId: 'qty' }, focus: { rowKey: 3, columnId: 'qty' } };
    })).to.equal('3\r\n5');
    expect(element.data.map((row) => row.qty)).to.deep.equal([null, null, 1]);
  });

  it('pastes a TSV block from the active cell, clipping at the grid edge', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 1, 0));
    const sources: string[] = [];
    element.addEventListener('lr-cell-edit-request', (event) => sources.push(event.detail.source));
    expect(paste(element, cell(element, 1, 0), { 'text/plain': 'Pin\t9\r\nCog\t"1"\r\nOverflow\t0\r\n' })).to.equal(true);
    expect(sources).to.deep.equal(['paste']);
    expect(names(element)).to.deep.equal(['Bolt:3:false:s', 'Pin:9:true:l', 'Cog:1:false:null']);
  });

  it('fills the selected range with one pasted value and falls back to an HTML table', async () => {
    const element = await editableGrid();
    element.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 3, columnId: 'qty' } };
    await element.updateComplete;
    paste(element, cell(element, 0, 1), { 'text/plain': '8' });
    expect(element.data.map((row) => row.qty)).to.deep.equal([8, 8, 8]);
    element.cellRange = null;
    await focusByKeyboard(cell(element, 0, 0));
    const html = clipboardEvent('paste', { 'text/html': '<table><tr><td>Html</td><td>4</td></tr></table>' });
    // Only an engine exposing synthetic paste data can reach the HTML fallback.
    if (html.clipboardData!.getData('text/html')) {
      cell(element, 0, 0).dispatchEvent(html);
      expect(names(element)[0]).to.equal('Html:4:false:s');
    }
  });

  it('leaves clipboard events inside an open editor to the native control', async () => {
    const element = await editableGrid();
    expect(element.startEditing(1, 'name')).to.equal(true);
    await element.updateComplete;
    await nextFrame();
    const event = clipboardEvent('paste', { 'text/plain': 'x\ty' });
    editor(element)!.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(element.data[0]!.name).to.equal('Bolt');
  });
});

describe('data-grid cell range dragging', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('extends the range across cells with a mouse drag and focuses the last cell (RTL)', async () => {
    const element = await editableGrid();
    element.dir = 'rtl';
    await element.updateComplete;
    const changes: string[] = [];
    element.addEventListener('lr-cell-range-change', (event) => {
      const range = event.detail.range;
      changes.push(range ? `${range.anchor.rowKey}/${range.anchor.columnId}>${range.focus.rowKey}/${range.focus.columnId}` : 'null');
    });
    await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: center(cell(element, 1, 1)) });
    await sendMouse({ type: 'move', position: center(cell(element, 1, 2)) });
    await sendMouse({ type: 'up' });
    await element.updateComplete;
    expect(changes.at(-1)).to.equal('1/name>2/done');
    expect(element.cellRange).to.deep.equal({ anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'done' } });
    await waitUntil(() => element.shadowRoot!.activeElement === cell(element, 1, 2));
    expect(element.shadowRoot!.querySelector('[part="body"]')!.hasAttribute('data-cell-dragging')).to.equal(false);
  });

  it('auto-scrolls the virtualized body while the drag is held past its edge', async () => {
    const many: Item[] = Array.from({ length: 200 }, (_, index) => ({ id: index + 1, name: `Part ${index + 1}`, qty: index, done: false, size: null }));
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" cell-selection style="--max-height: 12rem" .columns=${columns} .data=${many}></lr-data-grid>
    `);
    const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const rect = body.getBoundingClientRect();
    await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: center(cell(element, 1, 0)) });
    await sendMouse({ type: 'move', position: [Math.round(rect.left + 20), Math.round(rect.bottom + 30)] });
    await waitUntil(() => body.scrollTop > 100, 'the body scrolls toward the pointer', { timeout: 5000 });
    await waitUntil(() => Number(element.cellRange?.focus.rowKey) > 8, 'the range follows the scroll', { timeout: 5000 });
    await sendMouse({ type: 'up' });
    await element.updateComplete;
    const focus = element.cellRange?.focus.rowKey;
    expect(body.hasAttribute('data-cell-dragging')).to.equal(false);
    // Virtual row measurement may still settle the scroll position; the drag itself has ended.
    await nextFrame();
    await nextFrame();
    expect(element.cellRange?.focus.rowKey, 'releasing the button ends the drag').to.equal(focus);
  });

  for (const reason of ['released outside', 'selection disabled'] as const) {
    it(`ends an active range drag when the next pointer move reports ${reason}`, async () => {
      const element = await editableGrid();
      const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      let pointerId = -1;
      body.addEventListener('pointerdown', event => { pointerId = event.pointerId; }, { once: true });
      await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: center(cell(element, 1, 1)) });
      expect(element.cellRange?.focus).to.deep.equal({ rowKey: 2, columnId: 'qty' });
      if (reason === 'selection disabled') element.cellSelection = false;
      body.dispatchEvent(new PointerEvent('pointermove', {
        pointerId, buttons: reason === 'released outside' ? 0 : 1, bubbles: true, composed: true,
      }));
      expect(body.hasAttribute('data-cell-dragging')).to.equal(false);
      element.cellSelection = true;
      const selection = element.cellRange;
      await sendMouse({ type: 'move', position: center(cell(element, 2, 2)) });
      expect(element.cellRange).to.deep.equal(selection);
      await sendMouse({ type: 'up' });
    });
  }

  it('ends a canceled drag cleanly without moving focus', async () => {
    const element = await editableGrid();
    const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    let pointerId = -1;
    body.addEventListener('pointerdown', (event) => { pointerId = event.pointerId; });
    await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: center(cell(element, 2, 1)) });
    await element.updateComplete;
    expect(element.cellRange?.focus).to.deep.equal({ rowKey: 3, columnId: 'qty' });
    body.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true, composed: true }));
    expect(body.hasAttribute('data-cell-dragging')).to.equal(false);
    await sendMouse({ type: 'move', position: center(cell(element, 1, 3)) });
    await element.updateComplete;
    expect(element.cellRange?.focus, 'moves after the cancel are ignored').to.deep.equal({ rowKey: 3, columnId: 'qty' });
    await sendMouse({ type: 'up' });
    expect(element.shadowRoot!.activeElement?.getAttribute('data-row-position')).to.equal('0');
  });

  it('leaves touch scrolling alone and never drags while editing', async () => {
    const element = await editableGrid();
    const target = cell(element, 0, 0);
    const [x, y] = center(cell(element, 2, 2));
    target.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true, composed: true }));
    target.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, pointerType: 'touch', isPrimary: true, buttons: 1, clientX: x, clientY: y, bubbles: true, composed: true }));
    expect(element.cellRange).to.equal(null);
    expect(element.startEditing(1, 'name')).to.equal(true);
    await element.updateComplete;
    await sendMouse({ type: 'move', position: center(cell(element, 1, 1)) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: center(cell(element, 2, 2)) });
    await sendMouse({ type: 'up' });
    await element.updateComplete;
    expect(element.cellRange).to.equal(null);
  });
});

describe('data-grid editing review regressions', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('keeps real clicks and double-clicks on their cell with cell-selection on', async () => {
    const element = await editableGrid();
    const clicks: string[] = [];
    element.addEventListener('lr-cell-click', (event) => clicks.push(`${event.detail.rowKey}/${event.detail.columnId}`));
    element.cellRange = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'qty' } };
    await element.updateComplete;
    await sendMouse({ type: 'click', position: center(cell(element, 2, 1)) });
    await element.updateComplete;
    expect(clicks).to.deep.equal(['3/qty']);
    expect(element.cellRange, 'a plain click collapses the range').to.equal(null);
    await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    // The test driver's mouse commands carry no click count, so the second click's dblclick is
    // dispatched where the browser targets it: the cell, which the press must not have retargeted.
    const pressed: string[] = [];
    element.shadowRoot!.addEventListener('click', (event) => pressed.push(String((event.target as Element).getAttribute('part'))), { once: true });
    await sendMouse({ type: 'click', position: center(cell(element, 0, 0)) });
    expect(pressed).to.deep.equal(['cell']);
    cell(element, 0, 0).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, detail: 2 }));
    await waitUntil(() => element.editingCell !== null, 'double-click opens the editor');
    expect(element.editingCell).to.deep.equal({ rowKey: 1, columnId: 'name' });
  });

  it('reports no cell click for a drag that leaves and returns to its cell', async () => {
    const element = await editableGrid();
    let clicks = 0;
    element.addEventListener('lr-cell-click', () => { clicks += 1; });
    await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: center(cell(element, 1, 1)) });
    await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
    await sendMouse({ type: 'up' });
    await element.updateComplete;
    expect(clicks).to.equal(0);
  });

  it('copies cells with the real Ctrl/Cmd+C and pastes them back with Ctrl/Cmd+V', async () => {
    const element = await editableGrid();
    const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';
    // Test pages share the clipboard of the browser, so another page could change it between the two
    // keys. This one keeps what the grid writes, and the real paste event reads it back.
    let clipboard = '';
    await withClipboard({ writeText: async (text: string) => { clipboard = text; } }, async () => {
      await focusByKeyboard(cell(element, 0, 0));
      await sendKeys({ press: 'Shift+ArrowRight' });
      const copied = oneEvent(element, 'lr-copy');
      await sendKeys({ press: `${modifier}+c` });
      expect((await copied).detail.text).to.equal('Bolt\t3');
      expect(clipboard, 'the key writes the cells').to.equal('Bolt\t3');
      // Escape collapses the copied range so the paste lands at the newly focused cell.
      await sendKeys({ press: 'Escape' });
      await focusByKeyboard(cell(element, 2, 0));
      let pasted = false;
      const onPaste = (event: Event) => {
        pasted = true;
        Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? clipboard : '') } });
      };
      window.addEventListener('paste', onPaste, { capture: true, once: true });
      try {
        await sendKeys({ press: `${modifier}+v` });
        await waitUntil(() => pasted, 'the key makes the browser paste');
      } finally {
        window.removeEventListener('paste', onPaste, true);
      }
      await element.updateComplete;
      expect(names(element)[2]).to.equal('Bolt:3:false:null');
    });
  });

  it('keeps rows past max-rows when an edit commits', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable max-rows="2" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    let data: readonly Item[] = [];
    element.addEventListener('lr-cell-edit', (event) => { data = event.detail.data; });
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText('Washer')).to.equal(1);
    expect(data.map((row) => row.name)).to.deep.equal(['Washer', 'Nut', 'Gear']);
    element.maxRows = 10;
    element.data = data;
    await element.updateComplete;
    expect(element.data.map((row) => row.name)).to.deep.equal(['Washer', 'Nut', 'Gear']);
  });

  it('does not let undo overwrite a value an external refresh changed', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 0, 0));
    element.pasteText('Edited');
    element.data = items().map((row) => (row.id === 1 ? { ...row, name: 'Server' } : row));
    await element.updateComplete;
    expect(element.undo()).to.equal(false);
    expect(element.data[0]!.name).to.equal('Server');
    expect(element.canUndo, 'the stale step is dropped').to.equal(false);
  });

  it('runs a mutating valueSetter only on a copy and only after the request is accepted', async () => {
    const mutating: DataGridColumn<Item>[] = [{ id: 'name', label: 'Name', value: (row) => row.name, valueSetter: (row, value) => {
      row.name = String(value);
      return row;
    } }];
    const source = items();
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable .columns=${mutating} .data=${source}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 0, 0));
    const veto = (event: Event): void => event.preventDefault();
    element.addEventListener('lr-cell-edit-request', veto);
    expect(element.pasteText('Vetoed')).to.equal(0);
    expect(source[0]!.name, 'a vetoed edit never reaches the caller row').to.equal('Bolt');
    element.removeEventListener('lr-cell-edit-request', veto);
    expect(element.pasteText('Accepted')).to.equal(1);
    expect(element.data[0]!.name).to.equal('Accepted');
    expect(source[0]!.name, 'the setter ran on a copy').to.equal('Bolt');
  });

  it('round-trips formula-escaped text and locale numbers through copy and paste', async () => {
    const element = await editableGrid();
    element.lang = 'de';
    element.data = [{ id: 1, name: '=SUM(A1)', qty: 1234.5, done: false, size: 's' }, ...items().slice(1)];
    element.cellRange = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 1, columnId: 'qty' } };
    await element.updateComplete;
    const event = clipboardEvent('copy');
    cell(element, 0, 0).dispatchEvent(event);
    const text = event.clipboardData!.getData('text/plain');
    expect(text).to.equal("'=SUM(A1)\t1234,5");
    element.cellRange = null;
    await focusByKeyboard(cell(element, 1, 0));
    expect(element.pasteText(text)).to.equal(2);
    expect(element.data[1]!.name).to.equal('=SUM(A1)');
    expect(element.data[1]!.qty).to.equal(1234.5);
  });

  it('returns focus to the cell when editing ends from code or Tab reaches the row edge', async () => {
    const element = await editableGrid();
    const focused = (): string => {
      const active = element.shadowRoot!.activeElement;
      return active ? `${active.getAttribute('data-row-position')}:${active.getAttribute('data-column-position')}` : 'none';
    };
    expect(element.startEditing(1, 'name')).to.equal(true);
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    expect(element.stopEditing({ cancel: true })).to.equal(true);
    await waitUntil(() => focused() === '0:0', 'stopEditing() hands focus back to the cell');
    expect(element.startEditing(2, 'name')).to.equal(true);
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    await sendKeys({ press: 'Shift+Tab' });
    await waitUntil(() => focused() === '1:0', 'Shift+Tab at the row start commits and stays on the cell');
    expect(element.editingCell).to.equal(null);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => focused() === '1:1', 'Tab commits and moves to the next cell');
  });

  it('keeps the draft when the edited row scrolls out of the virtual window', async () => {
    const many: Item[] = Array.from({ length: 200 }, (_, index) => ({ id: index + 1, name: `Part ${index + 1}`, qty: index, done: false, size: null }));
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable style="--max-height: 12rem" .columns=${columns} .data=${many}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'name')).to.equal(true);
    await waitUntil(() => editor(element) !== null && element.shadowRoot!.activeElement === editor(element));
    await sendKeys({ type: 'X' });
    const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    // A native wheel starts a new user scroll after typing into the focused editor.
    try {
      await hoverUntilMatched(body, 'the pointer reaches the scrollable grid body');
      await sendWheel({ deltaX: 0, deltaY: 4000 });
      await waitUntil(() => body.scrollTop > body.clientHeight && editor(element) === null, 'the editing row unmounts');
    } finally { await resetMouse(); }
    await element.updateComplete;
    expect(element.editingCell).to.deep.equal({ rowKey: 1, columnId: 'name' });
    expect(element.shadowRoot!.activeElement?.getAttribute('part')).to.equal('body');
    expect(element.data[0]!.name).to.equal('Part 1');
    body.scrollTop = 0;
    await waitUntil(() => editor(element) !== null, 'the editor returns');
    // Typing replaced the selected text; the draft survived the unmount.
    expect((editor(element) as HTMLInputElement).value).to.equal('X');
  });

  it('labels the empty select choice', async () => {
    const element = await editableGrid();
    expect(element.startEditing(3, 'size')).to.equal(true);
    await element.updateComplete;
    expect(editor(element)!.querySelector('option')!.textContent).to.equal('No value');
  });

  it('leaves Delete and Ctrl+Z to the page when there is nothing to clear or undo', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 0, 4));
    const prevented: string[] = [];
    element.addEventListener('keydown', (event) => { if (event.defaultPrevented) prevented.push(event.key); });
    await sendKeys({ press: 'Delete' });
    await sendKeys({ press: 'Control+z' });
    expect(prevented).to.deep.equal([]);
  });
});

describe('data-grid editing module failures', () => {
  it('reports a failed editing import once and stays read-only until re-enabled', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    let attempts = 0;
    (element as unknown as { loadEditing(): Promise<unknown> }).loadEditing = () => {
      attempts += 1;
      return Promise.reject(new Error('offline'));
    };
    let errors = 0;
    let generic = 0;
    element.addEventListener('lr-editing-error', (event) => { errors += 1; expect(event.detail).to.equal(null); });
    element.addEventListener('lr-error', () => { generic += 1; });
    element.editable = true;
    await element.updateComplete;
    element.requestUpdate();
    await element.updateComplete;
    expect(attempts).to.equal(1);
    expect(errors).to.equal(1);
    expect(generic).to.equal(0);
    expect(element.startEditing(1, 'name')).to.equal(false);
    expect(cell(element, 0, 0).getAttribute('part')).to.equal('cell');
    element.editable = false;
    await element.updateComplete;
    element.editable = true;
    await element.updateComplete;
    expect(attempts).to.equal(2);
  });

  it('stays inert when editable is cleared while the module loads', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    element.editable = true;
    await nextFrame();
    element.editable = false;
    await element.updateComplete;
    expect(element.startEditing(1, 'name')).to.equal(false);
    expect(element.pasteText('X')).to.equal(0);
    expect(cell(element, 0, 0).getAttribute('part')).to.equal('cell');
    expect(cell(element, 0, 0).hasAttribute('aria-readonly')).to.equal(false);
  });
});

describe('data-grid spreadsheet editing contracts', () => {
  it('applies a mixed paste using per-row permissions, conversion and validation', async () => {
    const custom: DataGridColumn<Item>[] = [{
      field: 'name', label: 'Name',
      editable: (row) => {
        if (row.id === 3) throw new Error('Permission unavailable');
        return row.id === 1;
      },
      parseValue: (text, row) => `${row.id}-${text.trim()}`,
    }, {
      field: 'qty', label: 'Quantity',
      parseValue: (text) => {
        if (!/^\d+$/.test(text)) throw new Error('Expected digits');
        return Number(text);
      },
      validate: (value) => {
        if (value === 0) throw new Error('Unavailable');
        return true;
      },
    }];
    const element = await editableGrid({ columns: custom, strings: { valueInvalid: 'Check the value' } });
    const invalid: string[] = [];
    element.addEventListener('lr-cell-edit-invalid', (event) => {
      for (const cell of event.detail.rejected) invalid.push(`${cell.rowKey}/${cell.columnId}: ${cell.message}`);
    });
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText(' Pin \t8\nnew\tbad\nnew\t0')).to.equal(2);
    expect(element.data.map(({ name, qty }) => [name, qty])).to.deep.equal([['1-Pin', 8], ['Nut', 5], ['Gear', 1]]);
    expect(invalid).to.deep.equal(['2/qty: Check the value', '3/qty: Check the value']);
    expect(element.undo()).to.equal(true);
    expect(element.data).to.deep.equal(items());
  });

  it('parses checkbox text and select labels and leaves invalid choices unchanged', async () => {
    const element = await editableGrid();
    const rejected: string[] = [];
    element.addEventListener('lr-cell-edit-invalid', (event) => {
      for (const cell of event.detail.rejected) rejected.push(`${cell.rowKey}/${cell.columnId}`);
    });
    await focusByKeyboard(cell(element, 0, 2));
    expect(element.pasteText('YES\tLarge\n0\t\nunknown\tMissing')).to.equal(4);
    expect(element.data.map(({ done, size }) => [done, size])).to.deep.equal([[true, 'l'], [false, null], [false, null]]);
    expect(rejected).to.deep.equal(['3/done', '3/size']);
  });

  it('preserves ISO date strings and Date-valued cells while rejecting impossible dates', async () => {
    const element = await editableGrid({
      columns: [{ field: 'due', label: 'Due', editor: 'date' }],
      data: items().map((row, i) => ({ ...row, due: i === 1 ? new Date(2024, 0, 1) : '2024-01-01' })),
    });
    await focusByKeyboard(cell(element, 0, 0));
    const rejected: unknown[] = [];
    element.addEventListener('lr-cell-edit-invalid', (event) => {
      rejected.push(...event.detail.rejected.map((cell) => cell.value));
    });
    expect(element.pasteText('2024-02-29\n2024-02-29\n2024-02-30')).to.equal(2);
    expect(element.data.map((row) => row.due)).to.deep.equal(['2024-02-29', new Date(2024, 1, 29), '2024-01-01']);
    expect(rejected).to.deep.equal(['2024-02-30']);
    expect(element.pasteText('invalid\n""')).to.equal(1);
    expect(element.data[1]?.due).to.equal(null);
    expect(rejected).to.deep.equal(['2024-02-30', 'invalid']);
    expect(element.startEditing(1, 'due')).to.equal(true);
    await element.updateComplete;
    expect((editor(element) as HTMLInputElement).type).to.equal('date');
    expect(editor(element)?.value).to.equal('2024-02-29');
  });

  it('copies offscreen cells across group headings and pastes only into expanded rows', async () => {
    const data = Array.from({ length: 122 }, (_, index) => ({
      id: index + 1, name: `Part ${index + 1}`, size: index < 120 ? 's' : index === 120 ? 'm' : 'l',
      qty: index, done: false,
    }));
    const element = await editableGrid({ data, columns: [columns[0]!, columns[3]!], groupBy: 'size' });
    const toggles = () => element.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="group-row"] [part="expand-button"]');
    toggles()[1]!.click();
    await element.updateComplete;
    toggles()[0]!.click();
    await element.updateComplete;
    const renderedNames = element.shadowRoot!.querySelectorAll('[role="gridcell"][data-column-id="name"]');
    expect(renderedNames.length).to.be.lessThan(120);
    const copies: string[] = [];
    element.addEventListener('lr-copy', (event) => copies.push(event.detail.text));
    await focusByKeyboard(cell(element, 1, 0));
    await sendKeys({ press: `${navigator.platform.includes('Mac') ? 'Meta' : 'Control'}+a` });
    expect(element.cellRange?.focus.rowKey).to.equal(121);
    expect(element.copySelectedCells()).to.equal(242);
    await waitUntil(() => copies.length > 0);
    expect(copies[0]!.split('\r\n')).to.deep.equal(data.slice(0, 121).map((row) => `${row.name}\t${row.size}`));
    element.cellRange = { anchor: { rowKey: 120, columnId: 'name' }, focus: { rowKey: 121, columnId: 'name' } };
    expect(element.pasteText('Small\nMedium\nHidden')).to.equal(2);
    expect(element.data.slice(-3).map((row) => row.name)).to.deep.equal(['Small', 'Medium', 'Part 122']);
  });

  it('keeps the original row when a setter fails and commits other accepted cells', async () => {
    const element = await editableGrid({
      columns: [{
        field: 'name', label: 'Name',
        valueSetter: (row, value) => {
          row.name = String(value);
          if (row.id === 1) throw new Error('Part is locked');
          return row;
        },
      }],
    });
    const original = element.data;
    const edits: DataGridCellEditDetail<Item>[] = [];
    element.addEventListener('lr-cell-edit', (event) => edits.push(event.detail));
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText('Changed')).to.equal(0);
    expect(edits.length).to.equal(0);
    expect(element.canUndo).to.equal(false);
    expect(element.pasteText('Changed\nAccepted')).to.equal(1);
    expect(edits[0]?.changes.map((change) => change.rowKey)).to.deep.equal([2]);
    expect(original.map((row) => row.name)).to.deep.equal(['Bolt', 'Nut', 'Gear']);
    expect(element.data.map((row) => row.name)).to.deep.equal(['Bolt', 'Accepted', 'Gear']);
    expect(element.undo()).to.equal(true);
    expect(element.data).to.deep.equal(original);
  });

  it('forgets both committed and reverted batches when the caller clears history', async () => {
    const element = await editableGrid();
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText('First')).to.equal(1);
    expect(element.pasteText('Second')).to.equal(1);
    expect(element.undo()).to.equal(true);
    expect(element.canUndo && element.canRedo).to.equal(true);
    element.clearEditHistory();
    expect(element.canUndo || element.canRedo).to.equal(false);
    expect(element.redo()).to.equal(false);
    expect(element.undo()).to.equal(false);
    expect(element.data[0]?.name).to.equal('First');
  });
});

it('redoes only the rows actually reverted when an external refresh changes part of a pasted batch', async () => {
  const element = await editableGrid();
  await focusByKeyboard(cell(element, 0, 0));
  expect(element.pasteText('First edit\nSecond edit')).to.equal(2);
  element.data = element.data.map(row => row.id === 2 ? { ...row, name: 'Nut' } : row);
  await element.updateComplete;
  const changes: Array<[string, readonly (string | number)[]]> = [];
  element.addEventListener('lr-cell-edit', event => changes.push([
    event.detail.source, event.detail.changes.map(change => change.rowKey),
  ]));
  expect(element.undo()).to.equal(true);
  expect(element.data.map(row => row.name)).to.deep.equal(['Bolt', 'Nut', 'Gear']);
  expect(element.redo()).to.equal(true);
  expect(element.data.map(row => row.name)).to.deep.equal(['First edit', 'Nut', 'Gear']);
  expect(changes).to.deep.equal([['undo', [1]], ['redo', [1]]]);
});

it('undoes and redoes the value that a normalizing setter actually stored', async () => {
  const writes: unknown[] = [];
  const element = await editableGrid({ columns: [{
    field: 'name', label: 'Name', valueSetter: (row, value) => {
      writes.push(value);
      return { ...row, name: String(value).trim() };
    },
  }] });
  await focusByKeyboard(cell(element, 0, 0));
  expect(element.pasteText('  New part  ')).to.equal(1);
  expect(element.data[0]!.name).to.equal('New part');
  expect(element.undo()).to.equal(true);
  expect(element.data[0]!.name).to.equal('Bolt');
  expect(element.redo()).to.equal(true);
  expect(element.data[0]!.name).to.equal('New part');
  expect(writes).to.deep.equal(['  New part  ', 'Bolt', '  New part  ']);
});

it('preserves a replacement dataset published while a computed column reads the committed row', async () => {
  const element = await editableGrid();
  const replacement = items().map(row => ({ ...row, name: 'External ' + row.id }));
  let published = false;
  element.columns = [{
    field: 'name', label: 'Name',
    value(row) {
      if (row.name === 'Edited' && !published && element.data[0]?.name !== 'Edited') {
        published = true;
        element.data = replacement;
      }
      return row.name;
    },
    valueSetter: (row, value) => ({ ...row, name: String(value) }),
  }];
  await element.updateComplete;
  await focusByKeyboard(cell(element, 0, 0));
  const edits: string[] = [];
  element.addEventListener('lr-cell-edit', event => edits.push(event.detail.source));
  expect(element.pasteText('Edited')).to.equal(0);
  await element.updateComplete;
  expect(published).to.equal(true);
  expect(element.data.map(row => row.name)).to.deep.equal(['External 1', 'External 2', 'External 3']);
  expect(edits).to.deep.equal([]);
  expect(element.canUndo).to.equal(false);
});

it('keeps usable select choices when imported options are malformed or unreadable', async () => {
  const options = [null, { value: NaN, label: 'Invalid' }, { value: false, label: 17 },
    { value: 's', label: 'Small' }, { value: 'l', label: 'Large' },
    { get value() { throw new Error('Unavailable option'); } }, { value: 'x', label: 'Extra' }];
  const element = await editableGrid({ columns: [{
    field: 'size', label: 'Size', editor: 'select', editorOptions: options as unknown as DataGridColumn<Item>['editorOptions'],
  }] });
  expect(element.startEditing(1, 'size')).to.equal(true);
  await element.updateComplete;
  const select = editor(element) as HTMLSelectElement;
  expect(Array.from(select.options, option => option.textContent?.trim())).to.include.members(['Small', 'Large']);
  expect(Array.from(select.options, option => option.textContent?.trim()).filter(label => label === 'Invalid' || label === 'Extra')).to.deep.equal([]);
  element.stopEditing({ cancel: true });
  await element.updateComplete;
  element.cellRange = { anchor: { rowKey: 1, columnId: 'size' }, focus: { rowKey: 1, columnId: 'size' } };
  expect(element.pasteText('Large')).to.equal(1);
  expect(element.data[0]?.size).to.equal('l');
  expect(element.pasteText('Extra')).to.equal(0);
});

it('pastes sorted sort-key values against the initial visible order and preserves source order', async () => {
  const element = await editableGrid({ columns: [{ field: 'qty', label: 'Quantity', editor: 'number', sortable: true }],
    sort: [{ id: 'qty', desc: false }] });
  const changed: Array<readonly (string | number)[]> = [];
  element.addEventListener('lr-cell-edit', event => changed.push(event.detail.changes.map(change => change.rowKey)));
  await focusByKeyboard(cell(element, 0, 0));
  expect(element.pasteText('90\n80')).to.equal(2);
  await element.updateComplete;
  expect(changed).to.deep.equal([[3, 1]]);
  expect(element.data.map(row => [row.id, row.qty])).to.deep.equal([[1, 80], [2, 5], [3, 90]]);
  expect(cell(element, 0, 0).textContent?.trim()).to.equal('5');
  element.data = element.data.filter(row => row.id !== 3);
  await element.updateComplete;
  expect(element.undo()).to.equal(true);
  expect(element.data.map(row => [row.id, row.qty])).to.deep.equal([[1, 3], [2, 5]]);
  expect(changed[1]).to.deep.equal([1]);
});
