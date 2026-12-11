import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import '../../lr-data-grid.js';
import { dataGrid } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

interface Item {
  id: number;
  name: string;
  qty: number | null;
  size?: string | null;
  due?: Date | null;
}

const columns: DataGridColumn<Item>[] = [
  { field: 'name', label: 'Name' },
  { field: 'qty', label: 'Quantity', editor: 'number' },
];

const items = (): Item[] => [
  { id: 1, name: 'Bolt', qty: 3 },
  { id: 2, name: 'Nut', qty: 5 },
  { id: 3, name: 'Gear', qty: 1 },
];

const modifier = navigator.platform.includes('Mac') ? 'Meta' : 'Control';

function cell(element: LyraDataGrid<Item>, row: number, column: number): HTMLElement {
  const found = element.shadowRoot!.querySelector<HTMLElement>(
    `[role="gridcell"][data-row-position="${row}"][data-column-position="${column}"]`,
  );
  if (!found) throw new Error(`Missing cell ${row}:${column}`);
  return found;
}

function center(element: HTMLElement): [number, number] {
  const rect = element.getBoundingClientRect();
  return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
}

function names(element: LyraDataGrid<Item>): string[] {
  return element.data.map((row) => `${row.name}:${row.qty}`);
}

async function twoGrids(secondEditable: boolean): Promise<[LyraDataGrid<Item>, LyraDataGrid<Item>]> {
  const wrapper = await fixture(html`<div>
    <lr-data-grid label="A" row-key="id" editable cell-selection .columns=${columns} .data=${items()}></lr-data-grid>
    <lr-data-grid label="B" row-key="id" ?editable=${secondEditable} cell-selection .columns=${columns} .data=${items()}></lr-data-grid>
  </div>`);
  const [first, second] = [...wrapper.querySelectorAll('lr-data-grid')] as unknown as LyraDataGrid<Item>[];
  await first!.updateComplete;
  await second!.updateComplete;
  return [first!, second!];
}

