import { expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridCellRange, DataGridColumn } from './data-grid-types.js';
import { dataGrid } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

interface Item {
  id: number;
  name: string;
  qty: number | null;
  size: string;
}

const columns: DataGridColumn<Item>[] = [
  { field: 'name', label: 'Name' },
  { field: 'qty', label: 'Quantity', editor: 'number' },
  { field: 'size', label: 'Size' },
];
const items = (): Item[] => [
  { id: 1, name: 'Bolt', qty: 3, size: 'a' },
  { id: 2, name: 'Nut', qty: 5, size: 'a' },
  { id: 3, name: 'Gear', qty: 1, size: 'b' },
];

async function grid(extra: Partial<LyraDataGrid<Item>> = {}): Promise<LyraDataGrid<Item>> {
  const element = await dataGrid<Item>(html`
    <lr-data-grid label="Parts" row-key="id" editable cell-selection .columns=${columns} .data=${items()}></lr-data-grid>`);
  Object.assign(element, extra);
  await element.updateComplete;
  return element;
}

const root = (element: LyraDataGrid<Item>) => element.shadowRoot!;
const body = (element: LyraDataGrid<Item>) => root(element).querySelector<HTMLElement>('[part="body"]')!;
const cell = (element: LyraDataGrid<Item>, row: number, column: number) =>
  root(element).querySelector<HTMLElement>(`[role="gridcell"][data-row-position="${row}"][data-column-position="${column}"]`)!;
const editor = (element: LyraDataGrid<Item>) => root(element).querySelector<HTMLInputElement>('[part~="cell-editor"]');
const range = (anchor: [number, string], focus: [number, string]): DataGridCellRange =>
  ({ anchor: { rowKey: anchor[0], columnId: anchor[1] }, focus: { rowKey: focus[0], columnId: focus[1] } });
const quantities = (element: LyraDataGrid<Item>) => element.data.map(row => row.qty);

function clipboardEvent(type: 'copy' | 'cut'): ClipboardEvent {
  return new ClipboardEvent(type, { clipboardData: new DataTransfer(), bubbles: true, cancelable: true, composed: true });
}

async function edit(element: LyraDataGrid<Item>, rowKey: number, columnId: string, draft: string): Promise<HTMLInputElement> {
  expect(element.startEditing(rowKey, columnId)).to.equal(true);
  await element.updateComplete;
  await waitUntil(() => root(element).activeElement === editor(element));
  const input = editor(element)!;
  input.value = draft;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  return input;
}

describe('lr-data-grid number drafts', () => {
  it('rejects numbers beyond the representable range and stores any zero as plain zero', async () => {
    const element = await grid();
    let rejected = 0;
    element.addEventListener('lr-cell-edit-invalid', () => { rejected += 1; });
    for (const draft of ['1e999', '9'.repeat(400)]) {
      await edit(element, 1, 'qty', draft);
      expect(element.stopEditing(), draft.slice(0, 8)).to.equal(false);
      expect(quantities(element)[0]).to.equal(3);
      element.stopEditing({ cancel: true });
      await element.updateComplete;
    }
    expect(rejected).to.equal(2);
    for (const draft of ['0e3', '-0']) {
      await edit(element, 1, 'qty', draft);
      expect(element.stopEditing(), draft).to.equal(true);
      expect(Object.is(quantities(element)[0], 0), draft).to.equal(true);
      await element.updateComplete;
    }
  });

  it('accepts ASCII digits, zero included, under a locale with its own numerals', async () => {
    const element = await grid({ lang: 'ar-EG' });
    await focusByKeyboard(cell(element, 0, 1));
    expect(element.pasteText('0\n12')).to.equal(2);
    expect(quantities(element)).to.deep.equal([0, 12, 1]);
  });
});

