import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { roundedCenterOf as center } from '../../../../test/geometry.js';

interface WideEditRow {
  id: number;
  name: string;
  flag: boolean;
  locked: boolean;
  note: string;
  [key: string]: string | number | boolean;
}

function makeRows(count: number): WideEditRow[] {
  return Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    const row: WideEditRow = {
      id,
      name: `Row ${id}`,
      flag: id % 2 === 0,
      locked: id % 2 === 0,
      note: `Note ${id}`,
    };
    for (let c = 0; c < 14; c += 1) row[`extra${c}`] = `R${id}E${c}`;
    return row;
  });
}

function makeColumns(): DataGridColumn<WideEditRow>[] {
  const base: DataGridColumn<WideEditRow>[] = [
    { id: 'id', field: 'id', label: 'ID', width: 90, editable: false },
    { id: 'name', field: 'name', label: 'Name', width: 130, editable: true },
    { id: 'flag', field: 'flag', label: 'Flag', width: 90, editor: 'checkbox', editable: true },
    {
      id: 'conditional',
      field: 'note',
      label: 'Conditional',
      width: 130,
      editable: (row) => !row.locked,
    },
    {
      id: 'computed',
      label: 'Computed',
      width: 110,
      value: (row) => row.name.length,
    },
    {
      id: 'throwing',
      field: 'note',
      label: 'Throwing',
      width: 110,
      editable: () => {
        throw new Error('denied');
      },
    },
    {
      id: 'setterOnly',
      label: 'Setter',
      width: 110,
      value: (row) => row.note,
      valueSetter: (row, value) => ({ ...row, note: String(value) }),
    },
  ];
  for (let c = 0; c < 13; c += 1) {
    base.push({
      id: `extra${c}`,
      field: `extra${c}`,
      label: `Extra ${c}`,
      width: 120,
      editable: c % 2 === 0,
    });
  }
  return base;
}

const bodyOf = (grid: LyraDataGrid<WideEditRow>) =>
  grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

const cellOf = (grid: LyraDataGrid<WideEditRow>, row: number, columnId: string) =>
  grid.shadowRoot!.querySelector<HTMLElement>(
    `[role="gridcell"][data-row-position="${row}"][data-column-id="${columnId}"]`,
  );

const editorOf = (grid: LyraDataGrid<WideEditRow>) =>
  grid.shadowRoot!.querySelector<HTMLInputElement>('[part~="cell-editor"]');

async function settle(grid: LyraDataGrid<WideEditRow>): Promise<void> {
  await grid.updateComplete;
  await nextFrame();
  await nextFrame();
}

