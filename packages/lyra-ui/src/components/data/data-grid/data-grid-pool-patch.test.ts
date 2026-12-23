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
    grid.searchTerm = 'Lazy Search Hit';
    await grid.updateComplete;
    expect(grid.getProcessedRows().map((row) => row.id)).to.deep.equal([3]);
    grid.searchTerm = '';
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
});