describe('lr-data-grid editor lifecycle boundaries', () => {
  it('starts no editor when committing the previous draft turned editing off', async () => {
    const element = await grid();
    await edit(element, 1, 'name', 'Bolt 2');
    element.addEventListener('lr-cell-edit-request', () => { element.editable = false; }, { once: true });
    expect(element.startEditing(2, 'name')).to.equal(false);
    await element.updateComplete;
    expect(editor(element) === null).to.equal(true);
  });

  it('commits nothing when the editor closes on untouched text', async () => {
    const due = new Date(2026, 4, 3, 15, 30);
    const element = await dataGrid<Item & { due: Date }>(html`
      <lr-data-grid label="Parts" row-key="id" editable
        .columns=${[{ field: 'qty', label: 'Quantity' }, { field: 'due', label: 'Due', editor: 'date' }]}
        .data=${[{ id: 1, name: 'Bolt', qty: 3, size: 'a', due }]}></lr-data-grid>`);
    let requests = 0;
    element.addEventListener('lr-cell-edit-request', () => { requests += 1; });
    for (const columnId of ['qty', 'due']) {
      expect(element.startEditing(1, columnId)).to.equal(true);
      await element.updateComplete;
      expect(element.stopEditing()).to.equal(true);
      await element.updateComplete;
    }
    expect(requests).to.equal(0);
    expect(element.data[0]!.qty).to.equal(3);
    expect(element.data[0]!.due.getTime()).to.equal(due.getTime());
  });

  it('keeps a value refreshed under an untouched editor, and an edited draft over it', async () => {
    const element = await grid();
    const refresh = async (name: string) => {
      element.data = items().map(row => row.id === 1 ? { ...row, name } : row);
      await element.updateComplete;
    };
    expect(element.startEditing(1, 'name')).to.equal(true);
    await element.updateComplete;
    await refresh('Refreshed');
    expect(element.stopEditing()).to.equal(true);
    expect(element.data[0]!.name).to.equal('Refreshed');
    await edit(element, 1, 'name', 'Mine');
    await refresh('Refreshed again');
    expect(element.stopEditing()).to.equal(true);
    expect(element.data[0]!.name).to.equal('Mine');
  });

  it('drops a draft whose row is gone before the grid re-rendered', async () => {
    const element = await grid();
    await edit(element, 1, 'name', 'Lost');
    let requests = 0;
    element.addEventListener('lr-cell-edit-request', () => { requests += 1; });
    element.data = items().slice(1);
    expect(element.stopEditing()).to.equal(true);
    expect(requests).to.equal(0);
    expect(element.data.map(row => row.name)).to.deep.equal(['Nut', 'Gear']);
  });

  it('leaves composing keys to the editor', async () => {
    const element = await grid();
    const input = await edit(element, 1, 'name', 'Draft');
    const event = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
    expect(element.editingCell).to.deep.equal({ rowKey: 1, columnId: 'name' });
    expect(element.data[0]!.name).to.equal('Bolt');
  });

  it('keeps the draft open when the whole window loses focus', async () => {
    const element = await grid();
    const input = await edit(element, 1, 'name', 'Half done');
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    try {
      input.dispatchEvent(new FocusEvent('blur'));
      await element.updateComplete;
      expect(element.editingCell).to.deep.equal({ rowKey: 1, columnId: 'name' });
      expect(element.data[0]!.name).to.equal('Bolt');
    } finally {
      delete (document as { hasFocus?: unknown }).hasFocus;
    }
  });

  it('keeps focus in an editor opened while the previous commit was moving on', async () => {
    const element = await grid();
    const input = await edit(element, 1, 'name', 'Bolt 2');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(element.data[0]!.name).to.equal('Bolt 2');
    expect(element.startEditing(3, 'name')).to.equal(true);
    await element.updateComplete;
    await waitUntil(() => root(element).activeElement === editor(element));
    expect(element.editingCell).to.deep.equal({ rowKey: 3, columnId: 'name' });
    expect(editor(element)!.value).to.equal('Gear');
  });
});

it('keeps a typed draft while an error replaces the rows', async () => {
  const element = await grid();
  await edit(element, 2, 'name', 'Draft');
  element.error = true;
  await element.updateComplete;
  expect(editor(element) === null).to.equal(true);
  element.error = false;
  await element.updateComplete;
  expect(editor(element)?.value).to.equal('Draft');
  expect(element.data[1]!.name).to.equal('Nut');
});

