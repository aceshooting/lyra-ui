import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';

interface Row {
  id: string;
  name: string;
  group: string;
  score: number | null;
  notes: string;
}

const sampleRows: Row[] = [
  { id: 'r1', name: 'Alpha', group: 'G1', score: 0, notes: 'First note' },
  { id: 'r2', name: 'Beta', group: 'G1', score: -5, notes: 'Second note' },
  { id: 'r3', name: 'Gamma', group: 'G2', score: null, notes: 'Third note' },
  { id: 'r4', name: 'Delta', group: 'G2', score: 10, notes: 'Fourth note' },
];

describe('lr-table coverage backfill', () => {
  afterEach(() => {
    try {
      localStorage.removeItem('lr-table:cov-persist');
    } catch {
      /* ignore */
    }
  });

  it('coerces multiple selected/expanded keys to single mode, handles non-array rows, sticky end columns, and barValue zero/null maxima', async () => {
    const columns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', sticky: 'start', cell: (row) => row.name },
      { key: 'score', label: 'Score', cell: (row) => String(row.score ?? ''), barValue: (row) => row.score },
      { key: 'notes', label: 'Notes', sticky: 'end', cell: (row) => row.notes },
    ];
    const el = await fixture<LyraTable<Row>>(html`<lr-table
      aria-label="Coverage table"
      style="display: block; width: 420px"
      selection-mode="multiple"
      expansion-mode="multiple"
      .rowKey=${(row: Row) => row.id}
      .columns=${columns}
      .rows=${sampleRows}
      .selectedRowKeys=${['r1', 'r2']}
      .expandedRowKeys=${['r1', 'r2']}
      .expandedContent=${(row: Row) => html`<div>Detail: ${row.name}</div>`}
    ></lr-table>`);
    await el.updateComplete;

    // Coercing selectionMode from multiple -> single after mount emits lr-selection-change (L2433, L2441).
    const selEvent = oneEvent(el, 'lr-selection-change');
    el.selectionMode = 'single';
    const detail = (await selEvent).detail as { selectedRowKeys: string[] };
    expect(detail.selectedRowKeys).to.deep.equal(['r1']);

    // Coercing expansionMode from multiple -> single narrows expandedRowKeys (L2456).
    el.expansionMode = 'single';
    await el.updateComplete;
    expect([...el.expandedRowKeys]).to.deep.equal(['r1']);

    // Click expand toggle button to collapse a row (L3245).
    const expandBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="row-expand-toggle"]')!;
    expandBtn.click();
    await el.updateComplete;
    expect([...el.expandedRowKeys]).to.deep.equal([]);

    // barValue when all rows have <= 0 / null exercises max === 0 path and barMaxCache reuse (L2645, L2665).
    el.rows = sampleRows.slice(0, 3);
    await el.updateComplete;
    el.caption = 'Updated caption';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('tbody tr[data-row-key]').length).to.equal(3);

    // Non-array rows degrades cleanly to empty rows (L561).
    el.rows = 'not-an-array' as unknown as Row[];
    await el.updateComplete;
    expect(el.rows).to.deep.equal([]);

    // Pagination with pageSize 0 hits pageCount zero branch (L2059).
    el.rows = sampleRows;
    el.pageSize = 0;
    await el.updateComplete;
    expect(el.page).to.equal(1);
  });

  it('exercises column resize pointer move/cancel/up, mismatched pointerId, and keyboard resizing in LTR and RTL', async () => {
    const columns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', resizable: true, width: '160px', cell: (row) => row.name },
      { key: 'notes', label: 'Notes', resizable: true, cell: (row) => row.notes },
    ];
    const el = await fixture<LyraTable<Row>>(html`<lr-table
      aria-label="Resizable table"
      style="display: block; width: 480px"
      .rowKey=${(row: Row) => row.id}
      .columns=${columns}
      .rows=${sampleRows}
    ></lr-table>`);
    await el.updateComplete;

    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    expect(handle).to.not.equal(null);

    // Pointer resize + mismatched pointerId ignored + pointercancel reverts width (L1423-1578).
    handle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 3, clientX: 160, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 99, clientX: 250, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3, clientX: 220, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 99, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 3, bubbles: true }));
    await el.updateComplete;

    // Keyboard resize in LTR then RTL (L1470).
    await focusByKeyboard(handle);
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;
  });

  it('navigates headers and body rows with Arrow keys, Home, End in LTR and RTL, and renders group footers with row totals', async () => {
    const columns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', cell: (row) => row.name, footer: (rows) => `Count: ${rows.length}` },
      { key: 'group', label: 'Group', cell: (row) => row.group },
      {
        key: 'score',
        label: 'Score',
        align: 'end',
        cell: (row) => String(row.score ?? ''),
        footer: (rows) => String(rows.reduce((s, r) => s + (r.score ?? 0), 0)),
      },
    ];
    const el = await fixture<LyraTable<Row>>(html`<lr-table
      aria-label="Grouped table"
      style="display: block; width: 480px"
      .rowKey=${(row: Row) => row.id}
      .groupBy=${(row: Row) => row.group}
      .columns=${columns}
      .rows=${sampleRows}
      .groupFooter=${true}
      .rowTotal=${(row: Row) => String(row.score ?? 0)}
      .grandTotal=${(rows: readonly Row[]) => String(rows.length)}
      .expandedContent=${(row: Row) => html`<span>${row.notes}</span>`}
    ></lr-table>`);
    await el.updateComplete;

    // Group footer with column footers + rowTotal + expand column (L2146, L2201, L2203).
    expect(el.shadowRoot!.querySelectorAll('[part="group-footer"]').length).to.equal(2);

    // Also test function groupFooter returning a record for G1 and null for G2.
    el.groupFooter = (key: string | number) => (key === 'G1' ? { name: 'Sub G1' } : null);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="group-footer"]').length).to.equal(1);

    // Header keyboard navigation: ArrowRight, End, Home, ArrowLeft in LTR and RTL (L3202, L3302-3314).
    const firstHeader = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-col-key="name"]')!;
    await focusByKeyboard(firstHeader);
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-col-key')).to.equal('group');
    await sendKeys({ press: 'End' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-col-key')).to.equal('score');
    await sendKeys({ press: 'Home' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-col-key')).to.equal('name');

    // RTL header navigation.
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-col-key')).to.equal('group');
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-col-key')).to.equal('name');

    // Body row keyboard navigation: ArrowDown, End, Home, ArrowUp to row 0 and ArrowUp to header (L3406-3424).
    const firstRow = el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!;
    await focusByKeyboard(firstRow);
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    await sendKeys({ press: 'End' });
    await el.updateComplete;
    await sendKeys({ press: 'Home' });
    await el.updateComplete;
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.tagName.toLowerCase()).to.equal('th');
  });

  it('measures priority overflow without header row, rehomes focused hidden column, stacks automatically, and restores persisted visibility', async () => {
    localStorage.setItem('lr-table:cov-persist', JSON.stringify({ priorityColumnsVisible: true }));
    const columns: TableColumn<Row>[] = [
      { key: 'name', label: 'Very Wide Column One Name', width: '200px', cell: (row) => row.name },
      { key: 'group', label: 'Medium Priority Column', priority: 'medium', width: '200px', cell: (row) => row.group },
      { key: 'notes', label: 'Low Priority Column Notes', priority: 'low', width: '200px', cell: (row) => row.notes },
    ];

    // without-header-row inside a narrow container exercises L1771 and L1852.
    const headless = await fixture<LyraTable<Row>>(html`<lr-table
      aria-label="Headless responsive table"
      style="display: block; width: 240px"
      without-header-row
      stack="auto"
      .rowKey=${(row: Row) => row.id}
      .columns=${columns}
      .rows=${sampleRows}
    ></lr-table>`);
    await waitUntil(() => headless.shadowRoot!.querySelectorAll('tbody tr').length === 4);
    await new Promise(resolve => requestAnimationFrame(resolve));

    // Table with header row: focus low-priority header, then shrink container to rehome focused column (L1952, L1955).
    const responsive = await fixture<LyraTable<Row>>(html`<lr-table
      aria-label="Responsive table"
      style="display: block; width: 700px"
      .rowKey=${(row: Row) => row.id}
      .columns=${columns}
      .rows=${sampleRows}
    ></lr-table>`);
    await responsive.updateComplete;
    const lowHeader = responsive.shadowRoot!.querySelector<HTMLElement>('thead th[data-col-key="notes"]')!;
    await focusByKeyboard(lowHeader);
    responsive.style.width = '220px';
    await waitUntil(() =>
      responsive.shadowRoot!.querySelector('[part="base"]')?.hasAttribute('data-hide-priority-low') === true,
    'low priority column hides');
    await responsive.updateComplete;

    // Persisted priorityColumnsVisible restored when storage-key is set at mount.
    const persisted = await fixture<LyraTable<Row>>(html`<lr-table
      aria-label="Persisted table"
      storage-key="cov-persist"
      style="display: block; width: 420px"
      .rowKey=${(row: Row) => row.id}
      .columns=${columns}
      .rows=${sampleRows}
    ></lr-table>`);
    await persisted.updateComplete;
    expect(persisted.priorityColumnsVisible).to.equal(true);
  });
});
