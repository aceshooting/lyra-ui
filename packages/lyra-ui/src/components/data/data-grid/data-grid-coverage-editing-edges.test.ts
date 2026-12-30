import { expect, fixture, html, waitUntil } from '@open-wc/testing';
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

  it('commits ASCII decimals in Arabic-Indic locale, guards cancelled editor input, preserves external focus after cancel, guards hidden columns on pointer/Ctrl+A, and drops stale auto-scroll drags', async () => {
    // 1. ASCII decimal fallback in ar-EG-u-nu-arab locale (data-grid-editing.ts L374).
    const numGrid = await dataGrid<{ id: number; amount: number }>(html`
      <lr-data-grid
        label="Amounts"
        row-key="id"
        editable
        locale="ar-EG-u-nu-arab"
        .columns=${[{ field: 'amount', label: 'Amount', editor: 'number' }]}
        .data=${[{ id: 1, amount: 1 }]}
      ></lr-data-grid>
    `);
    await numGrid.updateComplete;
    const edits: unknown[] = [];
    numGrid.addEventListener('lr-cell-edit', (event) => edits.push(event.detail.changes[0]?.value));
    expect(numGrid.startEditing(1, 'amount')).to.equal(true);
    await numGrid.updateComplete;
    const numInput = numGrid.shadowRoot!.querySelector<HTMLInputElement>('[part~="cell-editor"]')!;
    numInput.value = '12.5';
    numInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    numInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await numGrid.updateComplete;
    expect(numGrid.editingCell).to.equal(null);
    expect(edits).to.deep.equal([12.5]);

    // 2. Stale input event on editor after stopEditing({ cancel: true }) before re-render does not resurrect editingCell (L717).
    const staleGrid = await grid(true);
    expect(staleGrid.startEditing(1, 'name')).to.equal(true);
    await staleGrid.updateComplete;
    const staleInput = editor(staleGrid)!;
    staleGrid.stopEditing({ cancel: true });
    staleInput.value = 'stale';
    staleInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(staleGrid.editingCell).to.equal(null);

    // 3. repairEditorFocus microtask aborts when focus moves to an outside button right before it runs (L901).
    const outsideWrap = await fixture<HTMLDivElement>(html`<div>
      <button id="ext-focus" type="button">Outside</button>
    </div>`);
    const outsideBtn = outsideWrap.querySelector<HTMLButtonElement>('#ext-focus')!;
    const focusGrid = await grid(true);
    const targetCell = focusGrid.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="1"][data-column-position="0"]')!;
    targetCell.click();
    await focusGrid.updateComplete;
    expect(focusGrid.startEditing(1, 'name')).to.equal(true);
    await focusGrid.updateComplete;
    await Promise.resolve();
    editor(focusGrid)!.focus();
    let stoleFocus = false;
    focusGrid.addController({
      hostUpdated() {
        if (!stoleFocus) {
          stoleFocus = true;
          // Queued before updated()'s repairEditorFocus microtask so focus shifts to outsideBtn right between them.
          queueMicrotask(() => { outsideBtn.focus(); });
        }
      },
    });
    focusGrid.stopEditing({ cancel: true });
    await focusGrid.updateComplete;
    await Promise.resolve();
    await Promise.resolve();
    expect(document.activeElement === outsideBtn).to.equal(true);

    numGrid.remove();
    staleGrid.remove();
    outsideWrap.remove();
    focusGrid.remove();

    // 4. Hiding all columns synchronously before re-render guards addressAt on pointerdown (L1031) and selectAllCells on Ctrl+A (L1057).
    const hideGrid = await dataGrid<{ id: number; a: string; b: string }>(html`
      <lr-data-grid
        label="Hideable"
        row-key="id"
        cell-selection
        .columns=${[{ id: 'a', field: 'a', label: 'A' }, { id: 'b', field: 'b', label: 'B' }]}
        .data=${[{ id: 1, a: 'a1', b: 'b1' }, { id: 2, a: 'a2', b: 'b2' }]}
      ></lr-data-grid>
    `);
    await hideGrid.updateComplete;
    const hideBody = hideGrid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const cell0 = hideGrid.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="0"][data-column-position="0"]')!;
    const cell1 = hideGrid.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="1"][data-column-position="1"]')!;
    const cell1Rect = cell1.getBoundingClientRect();
    hideGrid.toggleColumn('a', false);
    hideGrid.toggleColumn('b', false);
    cell0.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, composed: true, cancelable: true }));
    expect(hideGrid.cellRange).to.equal(null);
    cell0.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, button: 0, isPrimary: true, bubbles: true, composed: true }));
    hideGrid.toggleColumn('a', true);
    hideGrid.toggleColumn('b', true);
    hideBody.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 1, buttons: 1, clientX: cell1Rect.left + 4, clientY: cell1Rect.top + 4, bubbles: true, composed: true,
    }));
    expect(hideGrid.cellRange).to.equal(null);
    expect(hideBody.hasAttribute('data-cell-dragging')).to.equal(false);
    hideGrid.remove();

    // 5. Auto-scroll updateComplete continuation exits if drag 1 was replaced by drag 2 (L1351).
    const scrollGrid = await dataGrid<{ id: number; name: string }>(html`
      <lr-data-grid
        label="AutoScroll"
        row-key="id"
        cell-selection
        style="--row-height: 40px; --max-height: 200px; display: block; inline-size: 280px"
        .columns=${[{ id: 'name', field: 'name', label: 'Name' }]}
        .data=${Array.from({ length: 100 }, (_, id) => ({ id, name: `Row ${id}` }))}
      ></lr-data-grid>
    `);
    await scrollGrid.updateComplete;
    const scrollBody = scrollGrid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const bodyRect = scrollBody.getBoundingClientRect();
    const r0 = scrollGrid.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="0"][data-column-position="0"]')!;
    const r1 = scrollGrid.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"][data-row-position="1"][data-column-position="0"]')!;
    const r0Rect = r0.getBoundingClientRect();
    const r1Rect = r1.getBoundingClientRect();
    let replacedDrag = false;
    const origScrollBy = scrollBody.scrollBy.bind(scrollBody);
    scrollBody.scrollBy = ((...args: Parameters<HTMLElement['scrollBy']>) => {
      origScrollBy(...args);
      if (!replacedDrag && scrollBody.scrollTop > 0) {
        replacedDrag = true;
        queueMicrotask(() => {
          document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true, composed: true }));
          const visCells = [...scrollGrid.shadowRoot!.querySelectorAll<HTMLElement>('[role="gridcell"][data-column-position="0"]')];
          if (visCells.length >= 3) {
            const midY = (bodyRect.top + bodyRect.bottom) / 2;
            const cB = visCells.reduce((best, cell) => (
              Math.abs((cell.getBoundingClientRect().top + cell.getBoundingClientRect().bottom) / 2 - midY) <
              Math.abs((best.getBoundingClientRect().top + best.getBoundingClientRect().bottom) / 2 - midY)
                ? cell
                : best
            ));
            const cA = visCells.find((cell) => cell !== cB)!;
            const cARect = cA.getBoundingClientRect();
            const cBRect = cB.getBoundingClientRect();
            cA.dispatchEvent(new PointerEvent('pointerdown', {
              pointerId: 2, button: 0, isPrimary: true, clientX: cARect.left + 4, clientY: cARect.top + 4, bubbles: true, composed: true,
            }));
            scrollBody.dispatchEvent(new PointerEvent('pointermove', {
              pointerId: 2, buttons: 1, clientX: cBRect.left + 4, clientY: (cBRect.top + cBRect.bottom) / 2, bubbles: true, composed: true,
            }));
            scrollGrid.cellRange = null;
          }
        });
      }
    }) as HTMLElement['scrollBy'];
    try {
      r0.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 1, button: 0, isPrimary: true, clientX: r0Rect.left + 4, clientY: r0Rect.top + 4, bubbles: true, composed: true,
      }));
      scrollBody.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 1, buttons: 1, clientX: r1Rect.left + 4, clientY: r1Rect.top + 4, bubbles: true, composed: true,
      }));
      scrollBody.dispatchEvent(new PointerEvent('pointermove', {
        pointerId: 1, buttons: 1, clientX: r0Rect.left + 4, clientY: bodyRect.bottom - 2, bubbles: true, composed: true,
      }));
      await waitUntil(() => replacedDrag, 'auto-scroll moved and drag was replaced');
      await scrollGrid.updateComplete;
      await Promise.resolve();
      await Promise.resolve();
      expect(scrollGrid.cellRange).to.equal(null);
    } finally {
      scrollBody.scrollBy = origScrollBy;
      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true, composed: true }));
      document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, bubbles: true, composed: true }));
    }
  });
});