describe('lr-data-grid cut ownership', () => {
  it('leaves replacement data alone when the only cut cell’s parser swaps it', async () => {
    let swap: (() => void) | undefined;
    const element = await grid({ columns: columns.map(column => column.field === 'qty'
      ? { ...column, parseValue: () => { swap?.(); return null; } } : column) });
    element.cellRange = range([2, 'qty'], [2, 'qty']);
    await element.updateComplete;
    swap = () => { swap = undefined; element.data = items().map(row => ({ ...row, qty: 50 })); };
    cell(element, 1, 1).dispatchEvent(clipboardEvent('cut'));
    expect(quantities(element)).to.deep.equal([50, 50, 50]);
  });

  it('leaves replacement data alone when a cut column’s setter swaps it', async () => {
    let swap: (() => void) | undefined;
    const element = await grid({ columns: columns.map(column => column.field === 'qty'
      ? { ...column, valueSetter: (row: Item, value: unknown) => { swap?.(); return { ...row, qty: value as null }; } } : column) });
    element.cellRange = range([1, 'qty'], [2, 'qty']);
    await element.updateComplete;
    swap = () => { swap = undefined; element.data = items().map(row => ({ ...row, qty: 50 })); };
    cell(element, 0, 1).dispatchEvent(clipboardEvent('cut'));
    expect(quantities(element)).to.deep.equal([50, 50, 50]);
  });

  it('ignores a copy another handler already claimed', async () => {
    const element = await grid();
    element.cellRange = range([1, 'qty'], [2, 'qty']);
    await element.updateComplete;
    const claimed = clipboardEvent('copy');
    claimed.preventDefault();
    let copies = 0;
    element.addEventListener('lr-copy', () => { copies += 1; });
    cell(element, 0, 1).dispatchEvent(claimed);
    expect([claimed.clipboardData!.getData('text/plain'), copies]).to.deep.equal(['', 0]);
  });
});

describe('lr-data-grid cell range boundaries', () => {
  it('extends to the row edges with Shift+Home and Shift+End', async () => {
    const element = await grid();
    await focusByKeyboard(cell(element, 1, 1));
    await sendKeys({ press: 'Shift+End' });
    expect(element.cellRange).to.deep.equal(range([2, 'qty'], [2, 'size']));
    await sendKeys({ press: 'Shift+Home' });
    expect(element.cellRange).to.deep.equal(range([2, 'qty'], [2, 'name']));
  });

  it('has nothing to extend or copy while a group row holds the active position', async () => {
    const element = await grid({ groupBy: 'size' } as Partial<LyraDataGrid<Item>>);
    element.expandAllRows();
    await element.updateComplete;
    await focusByKeyboard(cell(element, 1, 0));
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => cell(element, 1, 0).tabIndex === -1);
    const press = new MouseEvent('mousedown', { button: 0, shiftKey: true, bubbles: true, composed: true, cancelable: true });
    cell(element, 2, 1).dispatchEvent(press);
    expect(element.cellRange).to.equal(null);
    const copy = clipboardEvent('copy');
    cell(element, 2, 1).dispatchEvent(copy);
    expect(copy.defaultPrevented).to.equal(false);
  });

  it('does not open its own editor for a double click inside a grid nested in a cell', async () => {
    const element = await grid({ columns: [{ ...columns[0]!, formatter: () =>
      html`<lr-data-grid label="Nested" row-key="id" .columns=${columns} .data=${items()}></lr-data-grid>` }, columns[1]!] });
    const nested = cell(element, 0, 0).querySelector<LyraDataGrid<Item>>('lr-data-grid')!;
    await nested.updateComplete;
    cell(nested, 0, 1).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true }));
    await element.updateComplete;
    expect(element.editingCell).to.equal(null);
  });
});

