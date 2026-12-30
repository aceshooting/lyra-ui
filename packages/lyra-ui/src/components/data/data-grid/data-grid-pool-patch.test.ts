import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

interface PoolRow {
  id: number;
  name: string;
  team: string;
  score: number;
  meta: { tag: string };
}

function makePoolRows(count: number): PoolRow[] {
  const teams = ['Alpha', 'Beta', 'Gamma'];
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Row ${index + 1}`,
    team: teams[index % teams.length]!,
    score: (index + 1) * 10,
    meta: { tag: `tag-${index + 1}` },
  }));
}

const poolColumns: DataGridColumn<PoolRow>[] = [
  { id: 'id', field: 'id', label: 'ID', width: 70 },
  { id: 'name', field: 'name', label: 'Name', width: 160, editable: true },
  { id: 'team', field: 'team', label: 'Team', width: 120 },
  { id: 'score', field: 'score', label: 'Score', width: 100 },
];

describe('data-grid recycled pool, containment, in-place cell patching and lazy chunks', () => {
  it('applies CSS containment and reuses pooled row DOM nodes across virtual scroll jumps', async () => {
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Pool"
        row-key="id"
        striped
        style="--max-height: 240px; --row-height: 40px"
        .columns=${poolColumns}
        .data=${makePoolRows(200)}
      ></lr-data-grid>
    `);
    await grid.updateComplete;
    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const initialRows = [...body.querySelectorAll<HTMLElement>('[part~="row"][data-virtual-pooled]')];
    expect(initialRows.length).to.be.greaterThan(0);
    expect(initialRows.length).to.be.lessThan(30);

    const firstRow = initialRows[0]!;
    expect(firstRow.hasAttribute('data-fixed-height')).to.equal(true);
    expect(getComputedStyle(firstRow).contain).to.equal('strict');
    const firstCell = firstRow.querySelector<HTMLElement>('[part~="cell"]')!;
    expect(getComputedStyle(firstCell).contain).to.equal('strict');

    const initialSet = new Set(initialRows);
    for (const top of [1200, 3200, 5600]) {
      body.scrollTop = top;
      body.dispatchEvent(new Event('scroll'));
      await grid.updateComplete;
      const currentRows = [...body.querySelectorAll<HTMLElement>('[part~="row"][data-virtual-pooled]')];
      expect(currentRows.length).to.be.greaterThan(0);
      expect(currentRows.length).to.be.lessThan(30);
      const reused = currentRows.filter((row) => initialSet.has(row)).length;
      expect(reused, 'pooled row DOM nodes are reused across scroll positions').to.be.greaterThan(0);
      for (const row of currentRows) {
        const visibleIndex = Number(row.dataset['visibleIndex']);
        expect(row.hasAttribute('data-stripe')).to.equal(visibleIndex % 2 === 1);
      }
    }
  });

  it('pins the focused pool slot while scrolling and preserves row DOM identity on virtual detail expand', async () => {
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Virtual detail"
        row-key="id"
        style="--max-height: 240px; --row-height: 40px"
        .columns=${poolColumns}
        .data=${makePoolRows(120)}
        .rowDetail=${(row: PoolRow) => `Detail for ${row.name}`}
      ></lr-data-grid>
    `);
    await grid.updateComplete;
    const expandButton = grid.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
    expect(expandButton.getAttribute('aria-expanded')).to.equal('false');
    expandButton.click();
    await grid.updateComplete;
    expect(expandButton.isConnected).to.equal(true);
    expect(expandButton.getAttribute('aria-expanded')).to.equal('true');
    expect(grid.shadowRoot!.querySelector('[part="row-detail"]')?.textContent?.trim()).to.equal(
      'Detail for Row 1',
    );
    expandButton.click();
    await grid.updateComplete;
    expect(expandButton.getAttribute('aria-expanded')).to.equal('false');

    const cell = grid.shadowRoot!.querySelector<HTMLElement>(
      '[role="gridcell"][data-row-position="2"][data-column-position="1"]',
    )!;
    await focusByKeyboard(cell);
    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    body.scrollTop = 2000;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    const active = grid.shadowRoot!.activeElement as HTMLElement | null;
    expect(active === cell).to.equal(true);
    expect(active?.dataset['rowPosition']).to.equal('2');
  });

  it('rebases logical and visual scroll offsets cleanly past the 8M px scroll-height ceiling', async () => {
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Rebase"
        row-key="id"
        .columns=${poolColumns}
        .data=${makePoolRows(5)}
      ></lr-data-grid>
    `);
    await grid.updateComplete;
    const viewport = (
      grid as unknown as {
        viewport: {
          logicalToVisualScrollTop(logicalTop: number, totalHeight: number, viewport: number): number;
          visualToLogicalScrollTop(visualTop: number, totalHeight: number, viewport: number): number;
        };
      }
    ).viewport;
    expect(viewport.logicalToVisualScrollTop(1234, 50_000, 400)).to.equal(1234);
    expect(viewport.visualToLogicalScrollTop(1234, 50_000, 400)).to.equal(1234);
    const totalHeight = 20_000_000;
    const view = 500;
    const midVisual = viewport.logicalToVisualScrollTop(10_000_000, totalHeight, view);
    expect(midVisual).to.be.greaterThan(3_900_000);
    expect(midVisual).to.be.lessThan(4_100_000);
    const roundTripped = viewport.visualToLogicalScrollTop(midVisual, totalHeight, view);
    expect(Math.abs(roundTripped - 10_000_000)).to.be.lessThan(2);
  });

  it('patches plain-text cells in place via updateCells(), lazily materializes data, and falls back when needed', async () => {
    const cols: DataGridColumn<PoolRow>[] = [
      { id: 'id', field: 'id', label: 'ID', width: 70 },
      {
        id: 'name',
        field: 'name',
        label: 'Name',
        width: 160,
        editable: true,
        cellTitle: (row) => (row.name.startsWith('Patched') ? `Title: ${row.name}` : ''),
      },
      { id: 'score', field: 'score', label: 'Score', width: 100 },
      { id: 'tag', field: 'meta.tag', label: 'Tag', width: 120 },
      {
        id: 'custom',
        label: 'Custom',
        width: 120,
        value: (row) => row.team,
        valueSetter: (row, value) => ({ ...row, team: String(value) }),
      },
      {
        id: 'rich',
        field: 'score',
        label: 'Rich',
        width: 100,
        formatter: (value) => html`<strong>${String(value)}</strong>`,
      },
    ];
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Patchable"
        row-key="id"
        editable
        style="--max-height: 240px; --row-height: 40px"
        .columns=${cols}
        .data=${makePoolRows(120)}
      ></lr-data-grid>
    `);
    await grid.updateComplete;

    const nameCell = grid.shadowRoot!.querySelector<HTMLElement>(
      '[role="gridcell"][data-row-position="0"][data-column-id="name"]',
    )!;
    const textNodeBefore = [...nameCell.childNodes].find(
      (n) => n.nodeType === Node.TEXT_NODE && n.textContent === 'Row 1',
    )!;
    expect(textNodeBefore).to.not.equal(undefined);
    expect(textNodeBefore.textContent).to.equal('Row 1');

    // Empty / invalid patches return 0 without mutating anything.
    expect(grid.updateCells([])).to.equal(0);
    expect(grid.updateCells([{ rowKey: 999_999, columnId: 'name', value: 'Nope' }])).to.equal(0);
    expect(grid.updateCells([{ rowKey: 1, columnId: 'missing', value: 'Nope' }])).to.equal(0);

    // Pointed in-place patch updates the exact existing Text node + title synchronously.
    const applied = grid.updateCells([
      { rowKey: 1, columnId: 'name', value: 'Patched One' },
      { rowKey: 2, columnId: 'tag', value: 'patched-tag' },
      { rowKey: 2, columnId: 'custom', value: 'Delta' },
    ]);
    expect(applied).to.equal(3);
    expect(textNodeBefore.textContent).to.equal('Patched One');
    expect(nameCell.getAttribute('title')).to.equal('Title: Patched One');

    // Clearing title removes the attribute cleanly.
    expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Plain One' }])).to.equal(1);
    expect(nameCell.hasAttribute('title')).to.equal(false);

    // Scrolling away and back keeps patched values intact.
    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    body.scrollTop = 3000;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    body.scrollTop = 0;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(
      grid.shadowRoot!.querySelector('[role="gridcell"][data-row-position="0"][data-column-id="name"]')?.textContent?.trim(),
    ).to.equal('Plain One');
    expect(
      grid.shadowRoot!.querySelector('[role="gridcell"][data-row-position="1"][data-column-id="tag"]')?.textContent?.trim(),
    ).to.equal('patched-tag');

    // Reading `grid.data` lazily materializes the patched rows cleanly.
    expect(grid.data[0]!.name).to.equal('Plain One');
    expect(grid.data[1]!.meta.tag).to.equal('patched-tag');
    expect(grid.data[1]!.team).to.equal('Delta');

    // A pending lazy patch also materializes automatically when search/sort/filter changes.
    expect(grid.updateCells([{ rowKey: 3, columnId: 'name', value: 'Lazy Search Hit' }])).to.equal(1);
    grid.query = 'Lazy Search Hit';
    await grid.updateComplete;
    expect(grid.getProcessedRows().map((row) => row.id)).to.deep.equal([3]);
    grid.query = '';
    await grid.updateComplete;

    // Patching a rich formatter column or an active sort column falls back to full re-render cleanly.
    expect(grid.updateCells([{ rowKey: 1, columnId: 'rich', value: 777 }])).to.equal(1);
    await grid.updateComplete;
    expect(
      grid.shadowRoot!.querySelector('[role="gridcell"][data-row-position="0"][data-column-id="rich"] strong')?.textContent,
    ).to.equal('777');

    grid.sort = [{ id: 'score', desc: true }];
    await grid.updateComplete;
    expect(grid.updateCells([{ rowKey: 1, columnId: 'score', value: 99_999 }])).to.equal(1);
    await grid.updateComplete;
    expect(grid.getProcessedRows()[0]!.id).to.equal(1);
    body.scrollTop = 0;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(
      grid.shadowRoot!.querySelector('[role="gridcell"][data-row-position="0"][data-column-id="id"]')?.textContent?.trim(),
    ).to.equal('1');

    // Patching an actively edited cell falls back safely.
    grid.sort = [];
    await grid.updateComplete;
    expect(grid.startEditing(1, 'name')).to.equal(true);
    await grid.updateComplete;
    expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Edited Patch' }])).to.equal(1);
    await grid.updateComplete;
    expect(grid.data[0]!.name).to.equal('Edited Patch');
  });

  it('patches unkeyed rows via OccurrenceKeyMap and supports fast O(k) flat selection toggles', async () => {
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Fast selection"
        selectable="multiple"
        row-key="id"
        style="--max-height: 240px; --row-height: 40px"
        .columns=${poolColumns}
        .data=${makePoolRows(100)}
      ></lr-data-grid>
    `);
    await grid.updateComplete;
    const selectAll = grid.shadowRoot!.querySelector<HTMLInputElement>('[part="select-all-checkbox"]')!;
    const row0 = grid.shadowRoot!.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"]')!;
    const row1 = grid.shadowRoot!.querySelector<HTMLElement>('[part~="row"][data-visible-index="1"]')!;
    const cb0 = row0.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    const cb1 = row1.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

    grid.selectedKeys = [1];
    await grid.updateComplete;
    expect(row0.getAttribute('aria-selected')).to.equal('true');
    expect(cb0.checked).to.equal(true);
    expect(row1.getAttribute('aria-selected')).to.equal('false');
    expect(selectAll.indeterminate).to.equal(true);
    expect(selectAll.checked).to.equal(false);

    grid.selectedKeys = [1, 2];
    await grid.updateComplete;
    expect(row1.getAttribute('aria-selected')).to.equal('true');
    expect(cb1.checked).to.equal(true);
    expect(selectAll.indeterminate).to.equal(true);

    grid.selectedKeys = Array.from({ length: 100 }, (_, i) => i + 1);
    await grid.updateComplete;
    expect(selectAll.checked).to.equal(true);
    expect(selectAll.indeterminate).to.equal(false);

    grid.selectedKeys = [];
    await grid.updateComplete;
    expect(row0.getAttribute('aria-selected')).to.equal('false');
    expect(cb0.checked).to.equal(false);
    expect(selectAll.checked).to.equal(false);
    expect(selectAll.indeterminate).to.equal(false);

    // Unkeyed grid patch works through occurrence key replacement.
    const unkeyed = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid label="Unkeyed" .columns=${poolColumns} .data=${makePoolRows(5)}></lr-data-grid>
    `);
    await unkeyed.updateComplete;
    const firstKey = unkeyed.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')?.dataset['virtualItemKey']?.slice(11);
    expect(firstKey).to.be.a('string');
    expect(unkeyed.updateCells([{ rowKey: firstKey!, columnId: 'name', value: 'Unkeyed Patched' }])).to.equal(1);
    expect(unkeyed.data[0]!.name).to.equal('Unkeyed Patched');
  });

  it('lazy-loads grouping, header overlay manager, clipboard export, and error empty state on demand', async () => {
    const aggCols: DataGridColumn<PoolRow>[] = [
      { id: 'team', field: 'team', label: 'Team', width: 120 },
      { id: 'name', field: 'name', label: 'Name', width: 140, filterable: true },
      { id: 'score', field: 'score', label: 'Score', width: 100, aggregation: 'sum' },
    ];
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Lazy features"
        row-key="id"
        selectable="multiple"
        .columns=${aggCols}
        .data=${makePoolRows(9)}
      ></lr-data-grid>
    `);
    await grid.updateComplete;

    // 1. Grouping chunk loads on demand.
    grid.groupBy = 'team';
    await grid.updateComplete;
    await waitUntil(() => grid.shadowRoot!.querySelectorAll('[part="group-row"]').length === 3);
    expect(grid.shadowRoot!.querySelector('[part="group-aggregate"]')?.textContent?.trim()).to.not.equal('');

    // 2. Header overlay manager loads on demand and handles Escape cleanly.
    const filterBtn = grid.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-button"]')!;
    filterBtn.click();
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelector('[part="filter-panel"]')).to.not.equal(null);
    await sendKeys({ press: 'Escape' });
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelector('[part="filter-panel"]') === null).to.equal(true);

    // 3. Clipboard export chunk loads on demand.
    const copied = oneEvent(grid, 'lr-copy');
    const count = grid.copySelectedRows();
    expect(count).to.equal(9);
    await copied;

    // 4. Error empty state renders on demand.
    grid.error = true;
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelector('[part="error-row"]')).to.not.equal(null);
  });

  it('windows wide fixed-width columns horizontally in the imperative fast pool and patches cells in place', async () => {
    interface WideRow {
      id: number;
      [key: string]: string | number;
    }
    const wideColumns: DataGridColumn<WideRow>[] = Array.from({ length: 16 }, (_, c) => ({
      id: `c${c}`,
      field: `c${c}`,
      label: `Col ${c}`,
      width: 140,
      pinned: c === 0 ? 'left' : c === 15 ? 'right' : false,
      cellTitle: c === 1 ? (row) => (String(row['c1']).startsWith('Hot') ? `Tip ${row['c1']}` : '') : undefined,
    }));
    const wideRows: WideRow[] = Array.from({ length: 120 }, (_, i) => {
      const row: WideRow = { id: i + 1 };
      for (let c = 0; c < 16; c += 1) row[`c${c}`] = `R${i}C${c}`;
      return row;
    });
    const grid = await fixture<LyraDataGrid<WideRow>>(html`
      <lr-data-grid
        label="Wide fast pool"
        row-key="id"
        selectable="multiple"
        style="display: block; width: 640px; --max-height: 240px; --row-height: 40px"
        .columns=${wideColumns}
        .data=${wideRows}
      ></lr-data-grid>
    `);
    await grid.updateComplete;

    const firstRow = grid.shadowRoot!.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"]')!;
    const initialColIds = [...firstRow.querySelectorAll<HTMLElement>('[data-column-id]')].map(
      (cell) => cell.dataset['columnId'],
    );
    expect(initialColIds.length, 'off-screen columns are windowed out').to.be.lessThan(16);
    expect(initialColIds).to.include('c0');
    expect(initialColIds).to.include('c15');
    expect(firstRow.querySelectorAll('[part="pin-indicator"]').length).to.equal(2);

    // In-place fast-pool cell patch updates exact Text node and title attribute without re-render.
    const c1Cell = firstRow.querySelector<HTMLElement>('[data-column-id="c1"]')!;
    const textNode = c1Cell.firstChild as Text;
    expect(textNode.data).to.equal('R0C1');
    expect(grid.updateCells([{ rowKey: 1, columnId: 'c1', value: 'Hot One' }])).to.equal(1);
    expect(textNode.data).to.equal('Hot One');
    expect(c1Cell.getAttribute('title')).to.equal('Tip Hot One');
    expect(grid.updateCells([{ rowKey: 1, columnId: 'c1', value: 'Cool One' }])).to.equal(1);
    expect(textNode.data).to.equal('Cool One');
    expect(c1Cell.hasAttribute('title')).to.equal(false);

    // Patching an off-screen column updates data and shows once scrolled horizontally into view.
    expect(grid.updateCells([{ rowKey: 1, columnId: 'c10', value: 'Offscreen Patched' }])).to.equal(1);
    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    body.scrollLeft = 1100;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    const header = grid.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    expect(header.style.getPropertyValue('--data-grid-scroll-translation')).to.equal('-1100px');
    const c10Cell = grid.shadowRoot!.querySelector<HTMLElement>(
      '[part~="row"][data-visible-index="0"] [data-column-id="c10"]',
    );
    expect(c10Cell?.textContent?.trim()).to.equal('Offscreen Patched');

    // Scroll vertically and horizontally back; pinned + focused slots survive cleanly.
    body.scrollLeft = 0;
    body.scrollTop = 1600;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelectorAll('[part~="row"][data-virtual-pooled]').length).to.be.greaterThan(0);
  });

  it('handles striped toggle, fast-pool focus pinning, selectableRows, checkbox clicks, and reconnect', async () => {
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Fast pool lifecycle"
        row-key="id"
        selectable="multiple"
        .selectableRows=${(row: PoolRow) => row.id % 2 === 1}
        style="--max-height: 240px; --row-height: 40px"
        .columns=${poolColumns}
        .data=${makePoolRows(150)}
      ></lr-data-grid>
    `);
    await grid.updateComplete;

    // Toggling striped reflects the attribute without a full render cycle.
    grid.striped = true;
    await grid.updateComplete;
    expect(grid.hasAttribute('striped')).to.equal(true);
    grid.striped = false;
    await grid.updateComplete;
    expect(grid.hasAttribute('striped')).to.equal(false);

    // Disabled checkbox respects selectableRows; clicking enabled checkbox selects the row.
    const row0Cb = grid.shadowRoot!.querySelector<HTMLInputElement>(
      '[part~="row"][data-visible-index="0"] input[type="checkbox"]',
    )!;
    const row1Cb = grid.shadowRoot!.querySelector<HTMLInputElement>(
      '[part~="row"][data-visible-index="1"] input[type="checkbox"]',
    )!;
    expect(row0Cb.disabled).to.equal(false);
    expect(row1Cb.disabled).to.equal(true);
    row0Cb.click();
    await grid.updateComplete;
    expect(grid.selectedKeys).to.deep.equal([1]);

    // Single selection mode switches checkbox to radio cleanly.
    grid.selectionMode = 'single';
    await grid.updateComplete;
    expect(
      grid.shadowRoot!.querySelector('[part~="row"][data-visible-index="0"] input[type="radio"]') !== null,
    ).to.equal(true);

    // Keyboard focus pins its fast-pool row across scroll jumps and moves tabindex on ArrowRight.
    const cell = grid.shadowRoot!.querySelector<HTMLElement>(
      '[role="gridcell"][data-row-position="2"][data-column-position="1"]',
    )!;
    await focusByKeyboard(cell);
    await sendKeys({ press: 'ArrowRight' });
    await grid.updateComplete;
    const nextCell = grid.shadowRoot!.querySelector<HTMLElement>(
      '[role="gridcell"][data-row-position="2"][data-column-position="2"]',
    )!;
    expect(nextCell.getAttribute('tabindex')).to.equal('0');
    expect(cell.getAttribute('tabindex')).to.equal('-1');

    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    body.scrollTop = 3200;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(grid.shadowRoot!.activeElement === nextCell).to.equal(true);
    expect(nextCell.getAttribute('tabindex')).to.equal('0');

    // Scrolling back to top and shrinking viewport retires extra slots into the spare pool.
    body.scrollTop = 0;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    grid.style.setProperty('--max-height', '120px');
    body.scrollTop = 800;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelectorAll('[part~="row"][data-virtual-pooled]').length).to.be.greaterThan(0);

    // Disconnect and reconnect repopulates the fast pool via resume().
    const parent = grid.parentElement!;
    grid.remove();
    parent.append(grid);
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelectorAll('[part~="row"][data-virtual-pooled]').length).to.be.greaterThan(0);

    // Dragstart on a header control or without dataTransfer is prevented cleanly after gestures load.
    grid.reorderable = true;
    grid.columns = [
      { id: 'id', field: 'id', label: 'ID', width: 70, filterable: true },
      { id: 'name', field: 'name', label: 'Name', width: 160 },
    ];
    await grid.updateComplete;
    const headerCell = grid.shadowRoot!.querySelector<HTMLElement>('[role="columnheader"][data-column-id="id"]')!;
    const filterBtn = headerCell.querySelector<HTMLButtonElement>('[part="filter-button"]')!;
    const controlDrag = new DragEvent('dragstart', { bubbles: true, cancelable: true, composed: true });
    filterBtn.dispatchEvent(controlDrag);
    expect(controlDrag.defaultPrevented).to.equal(true);
    const bareDrag = new DragEvent('dragstart', { bubbles: true, cancelable: true, composed: true });
    headerCell.dispatchEvent(bareDrag);
    expect(bareDrag.defaultPrevented).to.equal(true);
  });

  it('positions unpinned fast-pool cells via absolute translate in LTR and RTL and recycles cells in place on horizontal scroll', async () => {
    interface WideRow {
      id: number;
      [key: string]: string | number;
    }
    const cols: DataGridColumn<WideRow>[] = Array.from({ length: 18 }, (_, c) => ({
      id: `c${c}`,
      field: `c${c}`,
      label: `Col ${c}`,
      width: c % 3 === 0 ? 110 : 130,
      align: c % 2 === 0 ? 'start' : 'end',
      cellTitle: c === 2 ? (row) => `Tip ${String(row['c2'])}` : undefined,
    }));
    const rows: WideRow[] = Array.from({ length: 120 }, (_, i) => {
      const row: WideRow = { id: i + 1 };
      for (let c = 0; c < 18; c += 1) row[`c${c}`] = `R${i}C${c}`;
      return row;
    });

    for (const dir of ['ltr', 'rtl'] as const) {
      for (const selectable of ['none', 'multiple'] as const) {
        const grid = await fixture<LyraDataGrid<WideRow>>(html`
          <lr-data-grid
            label="Abs pool"
            dir=${dir}
            row-key="id"
            selectable=${selectable}
            style="display: block; width: 620px; --max-height: 220px; --row-height: 36px"
            .columns=${cols}
            .data=${rows}
          ></lr-data-grid>
        `);
        await grid.updateComplete;

        const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
        const header = grid.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
        const row0 = body.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"]')!;
        expect(row0.hasAttribute('data-pool-abs')).to.equal(true);
        expect(getComputedStyle(row0).display).to.equal('block');
        const firstDataCell = row0.querySelector<HTMLElement>('[data-column-id="c0"]')!;
        expect(getComputedStyle(firstDataCell).position).to.equal('absolute');
        expect(getComputedStyle(firstDataCell).contain).to.equal('strict');
        // One compositor layer per row and one for the scrolled content; a layer per cell slows every scroll step.
        expect(row0.style.transform).to.contain('translate3d(');
        expect(firstDataCell.style.transform).to.match(/^translate\(/);
        expect(getComputedStyle(body).willChange).to.equal('scroll-position');

        // Header and body cells align pixel-for-pixel in both LTR and RTL (with and without selection).
        for (const id of ['c0', 'c1', 'c2']) {
          const hRect = header.querySelector<HTMLElement>(`[data-column-id="${id}"]`)!.getBoundingClientRect();
          const bRect = row0.querySelector<HTMLElement>(`[data-column-id="${id}"]`)!.getBoundingClientRect();
          expect(Math.abs(hRect.left - bRect.left), `${dir}/${selectable} ${id} left`).to.be.at.most(1);
          expect(Math.abs(hRect.width - bRect.width), `${dir}/${selectable} ${id} width`).to.be.at.most(1);
        }

        // Track existing row and surviving cell DOM references before horizontal scroll.
        const rowsBefore = new Set(body.querySelectorAll<HTMLElement>('[part~="row"]'));
        const c2Cell = row0.querySelector<HTMLElement>('[data-column-id="c2"]')!;
        expect(c2Cell.getAttribute('title')).to.equal('Tip R0C2');

        // Scroll horizontally across the table: rows stay mounted in place (no teardown).
        const maxX = Math.max(0, body.scrollWidth - body.clientWidth);
        const scrollTo = (logical: number): void => {
          body.scrollLeft = dir === 'rtl' ? -logical : logical;
          body.dispatchEvent(new Event('scroll'));
        };
        scrollTo(Math.round(maxX * 0.5));
        await grid.updateComplete;
        const row0Mid = body.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"]')!;
        expect(rowsBefore.has(row0Mid), `${dir}/${selectable} keeps pooled row DOM alive on h-scroll`).to.equal(true);

        // Scroll all the way to the trailing edge: true last column has zero trailing border, others keep theirs.
        scrollTo(maxX);
        await grid.updateComplete;
        const lastCell = row0Mid.querySelector<HTMLElement>('[data-column-id="c17"]')!;
        expect(lastCell.hasAttribute('data-last-col')).to.equal(true);
        expect(getComputedStyle(lastCell).borderInlineEndWidth).to.equal('0px');
        const prevCell = row0Mid.querySelector<HTMLElement>('[data-column-id="c16"]')!;
        expect(prevCell.hasAttribute('data-last-col')).to.equal(false);
        expect(Number.parseFloat(getComputedStyle(prevCell).borderInlineEndWidth)).to.be.greaterThan(0);
        // Recycled cell from c2 (which had title) clears stale title on non-title column.
        expect(lastCell.hasAttribute('title')).to.equal(false);

        // Combine vertical scroll (retiring/popping spare rows) with horizontal shift back to start.
        body.scrollTop = 1800;
        body.dispatchEvent(new Event('scroll'));
        await grid.updateComplete;
        scrollTo(0);
        body.scrollTop = 0;
        body.dispatchEvent(new Event('scroll'));
        await grid.updateComplete;
        expect(body.querySelector('[part~="row"][data-visible-index="0"] [data-column-id="c0"]')?.textContent).to.equal('R0C0');
      }
    }
  });

  it('loads toolbar search, pager, and selection modules lazily when activated', async () => {
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`
      <lr-data-grid
        label="Lazy controls"
        row-key="id"
        style="--max-height: 220px; --row-height: 36px"
        .columns=${poolColumns}
        .data=${makePoolRows(100)}
      ></lr-data-grid>
    `);
    await grid.updateComplete;

    // Activating search loads header panels on demand and supports typing + clearing.
    grid.withSearch = true;
    await grid.updateComplete;
    const search = grid.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
    expect(search).to.not.equal(null);
    search.value = 'Row 100';
    search.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await grid.updateComplete;
    expect(grid.filteredCount).to.equal(1);
    grid.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!.click();
    await grid.updateComplete;
    expect(grid.filteredCount).to.equal(100);

    // Activating pagination shows the pager and changes pages cleanly.
    grid.paginate = true;
    grid.pageSize = 10;
    await grid.updateComplete;
    expect(grid.shadowRoot!.querySelector('[part="pager"]')).to.not.equal(null);
    expect(grid.getVisibleRows().length).to.equal(10);

    // Activating selection loads data-grid-selection lazily and selects rows cleanly.
    grid.selectable = 'multiple';
    await grid.updateComplete;
    const selectAll = grid.shadowRoot!.querySelector<HTMLInputElement>('[part="select-all-checkbox"]')!;
    expect(selectAll.disabled).to.equal(false);
    selectAll.click();
    await grid.updateComplete;
    expect(grid.selectedKeys.length).to.equal(10);

    // Custom searchFn on flat grid + adoptedCallback with error state + grouped updateCells().
    grid.paginate = false;
    grid.searchFn = (value, term) => String(value).includes(term);
    grid.query = 'Row 100';
    await grid.updateComplete;
    expect(grid.filteredCount).to.equal(1);
    grid.searchFn = null;
    grid.query = '';
    await grid.updateComplete;

    grid.error = true;
    await grid.updateComplete;
    grid.adoptedCallback();
    grid.error = false;
    await grid.updateComplete;

    grid.groupBy = 'team';
    grid.expandedKeys = ['group:team:0:s:Alpha'];
    await grid.updateComplete;
    expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Grouped Patch' }])).to.equal(1);
    await grid.updateComplete;
    expect(grid.getVisibleRows().find((r) => r.id === 1)?.name).to.equal('Grouped Patch');
  });

  it('reconciles spare rows, focused cells, spare cell pools, titles, and resized widths across horizontal scroll', async () => {
    interface VarRow {
      id: number;
      [key: string]: string | number;
    }
    // Narrow left columns + wide right columns force cell pool shrink/grow across horizontal scroll.
    const varCols: DataGridColumn<VarRow>[] = Array.from({ length: 18 }, (_, c) => ({
      id: `c${c}`,
      field: `c${c}`,
      label: `Col ${c}`,
      width: c < 9 ? 80 : 240,
      cellTitle: c === 1 ? (row) => (row.id % 2 === 1 ? `Tip ${row.id}` : undefined) : undefined,
    }));
    const varRows: VarRow[] = Array.from({ length: 80 }, (_, i) => {
      const row: VarRow = { id: i + 1 };
      for (let c = 0; c < 18; c += 1) row[`c${c}`] = `R${i}C${c}`;
      return row;
    });
    const grid = await fixture<LyraDataGrid<VarRow>>(html`
      <lr-data-grid
        label="Spare & focus h-scroll"
        row-key="id"
        style="display: block; width: 480px; --max-height: 200px; --row-height: 36px"
        .columns=${varCols}
        .data=${varRows}
      ></lr-data-grid>
    `);
    await grid.updateComplete;
    // Give c17 an explicit user-resized width so its --column-authored-width is cleared on recycle.
    grid.setState({ widths: { c17: 260 } });
    await grid.updateComplete;

    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const c0 = body.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"] [data-column-id="c0"]')!;
    const c1 = body.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"] [data-column-id="c1"]')!;
    expect(c1.getAttribute('title')).to.equal('Tip 1');

    // Focus c0 at scrollLeft=0, then press End so c17 enters as the focused column.
    await focusByKeyboard(c0);
    await grid.updateComplete;
    expect(c0.getAttribute('tabindex')).to.equal('0');
    await sendKeys({ press: 'End' });
    await grid.updateComplete;
    const c17AfterEnd = body.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"] [data-column-id="c17"]')!;
    expect(c17AfterEnd.getAttribute('tabindex')).to.equal('0');
    expect(c17AfterEnd.style.getPropertyValue('--column-authored-width')).to.equal('');

    // Scroll right to maxX (fewer wide columns fit -> excess cells stored in spareCells), then back to 0 (pops spareCells).
    const maxX = Math.max(0, body.scrollWidth - body.clientWidth);
    body.scrollLeft = maxX;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(Boolean(body.querySelector('[part~="row"][data-visible-index="0"] [data-column-id="c0"]'))).to.equal(false);

    body.scrollLeft = 0;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(Boolean(body.querySelector('[part~="row"][data-visible-index="0"] [data-column-id="c0"]'))).to.equal(true);
    // Press Home while scrolled to 0: c17 was only mounted for focus, so it exits while focused!
    await sendKeys({ press: 'Home' });
    await grid.updateComplete;
    expect(Boolean(body.querySelector('[part~="row"][data-visible-index="0"] [data-column-id="c17"]'))).to.equal(false);
    const c0Home = body.querySelector<HTMLElement>('[part~="row"][data-visible-index="0"] [data-column-id="c0"]')!;
    expect(c0Home.getAttribute('tabindex')).to.equal('0');

    // Scroll vertically so an even-id row (no cellTitle) reuses a row slot that previously showed a title on c1.
    body.scrollTop = 1000;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    const evenIdRow = Array.from(body.querySelectorAll<HTMLElement>('[part~="row"]')).find(
      (r) => Number(r.dataset['visibleIndex']) % 2 === 1,
    )!;
    expect(evenIdRow.querySelector('[data-column-id="c1"]')?.hasAttribute('title')).to.equal(false);

    // Scroll to the bottom edge (trailing overscan shrinks active rows and retires extras into #spare),
    // shift columns horizontally to advance #colGen, then scroll back mid-table so #spare slots pop and reconcile.
    body.scrollTop = body.scrollHeight;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    body.scrollLeft = maxX;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    body.scrollTop = 400;
    body.dispatchEvent(new Event('scroll'));
    await grid.updateComplete;
    expect(body.querySelector('[part~="row"][data-visible-index="14"] [data-column-id="c17"]')?.textContent).to.equal('R14C17');
  });
});

describe('data-grid recycled pool over sparse and changing cells', () => {
  const settle = async (grid: LyraDataGrid<PoolRow>): Promise<void> => {
    await grid.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  };

  it('patches titles, selection and pinned focus rows as the pooled window moves and columns shrink', async () => {
    const data = makePoolRows(400);
    data[2] = 'stray' as unknown as PoolRow;
    const columns: DataGridColumn<PoolRow>[] = [
      { id: 'name', field: 'name', label: 'Name', width: 160, cellTitle: (row) => (row.score % 20 ? `Score ${row.score}` : '') },
      { id: 'team', field: 'team', label: 'Team', width: 120 },
      { id: 'score', field: 'score', label: 'Score', width: 100 },
    ];
    const grid = await fixture<LyraDataGrid<PoolRow>>(html`<lr-data-grid label="Pool" row-key="id" selectable="multiple"
      style="--max-height: 240px; --row-height: 40px; inline-size: 600px" .columns=${columns} .data=${data}
      .canSelectRow=${(row: PoolRow) => row.id % 2 === 1}></lr-data-grid>`);
    await settle(grid);
    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    grid.selectedKeys = [1, 5];
    await settle(grid);
    expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Renamed' }, { rowKey: 2, columnId: 'name', value: 'Other' },
      { rowKey: 399, columnId: 'name', value: 'Offscreen' }])).to.equal(3);
    await focusByKeyboard(body.querySelector<HTMLElement>('[role="gridcell"][data-row-position="0"]')!);
    for (const top of [2000, 6000, 40, 9000]) {
      body.scrollTop = top;
      body.dispatchEvent(new Event('scroll'));
      await settle(grid);
    }
    grid.data = [...grid.data];
    await settle(grid);
    grid.columns = columns.slice(0, 2);
    await settle(grid);
    body.scrollTop = 0;
    body.dispatchEvent(new Event('scroll'));
    await settle(grid);
    expect(body.textContent).to.contain('Renamed');
    expect(body.querySelectorAll('[role="row"][aria-selected="true"], [part~="row"][aria-selected="true"]').length).to.be.greaterThan(0);
  });
});

it('reports patched rows through selectedRows, copies and facets after an in-place updateCells()', async () => {
  const grid = await fixture<LyraDataGrid<PoolRow>>(html`<lr-data-grid label="Pool" row-key="id" selectable
    .columns=${poolColumns} .data=${makePoolRows(3)} .selectedKeys=${[1]}></lr-data-grid>`);
  await grid.updateComplete;
  expect(grid.selectedRows.map((row) => row.name)).to.deep.equal(['Row 1']);
  expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Patched' }])).to.equal(1);
  expect(grid.selectedRows.map((row) => row.name)).to.deep.equal(['Patched']);
  expect(grid.updateCells([{ rowKey: 2, columnId: 'team', value: 'Delta' }])).to.equal(1);
  expect([...grid.getColumnFacets('team').uniqueValues.keys()]).to.include('Delta');
});

it('patches array rows, missing nested records and rows outside the current page', async () => {
  const arrays = await fixture<LyraDataGrid<string[]>>(html`<lr-data-grid label="Arrays" .rowKey=${(row: string[]) => row[0]!}
    .columns=${[{ id: 'key', field: '0' }, { id: 'text', field: '1' }]} .data=${[['a', 'one'], ['b', 'two']]}></lr-data-grid>`);
  await arrays.updateComplete;
  expect(arrays.updateCells([{ rowKey: 'b', columnId: 'text', value: 'patched' }])).to.equal(1);
  expect(arrays.data).to.deep.equal([['a', 'one'], ['b', 'patched']]);

  const columns: DataGridColumn<PoolRow>[] = [
    { id: 'name', field: 'name', label: 'Name', cellTitle: () => undefined },
    { id: 'team', field: 'team', label: 'Team' },
    { id: 'tag', field: 'extra.tag', label: 'Tag' },
  ];
  const grid = await fixture<LyraDataGrid<PoolRow>>(html`<lr-data-grid label="Pages" row-key="id" paginate page-size="2"
    .columns=${columns} .data=${makePoolRows(4)}></lr-data-grid>`);
  await grid.updateComplete;
  const text = (): string => grid.shadowRoot!.querySelector('[part="body"]')!.textContent!;
  expect(grid.updateCells([
    { rowKey: 1, columnId: 'name', value: 'Shown' },
    { rowKey: 1, columnId: 'tag', value: 'Nested' },
    { rowKey: 4, columnId: 'name', value: 'Next page' },
  ])).to.equal(3);
  await grid.updateComplete;
  expect(text()).to.contain('Shown').and.to.contain('Nested').and.not.to.contain('Next page');
  expect(grid.data[3]!.name).to.equal('Next page');

  grid.filters = [{ id: 'team', value: 'Alpha' }];
  await grid.updateComplete;
  expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Kept' }])).to.equal(1);
  await grid.updateComplete;
  expect(text()).to.contain('Kept');
  expect(grid.updateCells([{ rowKey: 1, columnId: 'team', value: 'Beta' }])).to.equal(1);
  await grid.updateComplete;
  expect(text()).not.to.contain('Kept');
});

it('clears pending patches on fresh data replacement and updates cached display rows in place', async () => {
  const grid = await fixture<LyraDataGrid<PoolRow>>(html`<lr-data-grid label="Pool" row-key="id" selectable="multiple"
    paginate page-size="3" .columns=${poolColumns} .data=${makePoolRows(6)}></lr-data-grid>`);
  await grid.updateComplete;
  const model = (grid as unknown as { model: { displayItems: readonly unknown[]; displayIndexes: { has(k: string): boolean } } }).model;
  // Materialize display items and indexes before patching & selecting on a paginated flat grid.
  expect(model.displayItems.length).to.equal(3);
  expect(model.displayIndexes.has('row:number:1')).to.equal(true);
  grid.selectedKeys = [1, 2];
  await grid.updateComplete;
  expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Live' }])).to.equal(1);
  expect(grid.shadowRoot!.querySelector('[part="body"]')!.textContent).to.contain('Live');
  // Replacing data directly discards pending cell patches cleanly.
  grid.data = makePoolRows(4);
  await grid.updateComplete;
  expect(grid.shadowRoot!.querySelector('[part="body"]')!.textContent).to.contain('Row 1');
});

describe('updateCells with callbacks that read another field', () => {
  async function mount(column: DataGridColumn<PoolRow>): Promise<LyraDataGrid<PoolRow>> {
    const columns = [{ field: 'name', ...column }, { field: 'score' }];
    return fixture<LyraDataGrid<PoolRow>>(html`<lr-data-grid label="Scores" row-key="id"
      .columns=${columns} .data=${makePoolRows(2)}></lr-data-grid>`);
  }

  async function raiseScore(grid: LyraDataGrid<PoolRow>): Promise<void> {
    expect(grid.updateCells([{ rowKey: 1, columnId: 'score', value: 30 }])).to.equal(1);
    await grid.updateComplete;
  }

  function names(grid: LyraDataGrid<PoolRow>): string[] {
    return Array.from(grid.shadowRoot!.querySelectorAll('[part="body"] [data-column-id="name"]'),
      cell => cell.textContent!.trim());
  }

  it('moves a row when the comparator uses the patched field', async () => {
    const grid = await mount({ comparator: (_a, _b, a, b) => a.score - b.score });
    grid.sort = [{ id: 'name', desc: false }];
    await grid.updateComplete;
    expect(names(grid)).to.deep.equal(['Row 1', 'Row 2']);
    await raiseScore(grid);
    expect(names(grid)).to.deep.equal(['Row 2', 'Row 1']);
  });

  it('admits a previously filtered row when a custom predicate starts matching', async () => {
    const grid = await mount({ filterFn: (_value, threshold, row) => row.score >= Number(threshold) });
    grid.filters = [{ id: 'name', value: 20 }];
    await grid.updateComplete;
    expect(names(grid)).to.deep.equal(['Row 2']);
    await raiseScore(grid);
    expect(names(grid)).to.deep.equal(['Row 1', 'Row 2']);
  });

  it('refreshes a total in another column', async () => {
    const grid = await mount({ footer: rows => rows.reduce((total, row) => total + row.score, 0) });
    const total = () => grid.shadowRoot!.querySelector('[part="footer-cell"][data-column-id="name"]')?.textContent?.trim();
    expect(total()).to.equal('30');
    await raiseScore(grid);
    expect(total()).to.equal('50');
  });
});
