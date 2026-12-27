import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import '../../lr-data-grid.js';
import { dataGrid } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';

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

function names(element: LyraDataGrid<Item>): string[] {
  return element.data.map((row) => `${row.name}:${row.qty}`);
}

/** Gives a paste event its own text. Test pages share the clipboard of the browser, so another page can
 *  replace the content of a real one between two reads. */
function carry(event: Event, text: string): void {
  Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? text : '') } });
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
      let pastes = 0;
      const onPaste = (event: Event) => { pastes += 1; carry(event, 'Bolt'); };
      window.addEventListener('paste', onPaste, { capture: true, once: true });
      try {
        await sendKeys({ press: `${modifier}+v` });
        await waitUntil(() => pastes > 0, 'the key makes the browser paste');
      } finally {
        window.removeEventListener('paste', onPaste, true);
      }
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
    const pageClicks: Event[] = [];
    element.parentNode!.addEventListener('click', (event) => pageClicks.push(event));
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
    // The real release may add its own click on the captured body; the modelled one is the drag click.
    expect(pageClicks.filter(event => !event.isTrusted), 'nor does it reach a listener above the grid').to.have.length(0);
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

describe('data-grid inline editor values, lifecycle, ranges and drag', () => {
  afterEach(async () => {
    await resetMouse();
  });

  const sizes: DataGridColumn<Item>[] = [
    { field: 'name', label: 'Name' },
    { field: 'size', label: 'Size', editor: 'select', editorOptions: [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }] },
  ];

  it('commits unmodified exponent numbers, normalizes negative zero, and keeps the select choice live', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable .columns=${[...columns, ...sizes.slice(1)]}
        .data=${[{ id: 1, name: 'Bolt', qty: 1e-7, size: 'xl' }, { id: 2, name: 'Nut', qty: 1e21, size: null }, { id: 3, name: 'Gear', qty: 2 }]}></lr-data-grid>
    `);
    for (const key of [1, 2]) {
      expect(element.startEditing(key, 'qty')).to.equal(true);
      await element.updateComplete;
      expect(element.stopEditing(), `row ${key} keeps its exponent value`).to.equal(true);
      await element.updateComplete;
    }
    expect(element.data.map((row) => row.qty)).to.deep.equal([1e-7, 1e21, 2]);

    expect(element.startEditing(3, 'qty')).to.equal(true);
    await element.updateComplete;
    const editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    editor.value = '-0';
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(element.stopEditing()).to.equal(true);
    expect(Object.is(element.data[2]!.qty, 0)).to.equal(true);

    // An unlisted current value stays selected (and unchanged on commit) instead of masquerading as
    // "No value", so choosing "No value" is a real change.
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    let select = element.shadowRoot!.querySelector<HTMLSelectElement>('[part="cell-editor"]')!;
    expect(select.value).to.equal('xl');
    expect(element.stopEditing()).to.equal(true);
    await element.updateComplete;
    expect(element.data[0]!.size).to.equal('xl');
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    select = element.shadowRoot!.querySelector<HTMLSelectElement>('[part="cell-editor"]')!;
    select.value = '';
    select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(select.value).to.equal('');
    expect(element.stopEditing()).to.equal(true);
    expect(element.data[0]!.size).to.equal(null);
  });

  it('offers an explicit empty option once instead of adding the generic "No value" choice', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable
        .columns=${[{ field: 'size', label: 'Size', editor: 'select', editorOptions: [{ value: '', label: 'None' }, { value: 's', label: 'Small' }] }] as DataGridColumn<Item>[]}
        .data=${[{ id: 1, name: 'Bolt', qty: 1, size: 's' }]}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    const options = [...element.shadowRoot!.querySelectorAll<HTMLOptionElement>('[part="cell-editor"] option')];
    expect(options.map((option) => `${option.value}:${option.textContent}`)).to.deep.equal([':None', 's:Small']);
    const select = element.shadowRoot!.querySelector<HTMLSelectElement>('[part="cell-editor"]')!;
    select.value = '';
    select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(element.stopEditing()).to.equal(true);
    expect(element.data[0]!.size).to.equal('');
  });

  it('does not resurrect an invalid editor that a listener closed, nor steal focus a listener moved', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-data-grid label="Parts" row-key="id" editable .columns=${columns} .data=${items()}></lr-data-grid>
      <button type="button">Outside</button>
    </div>`);
    const element = wrapper.querySelector('lr-data-grid') as unknown as LyraDataGrid<Item>;
    const outside = wrapper.querySelector('button')!;
    await element.updateComplete;
    expect(element.startEditing(1, 'qty')).to.equal(true);
    await element.updateComplete;
    let editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    editor.value = 'abc';
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    const disable = (): void => { element.editable = false; };
    element.addEventListener('lr-cell-edit-invalid', disable, { once: true });
    expect(element.stopEditing()).to.equal(false);
    expect(element.editingCell).to.equal(null);
    element.editable = true;
    await element.updateComplete;

    await focusByKeyboard(cell(element, 1, 1));
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    expect(element.shadowRoot!.activeElement === editor).to.equal(true);
    element.addEventListener('lr-cell-edit', () => outside.focus(), { once: true });
    await sendKeys({ type: '9' });
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    await nextFrame();
    expect(element.data[1]!.qty).to.equal(9);
    expect(document.activeElement === outside, 'the listener keeps the focus it moved').to.equal(true);
  });

  it('opens the next editor on the committed row after the previous commit re-sorts rows', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable .columns=${columns} .data=${items()}
        .sort=${[{ id: 'qty', desc: false }]}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'qty')).to.equal(true);
    await element.updateComplete;
    const editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    editor.value = '10';
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    // Reopening the cell commits the draft first, which replaces the row and moves it to the end of
    // the sort; the new editor opens on the committed row there, seeded from its committed value.
    expect(element.startEditing(1, 'qty')).to.equal(true);
    await element.updateComplete;
    expect(element.data[0]!.qty).to.equal(10);
    const reopened = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    expect(reopened.value).to.equal('10');
    const host = reopened.closest('[role="gridcell"]')!;
    expect(host.getAttribute('data-row-position')).to.equal('2');
    expect(host.getAttribute('tabindex')).to.equal('0');
  });

  it('reports no lr-editing-error when the editing chunk fails after the grid disconnected', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    let rejectLoad: ((error: Error) => void) | undefined;
    (element as unknown as { loadEditing(): Promise<never> }).loadEditing = () =>
      new Promise<never>((_resolve, reject) => { rejectLoad = reject; });
    let errors = 0;
    element.addEventListener('lr-editing-error', () => { errors += 1; });
    element.editable = true;
    // updateComplete waits for the editing load itself, so only let the update run.
    await nextFrame();
    expect(rejectLoad).to.be.a('function');
    element.remove();
    rejectLoad!(new Error('chunk failed'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(errors).to.equal(0);
  });

  it('loads editing again after a reconnect when the first load failed while the grid was detached', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    type Module = typeof import('./data-grid-editing.js');
    const parent = element.parentElement!;
    let rejectLoad: ((error: Error) => void) | undefined;
    const target = element as unknown as { loadEditing(): Promise<Module> };
    target.loadEditing = () => new Promise<Module>((_resolve, reject) => { rejectLoad = reject; });
    element.editable = true;
    await nextFrame();
    element.remove();
    rejectLoad!(new Error('chunk failed'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    target.loadEditing = () => import('./data-grid-editing.js');
    parent.append(element);
    await waitUntil(() => element.startEditing(1, 'qty'), 'editing works after the reconnect');
  });

  it('lays the validation message below the editor with an inset focus ring and themed options', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable style="--background-color: rgb(1, 2, 3); --text-color: rgb(4, 5, 6)"
        .columns=${[...columns, ...sizes.slice(1)]} .data=${items()}></lr-data-grid>
    `);
    await focusByKeyboard(cell(element, 0, 1));
    await sendKeys({ press: 'Enter' });
    await element.updateComplete;
    const editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    expect(editor.matches(':focus-visible')).to.equal(true);
    expect(parseFloat(getComputedStyle(editor).outlineOffset)).to.be.below(0);
    editor.value = 'abc';
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(element.stopEditing()).to.equal(false);
    await element.updateComplete;
    const error = element.shadowRoot!.querySelector<HTMLElement>('[part="cell-editor-error"]')!;
    const live = element.shadowRoot!.querySelector<HTMLElement>('[part="cell-editor"]')!;
    expect(error.getBoundingClientRect().top).to.be.at.least(live.getBoundingClientRect().bottom - 1);
    element.stopEditing({ cancel: true });
    await element.updateComplete;
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    const option = element.shadowRoot!.querySelector<HTMLOptionElement>('[part="cell-editor"] option')!;
    const style = getComputedStyle(option);
    expect([style.backgroundColor, style.color]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
  });

  it('treats an unresolvable cell range as no range for selection, Shift extension and row copy', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writes: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { writes.push(text); } },
    });
    try {
      const element = await dataGrid<Item>(html`
        <lr-data-grid label="Parts" row-key="id" cell-selection selectable="multiple" .columns=${columns} .data=${items()}></lr-data-grid>
      `);
      element.cellRange = { anchor: { rowKey: 99, columnId: 'name' }, focus: { rowKey: 98, columnId: 'qty' } };
      await element.updateComplete;
      await focusByKeyboard(cell(element, 0, 0));
      await element.updateComplete;
      expect(cell(element, 0, 0).getAttribute('aria-selected')).to.equal('false');
      expect(element.shadowRoot!.querySelectorAll('[part~="cell-selected"]').length).to.equal(0);

      element.selectedRowKeys = [2];
      await element.updateComplete;
      await focusByKeyboard(cell(element, 0, 0));
      await sendKeys({ press: `${modifier}+c` });
      await waitUntil(() => writes.length > 0);
      expect(writes[0]!.includes('Nut')).to.equal(true);

      await sendKeys({ press: 'Shift+ArrowDown' });
      await element.updateComplete;
      expect(element.cellRange?.anchor.rowKey).to.equal(1);
      expect(element.cellRange?.focus.rowKey).to.equal(2);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('extends a keyboard cell range across group rows', async () => {
    const grouped = [
      { id: 1, name: 'Bolt', qty: 3, size: 'a' },
      { id: 2, name: 'Nut', qty: 5, size: 'a' },
      { id: 3, name: 'Gear', qty: 1, size: 'b' },
    ];
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" cell-selection group-by="size" .columns=${columns} .data=${grouped}></lr-data-grid>
    `);
    element.expandAllRows();
    await element.updateComplete;
    await focusByKeyboard(cell(element, 2, 0));
    await sendKeys({ press: 'Shift+ArrowDown' });
    await element.updateComplete;
    expect(element.cellRange?.focus.rowKey).to.equal(3);
    await sendKeys({ press: 'Shift+ArrowUp' });
    await sendKeys({ press: 'Shift+ArrowUp' });
    await element.updateComplete;
    expect(element.cellRange?.focus.rowKey).to.equal(1);
  });

  it('keeps extending a drag past an edge inset by borders or scrollbars, and drops click suppression on disconnect', async () => {
    const wide: DataGridColumn<Item>[] = [
      { field: 'name', label: 'Name', width: 400 },
      { field: 'qty', label: 'Quantity', width: 400 },
      { id: 'extra', field: 'name', label: 'Extra', width: 400 },
    ];
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" cell-selection style="inline-size: 500px" .columns=${wide} .data=${items()}></lr-data-grid>
    `);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('[part="body"] { border-inline-end: 30px solid transparent; }');
    element.shadowRoot!.adoptedStyleSheets = [...element.shadowRoot!.adoptedStyleSheets, sheet];
    await nextFrame();
    const start = cell(element, 0, 0);
    const [x, y] = center(start);
    const pointer = { pointerId: 7, pointerType: 'mouse', isPrimary: true, bubbles: true, composed: true, cancelable: true };
    start.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, button: 0, buttons: 1, clientX: x, clientY: y }));
    const body = element.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const rect = body.getBoundingClientRect();
    const [, rowY] = center(cell(element, 1, 0));
    body.dispatchEvent(new PointerEvent('pointermove', { ...pointer, button: -1, buttons: 1, clientX: rect.right + 20, clientY: rowY }));
    expect(element.cellRange?.focus.rowKey).to.equal(2);
    expect(element.cellRange?.focus.columnId).to.not.equal('name');
    body.dispatchEvent(new PointerEvent('pointerup', { ...pointer, button: 0, buttons: 0, clientX: rect.right + 20, clientY: rowY }));
    // Same task as the release: the suppression is still armed until the disconnect drops it.
    const parent = element.parentNode!;
    element.remove();
    parent.append(element);
    const clicks: unknown[] = [];
    element.addEventListener('lr-cell-click', event => clicks.push(event));
    cell(element, 1, 0).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
    expect(clicks, 'a click after the reconnect is a real cell click').to.have.length(1);
  });

  for (const hidden of ['column', 'row'] as const) {
    it(`restarts a range from the active cell while its focus ${hidden} is not shown`, async () => {
      const element = await dataGrid<Item>(html`
        <lr-data-grid label="Parts" row-key="id" cell-selection .columns=${columns} .data=${items()}></lr-data-grid>
      `);
      element.cellRange = { anchor: { rowKey: 1, columnId: 'name' }, focus: { rowKey: 3, columnId: 'qty' } };
      if (hidden === 'column') element.toggleColumn('qty', false);
      else element.filters = [{ id: 'name', value: 't' }];
      await element.updateComplete;
      expect(element.shadowRoot!.querySelectorAll('[part~="cell-selected"]').length).to.equal(0);
      await focusByKeyboard(cell(element, 1, 0));
      await sendKeys({ press: 'Shift+ArrowUp' });
      await element.updateComplete;
      expect(element.cellRange?.anchor.rowKey, 'the hidden range no longer anchors').to.equal(2);
      expect(element.cellRange?.focus.rowKey).to.equal(1);
      expect(element.shadowRoot!.querySelectorAll('[part~="cell-selected"]').length).to.equal(2);
    });
  }

  it('reports only the current editing load when an earlier one fails after a re-enable', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    const rejections: Array<(error: Error) => void> = [];
    (element as unknown as { loadEditing(): Promise<never> }).loadEditing = () =>
      new Promise<never>((_resolve, reject) => { rejections.push(reject); });
    let errors = 0;
    element.addEventListener('lr-editing-error', () => { errors += 1; });
    for (const editable of [true, false, true]) {
      element.editable = editable;
      await nextFrame();
    }
    expect(rejections.length).to.equal(2);
    rejections[0]!(new Error('stale chunk'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(errors, 'the replaced load stays silent').to.equal(0);
    rejections[1]!(new Error('chunk failed'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(errors).to.equal(1);
  });

  it('stays silent when a later editing load fails after an earlier one installed editing', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    type Module = typeof import('./data-grid-editing.js');
    const loads: Array<{ resolve(module: Module): void; reject(error: Error): void }> = [];
    (element as unknown as { loadEditing(): Promise<Module> }).loadEditing = () =>
      new Promise<Module>((resolve, reject) => { loads.push({ resolve, reject }); });
    let errors = 0;
    element.addEventListener('lr-editing-error', () => { errors += 1; });
    for (const editable of [true, false, true]) {
      element.editable = editable;
      await nextFrame();
    }
    expect(loads.length).to.equal(2);
    loads[0]!.resolve(await import('./data-grid-editing.js'));
    await nextFrame();
    expect(element.startEditing(1, 'qty'), 'the earlier load installed editing').to.equal(true);
    loads[1]!.reject(new Error('chunk failed'));
    await element.updateComplete;
    await nextFrame();
    expect(errors).to.equal(0);
    expect(element.shadowRoot!.querySelector('[part="cell-editor"]') !== null).to.equal(true);
  });

  it('opens one focused editor when the same cell is started again before it rendered', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable .columns=${columns} .data=${items()}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'qty')).to.equal(true);
    expect(element.startEditing(1, 'qty')).to.equal(true);
    await element.updateComplete;
    await nextFrame();
    expect(element.editingCell).to.deep.equal({ rowKey: 1, columnId: 'qty' });
    expect(element.shadowRoot!.activeElement?.getAttribute('part')).to.equal('cell-editor');
  });

  it('keeps an editor that moves before its restarted edit took focus', async () => {
    for (let gap = 0; gap < 12; gap += 1) {
      const element = await dataGrid<Item>(html`
        <lr-data-grid label="Parts" row-key="id" editable .columns=${columns} .data=${items()}></lr-data-grid>
      `);
      element.startEditing(1, 'qty');
      await element.updateComplete;
      await nextFrame();
      element.startEditing(1, 'qty');
      for (let turn = 0; turn < gap; turn += 1) await Promise.resolve();
      element.startEditing(1, 'qty');
      element.sort = [{ id: 'qty', desc: true }];
      await element.updateComplete;
      await nextFrame();
      expect(element.editingCell, `restart after ${gap} microtasks`).to.deep.equal({ rowKey: 1, columnId: 'qty' });
      element.remove();
    }
  });

  for (const change of ['columns', 'document'] as const) {
    it(`drops an edit whose request listener replaced the ${change}`, async () => {
      const element = await dataGrid<Item>(html`
        <lr-data-grid label="Parts" row-key="id" editable .columns=${columns} .data=${items()}></lr-data-grid>
      `);
      const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Elsewhere"></iframe>`);
      expect(element.startEditing(1, 'qty')).to.equal(true);
      await element.updateComplete;
      const editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
      editor.value = '42';
      editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      let edits = 0;
      element.addEventListener('lr-cell-edit', () => { edits += 1; });
      element.addEventListener('lr-cell-edit-request', () => {
        if (change === 'columns') element.columns = [...columns];
        else frame.contentDocument!.body.append(element);
      }, { once: true });
      element.stopEditing();
      await element.updateComplete;
      expect(edits).to.equal(0);
      expect(element.data[0]!.qty).to.equal(3);
      element.remove();
    });
  }

  for (const mover of ['listener', 'caller'] as const) {
    it(`leaves focus where a ${mover} moved it while stopEditing() closed the editor`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <lr-data-grid label="Parts" row-key="id" editable .columns=${columns} .data=${items()}></lr-data-grid>
        <button type="button">Outside</button>
      </div>`);
      const element = wrapper.querySelector('lr-data-grid') as unknown as LyraDataGrid<Item>;
      const outside = wrapper.querySelector('button')!;
      await element.updateComplete;
      expect(element.startEditing(1, 'qty')).to.equal(true);
      await element.updateComplete;
      const editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
      await waitUntil(() => element.shadowRoot!.activeElement === editor, 'the editor never took focus');
      editor.value = '8';
      editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      if (mover === 'listener') element.addEventListener('lr-cell-edit', () => outside.focus(), { once: true });
      expect(element.stopEditing()).to.equal(true);
      if (mover === 'caller') outside.focus();
      await element.updateComplete;
      await nextFrame();
      expect(element.data[0]!.qty).to.equal(8);
      expect(document.activeElement === outside, 'focus stays outside').to.equal(true);
    });
  }

  it('keeps "No value" apart from an option that only lacks a label', async () => {
    const unlabelled = [{ field: 'size', label: 'Size', editor: 'select',
      editorOptions: [{ value: 'a', label: '' }, { value: 's', label: 'Small' }] }] as DataGridColumn<Item>[];
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable .columns=${unlabelled}
        .data=${[{ id: 1, name: 'Bolt', qty: 1, size: 's' }, { id: 2, name: 'Nut', qty: 1, size: 's' }]}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    const select = element.shadowRoot!.querySelector<HTMLSelectElement>('[part="cell-editor"]')!;
    expect([...select.options].map((option) => option.value)).to.deep.equal(['', 'a', 's']);
    expect(select.options[0]!.textContent).to.equal('No value');
    select.value = '';
    select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(element.stopEditing()).to.equal(true);
    await element.updateComplete;
    expect(element.data[0]!.size).to.equal(null);

    await focusByKeyboard(cell(element, 1, 0));
    await sendKeys({ press: 'Delete' });
    await element.updateComplete;
    expect(element.data[1]!.size).to.equal(null);
  });

  it('offers an explicit null option once and commits null for it', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable
        .columns=${[{ field: 'size', label: 'Size', editor: 'select', editorOptions: [{ value: null, label: 'None' }, { value: 's', label: 'Small' }] }] as DataGridColumn<Item>[]}
        .data=${[{ id: 1, name: 'Bolt', qty: 1, size: 's' }]}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    const select = element.shadowRoot!.querySelector<HTMLSelectElement>('[part="cell-editor"]')!;
    expect([...select.options].map((option) => `${option.value}:${option.textContent}`)).to.deep.equal([':None', 's:Small']);
    select.value = '';
    select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(element.stopEditing()).to.equal(true);
    expect(element.data[0]!.size).to.equal(null);
  });

  it('shows the committed choice again when a vetoed pick reopens the same select element', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Parts" row-key="id" editable .columns=${sizes}
        .data=${[{ id: 1, name: 'Bolt', qty: 1, size: 's' }]}></lr-data-grid>
    `);
    element.addEventListener('lr-cell-edit-request', (event) => event.preventDefault());
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    const select = element.shadowRoot!.querySelector<HTMLSelectElement>('[part="cell-editor"]')!;
    // Picking each option makes its selectedness independent of a `selected` attribute.
    for (const value of ['m', 's', 'm']) {
      select.value = value;
      select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await element.updateComplete;
    }
    expect(element.startEditing(1, 'size')).to.equal(true);
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="cell-editor"]') === select, 'the element is reused').to.equal(true);
    expect(select.value).to.equal('s');
    expect(select.selectedOptions[0]!.textContent).to.equal('Small');
  });

  it('commits an edited exponent number typed with the locale decimal mark', async () => {
    const element = await dataGrid<Item>(html`
      <lr-data-grid label="Teile" row-key="id" locale="de-DE" editable .columns=${columns}
        .data=${[{ id: 1, name: 'Bolt', qty: 1.5e-7 }]}></lr-data-grid>
    `);
    expect(element.startEditing(1, 'qty')).to.equal(true);
    await element.updateComplete;
    const editor = element.shadowRoot!.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
    editor.value = '2,5e-7';
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(element.stopEditing()).to.equal(true);
    expect(element.data[0]!.qty).to.equal(2.5e-7);
  });
});