describe('data-grid editing second review', () => {
  afterEach(async () => {
    await resetMouse();
  });

  for (const secondEditable of [true, false]) {
    it(`keeps clipboard commands with the grid that owns the focused cell (second grid ${secondEditable ? 'editable' : 'read-only'})`, async () => {
      const [first, second] = await twoGrids(secondEditable);
      first.cellRange = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'qty' } };
      await first.updateComplete;
      // Copy on the second grid copies its own active cell, never the first grid's range.
      const transfer = new DataTransfer();
      const copy = new ClipboardEvent('copy', { clipboardData: transfer, bubbles: true, cancelable: true, composed: true });
      await focusByKeyboard(cell(second, 2, 0));
      cell(second, 2, 0).dispatchEvent(copy);
      expect(copy.clipboardData!.getData('text/plain')).to.equal('Gear');
      // A real paste into the second grid lands there (or nowhere when it is read-only).
      await focusByKeyboard(cell(second, 0, 0));
      await sendKeys({ press: `${modifier}+c` });
      await nextFrame();
      await focusByKeyboard(cell(second, 1, 0));
      await sendKeys({ press: `${modifier}+v` });
      await nextFrame();
      await second.updateComplete;
      expect(names(first), 'the first grid is untouched').to.deep.equal(['Bolt:3', 'Nut:5', 'Gear:1']);
      expect(names(second)).to.deep.equal(secondEditable ? ['Bolt:3', 'Bolt:5', 'Gear:1'] : ['Bolt:3', 'Nut:5', 'Gear:1']);
    });
  }

  it('treats the click that ends a drag as no cell click, and the next real click collapses the range', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" cell-selection .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    const clicks: string[] = [];
    element.addEventListener('lr-cell-click', (event) => clicks.push(`${event.detail.rowKey}`));
    await sendMouse({ type: 'move', position: center(cell(element, 0, 0)) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: center(cell(element, 1, 1)) });
    // An engine may aim the drag's trailing click at the release cell, in the same task as the
    // release; model that with a click dispatched from the pointerup itself.
    window.addEventListener('pointerup', () => {
      cell(element, 1, 1).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
    }, { once: true });
    await sendMouse({ type: 'up' });
    await element.updateComplete;
    expect(element.cellRange).to.deep.equal({ anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 2, columnId: 'qty' } });
    expect(clicks, 'the drag click is no cell activation').to.deep.equal([]);
    expect(element.cellRange, 'the drag click keeps the range').to.not.equal(null);
    await sendMouse({ type: 'click', position: center(cell(element, 2, 0)) });
    await element.updateComplete;
    expect(clicks).to.deep.equal(['3']);
    expect(element.cellRange, 'the next real click collapses the range').to.equal(null);
  });

  it('adds and removes its document clipboard listeners with editing, also when disabled mid-load', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    const listeners = new Set<EventListenerOrEventListenerObject>();
    const add = document.addEventListener;
    const remove = document.removeEventListener;
    document.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
      if (type === 'paste' && listener) listeners.add(listener);
      add.call(document, type, listener as EventListenerOrEventListenerObject, options);
    }) as typeof document.addEventListener;
    document.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) => {
      if (type === 'paste' && listener) listeners.delete(listener);
      remove.call(document, type, listener as EventListenerOrEventListenerObject, options);
    }) as typeof document.removeEventListener;
    try {
      element.editable = true;
      await element.updateComplete;
      expect(listeners.size, 'listening while editable').to.equal(1);
      element.editable = false;
      await element.updateComplete;
      expect(listeners.size, 'released when editing turns off').to.equal(0);
      element.cellSelection = true;
      element.cellSelection = false;
      await element.updateComplete;
      await nextFrame();
      expect(listeners.size, 'nothing left after a mid-load disable').to.equal(0);
    } finally {
      document.addEventListener = add;
      document.removeEventListener = remove;
    }
  });

  it('copies the selected rows with Ctrl/Cmd+C when there is no cell range', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable cell-selection selectable="multiple" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    element.selectedRowKeys = [2];
    await element.updateComplete;
    const copies: string[] = [];
    element.addEventListener('lr-copy', (event) => copies.push(event.detail.text));
    await focusByKeyboard(cell(element, 0, 0));
    await sendKeys({ press: `${modifier}+c` });
    await waitUntil(() => copies.length > 0, 'the copy settles', { timeout: 3000 });
    expect(copies[0]).to.equal('Name\tQuantity\r\nNut\t5');
  });

  it('keeps a pasted apostrophe that guards no formula, and round-trips ISO dates', async () => {
    const dated: DataGridColumn<Item>[] = [...columns, { field: 'due', label: 'Due', editor: 'date' }];
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable cell-selection .columns=${dated}
        .data=${items().map((row) => ({ ...row, due: new Date(2026, 0, row.id) }))}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 0, 0));
    expect(element.pasteText("'hello")).to.equal(1);
    expect(element.data[0]!.name).to.equal("'hello");
    element.cellRange = { anchor: { rowKey: 1, columnId: 'due' }, focus: { rowKey: 1, columnId: 'due' } };
    await element.updateComplete;
    const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true, composed: true });
    cell(element, 0, 2).dispatchEvent(copy);
    expect(copy.clipboardData!.getData('text/plain')).to.equal('2026-01-01');
    element.cellRange = null;
    await focusByKeyboard(cell(element, 2, 2));
    expect(element.pasteText('2026-01-01')).to.equal(1);
    const due = element.data[2]!.due!;
    expect([due.getFullYear(), due.getMonth(), due.getDate()]).to.deep.equal([2026, 0, 1]);
  });

  it('labels the empty select choice with its own localized string', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable
        .columns=${[{ field: 'size', label: 'Size', editor: 'select', editorOptions: [{ value: 's', label: 'Small' }] }] as DataGridColumn<Item>[]}
        .data=${items()}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    const option = element.shadowRoot!.querySelector('[part="cell-editor"] option')!;
    expect(option.textContent).to.equal('No value');
    element.strings = { dataGridEditorNoValue: 'Kein Wert' };
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="cell-editor"] option')!.textContent).to.equal('Kein Wert');
  });

  it('clears cut cells only after the clipboard write succeeds', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable cell-selection .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let release: (() => void) | undefined;
    let fail: ((error: Error) => void) | undefined;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => new Promise<void>((resolve, reject) => { release = resolve; fail = reject; }) },
    });
    try {
      await focusByKeyboard(cell(element, 0, 1));
      await sendKeys({ press: `${modifier}+x` });
      await nextFrame();
      expect(element.data[0]!.qty, 'nothing is cleared while the write is pending').to.equal(3);
      release!();
      await waitUntil(() => element.data[0]!.qty === null, 'the cut clears after the write');
      // The legacy copy fallback must fail too, so the write as a whole fails.
      const execCommand = document.execCommand;
      document.execCommand = () => false;
      await focusByKeyboard(cell(element, 1, 1));
      await sendKeys({ press: `${modifier}+x` });
      await nextFrame();
      fail!(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
      await new Promise((resolve) => setTimeout(resolve, 50));
      document.execCommand = execCommand;
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(element.data[1]!.qty, 'a failed write clears nothing').to.equal(5);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