describe('lr-data-grid range drag boundaries', () => {
  const press = (target: Element, type: string, x: number, y: number) => target.dispatchEvent(new PointerEvent(type, {
    pointerId: 5, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true, composed: true, cancelable: true,
  }));
  const center = (target: Element): [number, number] => {
    const rect = target.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  };

  it('selects nothing while the pointer stays in the pressed cell', async () => {
    const element = await grid();
    const [x, y] = center(cell(element, 0, 0));
    press(cell(element, 0, 0), 'pointerdown', x, y);
    press(cell(element, 0, 0), 'pointermove', x + 3, y);
    expect(element.cellRange).to.equal(null);
    expect(body(element).hasAttribute('data-cell-dragging')).to.equal(false);
    press(cell(element, 0, 0), 'pointerup', x + 3, y);
  });

  it('stops scrolling when the platform takes the capture away mid-drag', async () => {
    const many = Array.from({ length: 200 }, (_, index) => ({ id: index + 1, name: `Part ${index + 1}`, qty: index, size: 'a' }));
    const element = await grid({ data: many });
    element.style.setProperty('--max-height', '12rem');
    await element.updateComplete;
    await nextFrame();
    const rect = body(element).getBoundingClientRect();
    press(cell(element, 0, 0), 'pointerdown', ...center(cell(element, 0, 0)));
    press(body(element), 'pointermove', ...center(cell(element, 1, 0)));
    press(body(element), 'pointermove', rect.left + 20, rect.bottom + 30);
    press(body(element), 'pointermove', rect.left + 20, rect.bottom + 31);
    press(body(element), 'lostpointercapture', rect.left + 20, rect.bottom + 31);
    const { scrollTop } = body(element);
    const selected = element.cellRange;
    expect(selected === null).to.equal(false);
    for (let frame = 0; frame < 3; frame += 1) await nextFrame();
    expect(body(element).scrollTop).to.equal(scrollTop);
    expect(element.cellRange).to.deep.equal(selected);
    expect(body(element).hasAttribute('data-cell-dragging')).to.equal(false);
  });

  const interruptions: [string, (element: LyraDataGrid<Item>, on: boolean) => void][] = [
    ['cell selection ends', (element, on) => { element.cellSelection = !on; }],
    ['the grid starts loading', (element, on) => { element.loading = on; }],
    ['the grid shows an error', (element, on) => { element.error = on; }],
    ['its first row goes', (element, on) => { element.data = on ? items().slice(1) : items(); }],
    ['its first column is hidden', (element, on) => element.toggleColumn('name', !on)],
  ];
  for (const [name, change] of interruptions) {
    it(`ends a drag where it stands when ${name}, not when rows arrive`, async () => {
      const element = await grid();
      const start = (): void => {
        press(cell(element, 0, 0), 'pointerdown', ...center(cell(element, 0, 0)));
        press(body(element), 'pointermove', ...center(cell(element, 1, 0)));
      };
      const dragging = (): boolean => body(element).hasAttribute('data-cell-dragging');
      start();
      element.data = [...items(), { id: 4, name: 'Pin', qty: 2, size: 'c' }];
      await element.updateComplete;
      expect(dragging()).to.equal(true);
      change(element, true);
      await element.updateComplete;
      expect(dragging()).to.equal(false);
      const selected = element.cellRange;
      body(element).dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, pointerType: 'mouse', buttons: 0, bubbles: true, composed: true }));
      expect(element.cellRange).to.deep.equal(selected);
      change(element, false);
      await element.updateComplete;
      start();
      expect(dragging()).to.equal(true);
      press(body(element), 'pointerup', ...center(cell(element, 1, 0)));
      expect(element.cellRange).to.deep.equal(range([1, 'name'], [2, 'name']));
    });
  }

  it('holds the last cell when a drag rests past the edge of a fully shown grid', async () => {
    const element = await grid();
    const rect = body(element).getBoundingClientRect();
    press(cell(element, 0, 0), 'pointerdown', ...center(cell(element, 0, 0)));
    press(body(element), 'pointermove', ...center(cell(element, 2, 2)));
    press(body(element), 'pointermove', rect.right + 30, rect.bottom + 30);
    for (let frame = 0; frame < 3; frame += 1) await nextFrame();
    expect(element.cellRange).to.deep.equal(range([1, 'name'], [3, 'size']));
    press(body(element), 'pointerup', rect.right + 30, rect.bottom + 30);
  });
});