describe('data-grid fast pool on idle editable grids', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('uses the fast pool while idle on an editable grid and mirrors aria-readonly across scroll, toggles, and updateCells', async () => {
    const grid = await fixture<LyraDataGrid<WideEditRow>>(html`
      <lr-data-grid
        label="Editable fast pool"
        row-key="id"
        editable
        selectable="multiple"
        style="display: block; width: 960px; --max-height: 240px; --row-height: 36px"
        .columns=${makeColumns()}
        .data=${makeRows(200)}
      ></lr-data-grid>
    `);
    await settle(grid);

    const body = bodyOf(grid);
    const initialRows = [...body.querySelectorAll<HTMLElement>('[part~="row"][data-pool-fast]')];
    expect(initialRows.length, 'idle editable grid renders in fast pool').to.be.greaterThan(0);
    expect(initialRows[0]!.hasAttribute('data-pool-abs')).to.equal(true);
    expect(getComputedStyle(initialRows[0]!).contain).to.equal('strict');

    // Static and per-row aria-readonly parity with Lit rows.
    expect(cellOf(grid, 0, 'id')!.getAttribute('aria-readonly')).to.equal('true');
    expect(cellOf(grid, 0, 'name')!.hasAttribute('aria-readonly')).to.equal(false);
    expect(cellOf(grid, 0, 'flag')!.hasAttribute('aria-readonly')).to.equal(false);
    expect(cellOf(grid, 0, 'conditional')!.hasAttribute('aria-readonly'), 'row 1 unlocked').to.equal(false);
    expect(cellOf(grid, 1, 'conditional')!.getAttribute('aria-readonly'), 'row 2 locked').to.equal('true');
    expect(cellOf(grid, 0, 'computed')!.getAttribute('aria-readonly')).to.equal('true');
    expect(cellOf(grid, 0, 'throwing')!.getAttribute('aria-readonly')).to.equal('true');
    expect(cellOf(grid, 0, 'setterOnly')!.hasAttribute('aria-readonly')).to.equal(false);

    // Vertical scroll reuses fast-pool row nodes and keeps per-row aria-readonly accurate.
    const initialRowSet = new Set(initialRows);
    body.scrollTop = 2400;
    body.dispatchEvent(new Event('scroll'));
    await settle(grid);
    const scrolledRows = [...body.querySelectorAll<HTMLElement>('[part~="row"][data-pool-fast]')];
    expect(scrolledRows.length).to.be.greaterThan(0);
    expect(scrolledRows.some((row) => initialRowSet.has(row)), 'reuses pooled rows on scroll').to.equal(true);
    for (const rowEl of scrolledRows) {
      const pos = Number(rowEl.dataset['visibleIndex']);
      const id = pos + 1;
      const checkbox = rowEl.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      const labelIds = (checkbox.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
      const resolvedLabel = labelIds
        .map((labelId) => grid.shadowRoot!.getElementById(labelId)?.textContent?.trim() ?? '')
        .join(' ');
      expect(resolvedLabel, `row ${id} checkbox accessible name`).to.include(String(id));
      const condCell = rowEl.querySelector<HTMLElement>('[data-column-id="conditional"]');
      if (condCell) {
        expect(condCell.getAttribute('aria-readonly'), `row ${id} conditional`).to.equal(
          id % 2 === 0 ? 'true' : null,
        );
      }
    }

    // Horizontal scroll recycles cell DOM nodes and syncs aria-readonly on entering columns.
    body.scrollLeft = body.scrollWidth - body.clientWidth;
    body.dispatchEvent(new Event('scroll'));
    await settle(grid);
    const topPos = Number(body.querySelector<HTMLElement>('[part~="row"][data-pool-fast]')!.dataset['visibleIndex']);
    expect(cellOf(grid, topPos, 'extra12')!.hasAttribute('aria-readonly')).to.equal(false);
    expect(cellOf(grid, topPos, 'extra11')!.getAttribute('aria-readonly')).to.equal('true');

    // Return to top-left and verify updateCells() syncs per-row editable predicate aria-readonly.
    body.scrollTop = 0;
    body.scrollLeft = 0;
    body.dispatchEvent(new Event('scroll'));
    await settle(grid);
    expect(cellOf(grid, 0, 'conditional')!.hasAttribute('aria-readonly')).to.equal(false);
    const colsWithLock: DataGridColumn<WideEditRow>[] = [
      ...makeColumns().slice(0, 4),
      { id: 'locked', field: 'locked', label: 'Locked', width: 90, editable: true },
    ];
    grid.columns = colsWithLock;
    await settle(grid);
    expect(cellOf(grid, 0, 'conditional')!.hasAttribute('aria-readonly')).to.equal(false);
    expect(grid.updateCells([{ rowKey: 1, columnId: 'locked', value: true }])).to.equal(1);
    expect(cellOf(grid, 0, 'conditional')!.getAttribute('aria-readonly')).to.equal('true');

    // Turning editable off removes aria-readonly in place; turning it back on restores it.
    grid.editable = false;
    await settle(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);
    expect(body.querySelectorAll('[aria-readonly]').length).to.equal(0);
    grid.editable = true;
    await settle(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);
    expect(cellOf(grid, 0, 'id')!.getAttribute('aria-readonly')).to.equal('true');
    expect(cellOf(grid, 0, 'conditional')!.getAttribute('aria-readonly')).to.equal('true');
    expect(cellOf(grid, 0, 'name')!.hasAttribute('aria-readonly')).to.equal(false);
  });

  it('hands off seamlessly between fast pool and Lit for keyboard edit, dblclick, checkbox toggle, paste/undo/redo, click-away checkbox, and cell selection', async () => {
    const grid = await fixture<LyraDataGrid<WideEditRow>>(html`
      <lr-data-grid
        label="Handoff"
        row-key="id"
        editable
        selectable="multiple"
        style="display: block; width: 960px; --max-height: 240px; --row-height: 36px"
        .columns=${makeColumns().slice(0, 6)}
        .data=${makeRows(200)}
      ></lr-data-grid>
    `);
    await settle(grid);
    const body = bodyOf(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);

    // 1. Printable key seeds editor (Fast Pool -> Lit) and Escape returns to Fast Pool with focus.
    await focusByKeyboard(cellOf(grid, 0, 'name')!);
    await sendKeys({ press: 'Z' });
    await waitUntil(() => editorOf(grid) !== null && grid.shadowRoot!.activeElement === editorOf(grid));
    expect(body.querySelectorAll('[data-pool-fast]').length).to.equal(0);
    expect(editorOf(grid)!.value).to.equal('Z');
    await sendKeys({ press: 'Escape' });
    await settle(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);
    expect(grid.shadowRoot!.activeElement === cellOf(grid, 0, 'name')).to.equal(true);

    // 2. Enter edits, Enter commits, returns to Fast Pool, and moves focus down one row.
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => editorOf(grid) !== null && grid.shadowRoot!.activeElement === editorOf(grid));
    await sendKeys({ type: 'Edited One' });
    await sendKeys({ press: 'Enter' });
    await settle(grid);
    await waitUntil(() => grid.shadowRoot!.activeElement === cellOf(grid, 1, 'name'));
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);
    expect(grid.data[0]!.name).to.equal('Edited One');
    expect(cellOf(grid, 0, 'name')!.textContent).to.equal('Edited One');

    // 3. Double-click on readonly cell stays in fast pool; double-click on editable cell opens editor.
    cellOf(grid, 0, 'id')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, detail: 2 }));
    await settle(grid);
    expect(grid.editingCell).to.equal(null);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);

    cellOf(grid, 1, 'name')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, detail: 2 }));
    await waitUntil(() => editorOf(grid) !== null);
    expect(grid.editingCell).to.deep.equal({ rowKey: 2, columnId: 'name' });
    expect(grid.stopEditing({ cancel: true })).to.equal(true);
    await settle(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);

    // 4. Checkbox-editor Enter toggle stays in fast pool.
    await focusByKeyboard(cellOf(grid, 0, 'flag')!);
    const row0Before = cellOf(grid, 0, 'flag')!.closest('[part~="row"]');
    await sendKeys({ press: 'Enter' });
    await settle(grid);
    expect(grid.data[0]!.flag).to.equal(true);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);
    expect(cellOf(grid, 0, 'flag')!.closest('[part~="row"]') === row0Before).to.equal(true);

    // 5. Paste, undo, and redo stay in fast pool.
    await focusByKeyboard(cellOf(grid, 0, 'name')!);
    expect(grid.pasteText('Pasted-0\nPasted-1')).to.equal(2);
    await settle(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);
    expect(cellOf(grid, 0, 'name')!.textContent).to.equal('Pasted-0');
    expect(grid.undo()).to.equal(true);
    await settle(grid);
    expect(cellOf(grid, 0, 'name')!.textContent).to.equal('Edited One');
    expect(grid.redo()).to.equal(true);
    await settle(grid);
    expect(cellOf(grid, 0, 'name')!.textContent).to.equal('Pasted-0');
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);

    // 6. Real pointer click on another row's checkbox while editing closes the editor AND selects that row.
    expect(grid.startEditing(1, 'name')).to.equal(true);
    await waitUntil(() => editorOf(grid) !== null && grid.shadowRoot!.activeElement === editorOf(grid));
    await settle(grid);
    const row3Checkbox = body.querySelector<HTMLInputElement>(
      '[part~="row"][data-visible-index="3"] input[type="checkbox"]',
    )!;
    await sendMouse({ type: 'click', position: center(row3Checkbox) });
    await settle(grid);
    expect(grid.editingCell).to.equal(null);
    expect(grid.selectedRowKeys).to.deep.equal([4]);
    await waitUntil(() => body.querySelectorAll('[data-pool-fast]').length > 0);

    // 7. Enabling cellSelection switches cleanly to Lit with aria-selected, preserving focus; disabling returns to fast pool.
    await focusByKeyboard(cellOf(grid, 2, 'name')!);
    grid.cellSelection = true;
    await settle(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.equal(0);
    expect(cellOf(grid, 2, 'name')!.getAttribute('aria-selected')).to.equal('false');
    expect(grid.shadowRoot!.activeElement === cellOf(grid, 2, 'name')).to.equal(true);
    await sendKeys({ press: 'Shift+ArrowDown' });
    await settle(grid);
    expect(cellOf(grid, 3, 'name')!.getAttribute('aria-selected')).to.equal('true');
    grid.cellSelection = false;
    await settle(grid);
    expect(body.querySelectorAll('[data-pool-fast]').length).to.be.greaterThan(0);
    expect(cellOf(grid, 3, 'name')!.hasAttribute('aria-selected')).to.equal(false);
    expect(grid.shadowRoot!.activeElement === cellOf(grid, 3, 'name')).to.equal(true);
  });

  it('preserves pinned-cell hit-testing on editable fast-pool grids across pin/unpin transitions', async () => {
    const grid = await fixture<LyraDataGrid<WideEditRow>>(html`
      <lr-data-grid
        label="Pinned editable fast pool"
        row-key="id"
        editable
        style="display: block; width: 620px; --max-height: 240px; --row-height: 36px; --transition-duration: 0s"
        .columns=${makeColumns()}
        .data=${makeRows(200)}
      ></lr-data-grid>
    `);
    await settle(grid);
    const firstRow = () => bodyOf(grid).querySelector<HTMLElement>('[part~="row"][data-pool-fast]')!;
    expect(firstRow().hasAttribute('data-pool-abs')).to.equal(true);
    expect(getComputedStyle(firstRow()).contain).to.equal('strict');

    // Pinning columns drops absolute containment so Firefox sticky hit-testing reaches pinned cells.
    grid.pinColumn('id', 'start');
    grid.pinColumn('extra12', 'end');
    await settle(grid);
    expect(firstRow().hasAttribute('data-pool-abs')).to.equal(false);
    expect(getComputedStyle(firstRow()).contain).to.not.equal('strict');

    const body = bodyOf(grid);
    body.scrollLeft = 900;
    await settle(grid);
    const pressed: (string | undefined)[] = [];
    grid.shadowRoot!.addEventListener(
      'pointerdown',
      (event) => {
        pressed.push((event.target as Element).closest<HTMLElement>('[data-column-id]')?.dataset['columnId']);
      },
      { capture: true },
    );
    for (const id of ['id', 'extra12']) {
      const target = grid.shadowRoot!.querySelector<HTMLElement>(
        `[part~="row"][data-visible-index="1"] [data-column-id="${id}"]`,
      )!;
      await sendMouse({ type: 'click', position: center(target) });
      expect(pressed.splice(0), `pinned click on ${id}`).to.deep.equal([id]);
    }

    // Unpinning restores data-pool-abs and contain: strict.
    grid.pinColumn('id', false);
    grid.pinColumn('extra12', false);
    await settle(grid);
    expect(firstRow().hasAttribute('data-pool-abs')).to.equal(true);
    expect(getComputedStyle(firstRow()).contain).to.equal('strict');
  });
});
