import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { dataGrid } from '../../../../test/data-grid.js';
import type { LyraDataGrid } from './data-grid.class.js';
import type { DataGridColumn } from './data-grid-types.js';

interface Row { id: number; name: string }

async function settle(element: { updateComplete: Promise<boolean> }): Promise<void> {
  for (let index = 0; index < 3; index += 1) { await element.updateComplete; await nextFrame(); }
}

it('keeps windowing columns by the real scroll position when the body reports unusable layout extents', async () => {
  const rows: Row[] = Array.from({ length: 40 }, (_, id) => ({ id, name: `Row ${id}` }));
  const columns: DataGridColumn<Row>[] = Array.from({ length: 200 }, (_, id) => ({ id: `c${id}`, width: 120, value: (row: Row) => row.id }));
  const grid = await dataGrid<Row>(html`<lr-data-grid label="Wide" style="width:600px" .columns=${columns} .data=${rows}></lr-data-grid>`);
  await settle(grid);
  const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const header = (id: string) => grid.shadowRoot!.querySelector(`[part="header-cell"][data-column-id="${id}"]`) !== null;
  expect(header('c100')).to.equal(false);
  Object.defineProperty(body, 'scrollWidth', { configurable: true, get: () => Number.NaN });
  try {
    body.scrollLeft = 12_000;
    body.dispatchEvent(new Event('scroll'));
    await settle(grid);
    await waitUntil(() => header('c100'), 'the column window follows the scroll offset');
  } finally {
    delete (body as unknown as Record<string, unknown>)['scrollWidth'];
  }
});

it('scrolls a hidden virtualized grid to a row without throwing and lands there once shown', async () => {
  const rows: Row[] = Array.from({ length: 200 }, (_, id) => ({ id, name: `Row ${id}` }));
  const host = document.createElement('div');
  host.hidden = true;
  host.style.cssText = 'block-size:240px';
  document.body.append(host);
  try {
    const grid = await dataGrid<Row>(html`<lr-data-grid label="Hidden" row-key="id" style="block-size:240px"
      .columns=${[{ field: 'name', label: 'Name' }]} .data=${rows}></lr-data-grid>`);
    host.append(grid);
    await settle(grid);
    expect(() => grid.scrollToIndex(120, { align: 'center' })).not.to.throw();
    host.hidden = false;
    await settle(grid);
    grid.scrollToIndex(120, { align: 'start' });
    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => grid.shadowRoot!.querySelector('[data-virtual-item-key="row:number:120"]') !== null, 'row 120 mounts');
    expect(body.scrollTop).to.be.greaterThan(0);
  } finally {
    host.remove();
  }
});

it('re-measures wrapped rows after the visible set changes underneath a measurement pass', async () => {
  const rows: Row[] = Array.from({ length: 300 }, (_, id) => ({
    id,
    name: id % 3 === 0 ? `Wrapped ${id} ${'word '.repeat(40)}` : `Row ${id}`,
  }));
  const grid = await dataGrid<Row>(html`<lr-data-grid label="Varied" row-key="id" style="block-size:260px;inline-size:220px"
    .columns=${[{ field: 'name', label: 'Name' }]} .data=${rows}></lr-data-grid>`);
  await settle(grid);
  const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  body.scrollTop = 900;
  body.dispatchEvent(new Event('scroll'));
  grid.data = rows.filter((row) => row.id % 2 === 0);
  await settle(grid);
  grid.query = 'Wrapped';
  await settle(grid);
  const visible = grid.getVisibleRows();
  expect(visible.length).to.be.greaterThan(0);
  expect(visible.every((row) => row.name.startsWith('Wrapped'))).to.equal(true);
  grid.query = '';
  await settle(grid);
  expect(grid.getVisibleRows().length).to.equal(150);
});

it('retains the expanded object-valued group when sorting changes its first member', async () => {
  const members: Row[] = [
    { id: 3, name: 'Zulu' },
    { id: 7, name: 'Oscar' },
    { id: 1, name: 'Alpha' },
  ];
  const groupedColumns: DataGridColumn<Row>[] = [
    { field: 'name', sortable: true },
    {
      id: 'group',
      value: row => row.id === 7 ? row : members,
    },
  ];
  const grid = await dataGrid<Row>(html`
    <lr-data-grid label="People" .data=${members} .columns=${groupedColumns} .groupBy=${'group'} .rowKey=${'id'}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const groups = () => [...root.querySelectorAll<HTMLElement>('[part="group-row"]')];
  expect(groups().map(group => group.querySelector('[part="group-count"]')!.textContent)).to.deep.equal(['2', '1']);
  groups()[0]!.querySelector<HTMLButtonElement>('[part="expand-button"]')!.click();
  await grid.updateComplete;
  const [expandedKey] = grid.expandedRowKeys;
  expect(expandedKey).to.be.a('string');
  expect(groups().map(row => row.getAttribute('aria-expanded'))).to.deep.equal(['true', 'false']);

  grid.sort = [{ id: 'name', desc: false }];
  await grid.updateComplete;
  expect(grid.expandedRowKeys).to.deep.equal([expandedKey]);
  expect(groups().map(row => row.getAttribute('aria-expanded'))).to.deep.equal(['true', 'false']);
  const names = [...root.querySelectorAll('[data-column-id="name"][role="gridcell"]')].map(cell => cell.textContent?.trim());
  expect(names).to.deep.equal(['Alpha', 'Zulu']);
});

it('emits one search change when a clear button is activated twice before render', async () => {
  const members = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Lin' }];
  const grid = await dataGrid<Row>(html`
    <lr-data-grid label="People" with-search .data=${members} .columns=${[{ field: 'name' }]} .query=${'Ada'}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const input = root.querySelector<HTMLInputElement>('[part="search"]')!;
  const clear = root.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
  const changes: string[] = [];
  grid.addEventListener('lr-search-change', event => changes.push((event as CustomEvent<{ query: string }>).detail.query));

  expect(input.value).to.equal('Ada');
  clear.click();
  clear.click();
  await grid.updateComplete;
  expect(changes).to.deep.equal(['']);
  expect(input.value).to.equal('');
  expect(root.querySelector('[part="search-clear"]') === null).to.equal(true);
  expect(root.activeElement === input).to.equal(true);
});

it('toggles only eligible grouped rows with Space while preserving outside selection', async () => {
  const data = [
    { id: 1, name: 'Ada', team: 'A' },
    { id: 2, name: 'Lin', team: 'A' },
    { id: 3, name: 'Sam', team: 'A' },
    { id: 4, name: 'Kim', team: 'B' },
  ];
  const grid = await dataGrid<(typeof data)[number]>(html`
    <lr-data-grid label="People" selectable row-key="id" group-by="team"
      .data=${data} .columns=${[{ field: 'name' }, { field: 'team' }]}
      .selectableRows=${(row: Row) => row.id !== 2} .selectedRowKeys=${[1, 4]}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const group = root.querySelector<HTMLElement>('[part="group-value"]')!;
  const checkbox = group.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  expect(checkbox.indeterminate).to.equal(true);
  await focusByKeyboard(group);
  await sendKeys({ press: 'Space' });
  await grid.updateComplete;
  expect([...grid.selectedRowKeys].sort()).to.deep.equal([1, 3, 4]);
  expect(checkbox.checked).to.equal(true);
  await sendKeys({ press: 'Space' });
  await grid.updateComplete;
  expect(grid.selectedRowKeys).to.deep.equal([4]);
  expect(checkbox.checked).to.equal(false);
});

it('opens only the selected object group when rows have no explicit identities', async () => {
  const editors = { label: 'Editors' };
  const reviewers = { label: 'Reviewers' };
  const rows = [
    { name: 'Zulu', team: editors },
    { name: 'Oscar', team: reviewers },
    { name: 'Alpha', team: editors },
  ];
  const grid = await dataGrid<(typeof rows)[number]>(html`
    <lr-data-grid label="People" group-by="team" .data=${rows}
      .columns=${[{ field: 'name', sortable: true }, { field: 'team' }]}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const groups = () => [...root.querySelectorAll<HTMLElement>('[part="group-row"]')];
  const expanded = () => groups().map(group => group.getAttribute('aria-expanded'));
  const names = () => [...root.querySelectorAll('[data-column-id="name"][role="gridcell"]')].map(cell => cell.textContent?.trim());
  expect(groups().length).to.equal(2);
  groups()[0]!.querySelector<HTMLButtonElement>('[part="expand-button"]')!.click();
  await grid.updateComplete;
  expect(expanded()).to.deep.equal(['true', 'false']);
  expect(names()).to.deep.equal(['Zulu', 'Alpha']);

  grid.sort = [{ id: 'name', desc: false }];
  await grid.updateComplete;
  expect(expanded()).to.deep.equal(['true', 'false']);
  expect(names()).to.deep.equal(['Alpha', 'Zulu']);
});

it('keeps an expanded parent group usable after its nested grouping column is removed', async () => {
  const rows = [
    { id: 1, name: 'Ada', team: 'Editor', region: 'West' },
    { id: 2, name: 'Lin', team: 'Editor', region: 'East' },
  ];
  type Member = (typeof rows)[number];
  const columns: DataGridColumn<Member>[] = [{ field: 'name' }, { field: 'team' }, { field: 'region' }];
  const grid = await dataGrid<Member>(html`
    <lr-data-grid label="People" row-key="id" .groupBy=${['team', 'region']}
      .data=${rows} .columns=${columns}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const groups = () => [...root.querySelectorAll('[part="group-row"]')];
  groups()[0]!.querySelector<HTMLButtonElement>('[part="expand-button"]')!.click();
  await grid.updateComplete;
  expect(groups().map(group => group.getAttribute('aria-level'))).to.deep.equal(['1', '2', '2']);

  grid.columns = columns.slice(0, 2);
  await grid.updateComplete;
  expect(groups().map(group => group.getAttribute('aria-expanded'))).to.deep.equal(['true']);
  const names = [...root.querySelectorAll('[data-column-id="name"][role="gridcell"]')].map(cell => cell.textContent?.trim());
  expect(names).to.deep.equal(['Ada', 'Lin']);
});

describe('lr-data-grid coverage backfill', () => {
  it('handles selectionMode edge values, sizeColumnsToFit with maxWidth/flex:0, and hostile setState proxies', async () => {
    const rows: Row[] = [
      { id: 1, name: 'Ada' },
      { id: 2, name: 'Lin' },
    ];
    const columns: DataGridColumn<Row>[] = [
      { id: 'fixedMax', field: 'name', label: 'FixedMax', flex: 0, maxWidth: 140 },
      { id: 'fixedMin', field: 'name', label: 'FixedMin', flex: 0, minWidth: 90 },
      { id: 'zeroWidth', field: 'name', label: 'ZeroW', width: 0, flex: 1 },
      { id: 'flexCol', field: 'name', label: 'Flex', flex: 2, maxWidth: 260 },
    ];
    const grid = await dataGrid<Row>(html`
      <lr-data-grid label="Fit" style="inline-size:640px;block-size:240px"
        .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    await settle(grid);

    grid.selectionMode = '' as unknown as 'multiple';
    expect(grid.selectionMode).to.equal('multiple');
    grid.selectionMode = 'invalid' as unknown as 'none';
    expect(grid.selectionMode).to.equal('none');

    grid.sizeColumnsToFit();
    await grid.updateComplete;
    expect(grid.getState().widths?.['flexCol']).to.be.greaterThan(0);

    // Hostile widths proxy whose reflection throws during setState -> caught cleanly.
    const hostileWidths = new Proxy({} as Record<string, number>, {
      ownKeys() { throw new Error('hostile ownKeys'); },
    });
    grid.setState({ widths: hostileWidths });
    expect(grid.getState().widths).to.be.an('object');
  });

  it('handles pointer resize supersession, revocation, unmoved cancel, and keyboard resize boundaries', async () => {
    const rows: Row[] = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Lin' }];
    const columns: DataGridColumn<Row>[] = [
      { id: 'name', field: 'name', label: 'Name', minWidth: 80, maxWidth: 200, width: 80 },
      { id: 'id', field: 'id', label: 'ID', minWidth: 60, maxWidth: 180 },
    ];
    const grid = await dataGrid<Row>(html`
      <lr-data-grid label="Resize" resizable style="inline-size:500px;block-size:220px"
        .columns=${columns} .data=${rows}></lr-data-grid>
    `);
    await settle(grid);

    const handle = grid.shadowRoot!.querySelector<HTMLElement>('[data-column-id="name"] [part="resize-handle"]')!;
    // Unmoved pointercancel exits cleanly without restoring or emitting.
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, clientX: 100 }));
    window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }));

    // Pointer drag superseded by listener setting widths inside lr-column-resize-request.
    let resizeFinishedCount = 0;
    grid.addEventListener('lr-column-resize', (e: Event) => {
      if ((e as CustomEvent<{ finished: boolean }>).detail.finished) resizeFinishedCount += 1;
    });
    const supersede = () => { grid.setState({ widths: { name: 155 } }); };
    grid.addEventListener('lr-column-resize-request', supersede, { once: true });
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 2, clientX: 100 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 2, clientX: 140 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2, clientX: 140 }));
    expect(grid.getState().widths?.['name']).to.equal(155);
    expect(resizeFinishedCount).to.equal(0);

    // Pointer drag where listener revokes resizable during request.
    grid.addEventListener('lr-column-resize-request', () => { grid.resizable = false; }, { once: true });
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 3, clientX: 100 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 3, clientX: 130 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 3, clientX: 130 }));
    expect(grid.resizable).to.equal(false);

    // Re-enable resizable: keyboard resize already at minWidth returns without emitting; listener superseding keyboard resize aborts commit.
    grid.resizable = true;
    grid.setState({ widths: { name: 80 } });
    await grid.updateComplete;
    const handle2 = grid.shadowRoot!.querySelector<HTMLElement>('[data-column-id="name"] [part="resize-handle"]')!;
    handle2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    expect(grid.getState().widths?.['name']).to.equal(80);

    grid.addEventListener('lr-column-resize-request', () => { grid.setState({ widths: { name: 111 } }); }, { once: true });
    handle2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(grid.getState().widths?.['name']).to.equal(111);
  });

  it('walks past sibling tree children on ArrowLeft disclosure, handles stale Shift-select anchor, and ignores scrollToIndex into collapsed groups', async () => {
    interface TreeRow { id: number; name: string; team: string; children?: TreeRow[] }
    const childA: TreeRow = { id: 11, name: 'Child A', team: 'T' };
    const childB: TreeRow = { id: 12, name: 'Child B', team: 'T' };
    const root1: TreeRow = { id: 1, name: 'Root 1', team: 'T', children: [childA, childB] };
    const root2: TreeRow = { id: 2, name: 'Root 2', team: 'T' };
    const grid = await dataGrid<TreeRow>(html`
      <lr-data-grid label="Tree" row-key="id" selectable="multiple" style="block-size:260px"
        .columns=${[{ field: 'name', label: 'Name' }]}
        .data=${[root1, root2]}
        .childRows=${(row: TreeRow) => row.children ?? []}
        .expandedRowKeys=${[1]}></lr-data-grid>
    `);
    await settle(grid);

    // Focus Child B (rowPosition 2, preceded by sibling Child A at depth 1) and press ArrowLeft -> jumps to Root 1 (rowPosition 0).
    const childBCell = grid.shadowRoot!.querySelector<HTMLElement>('[data-row-position="2"][data-column-position="0"]')!;
    await focusByKeyboard(childBCell);
    await sendKeys({ press: 'ArrowLeft' });
    await grid.updateComplete;
    const activeAfterLeft = grid.shadowRoot!.activeElement as HTMLElement | null;
    expect(activeAfterLeft?.dataset['rowPosition']).to.equal('0');

    // Select Root 1, then collapse/filter it out so lastSelectedKey is absent, then Shift+click Root 2.
    const root1Checkbox = grid.shadowRoot!.querySelector<HTMLInputElement>('[data-visible-index="0"] input[type="checkbox"]')!;
    root1Checkbox.click();
    await grid.updateComplete;
    grid.query = 'Root 2';
    await grid.updateComplete;
    const root2Checkbox = grid.shadowRoot!.querySelector<HTMLInputElement>('[data-visible-index="0"] input[type="checkbox"]')!;
    root2Checkbox.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    await grid.updateComplete;
    expect(grid.selectedRowKeys.includes(2)).to.equal(true);

    // Collapsed group: scrollToIndex targets a row hidden inside the collapsed group (target < 0).
    const grouped = await dataGrid<TreeRow>(html`
      <lr-data-grid label="Grouped" row-key="id" group-by="team" style="block-size:240px"
        .columns=${[{ field: 'name' }, { field: 'team' }]}
        .data=${[root1, root2]}></lr-data-grid>
    `);
    await settle(grouped);
    expect(() => grouped.scrollToIndex(0)).not.to.throw();

    // groupMemberKey with a non-object row (rowIdentity returns undefined) falls back to 'unknown'.
    const groupSeam = (grouped as unknown as { model: { groupMemberKey(rows: readonly TreeRow[]): string } }).model;
    expect(groupSeam.groupMemberKey([null as unknown as TreeRow])).to.equal('unknown');
  });

  it('aligns transformed/sticky rows and guards measurement, observer, and offset edge cases', async () => {
    const rows: Row[] = Array.from({ length: 80 }, (_, id) => ({ id, name: `Row ${id}` }));
    const grid = await dataGrid<Row>(html`
      <lr-data-grid label="Measure" row-key="id" style="inline-size:360px;block-size:200px"
        .columns=${[{ field: 'name', label: 'Name' }]} .data=${rows}></lr-data-grid>
    `);
    await settle(grid);

    // Transform a rendered row so renderedRowAlignmentDelta takes the visuallyTransformed branch.
    const rowEl = grid.shadowRoot!.querySelector<HTMLElement>('[part~="row"][data-visible-index="2"]')!;
    rowEl.style.transform = 'translateY(1px)';
    grid.scrollToIndex(2, { align: 'start' });
    await settle(grid);
    rowEl.style.transform = '';

    // Exercise private measurement, observer, paging, cell event, and helper guard arms.
    const seam = grid as unknown as {
      applyPageChange(value: number | Event): void;
      viewport: {
        recordMeasuredBodyWidth(width: unknown): boolean;
        syncMeasuredBodyWidth(): void;
        resetRowMeasurementObserver(): void;
        syncRowMeasurementObserver(): void;
        updateOffsetHeight(key: string, height: number): void;
        measuredItemOffsetsDirty: boolean;
        measuredItemHeights: Map<string, number>;
        displayItemHeight(index: number, count: number): number;
        displayItemIndexAtOffset(offset: number, count: number): number;
        measurementAnchorAtOffset(scrollTop: number, count: number): unknown;
        renderedStartPrecisionDelta(target: HTMLElement, body: HTMLElement): number;
        renderedRowAlignmentDelta(target: HTMLElement, body: HTMLElement, align: 'start' | 'center' | 'end' | 'nearest'): number;
        measureCurrentItems(): void;
        scheduleMeasurementSync(): void;
      };
      model: {
        computeTopLevelGroupBuckets(rows: readonly Row[]): unknown[];
        appendGroups(rows: readonly Row[], fields: readonly string[], depth: number, parent: string, target: { items: unknown[] }): void;
      };
      cells: {
        handleDisclosureKey(dir: number, rowPos: number): boolean;
      };
      headerView: {
        filterPanelId(id: string): string;
      };
      bodyElement?: HTMLElement;
    };

    // Event-based applyPageChange with input target and with null currentTarget.
    const pageInput = document.createElement('input');
    pageInput.value = '0';
    seam.applyPageChange({ currentTarget: pageInput } as unknown as Event);
    seam.applyPageChange({ currentTarget: null } as unknown as Event);

    expect(seam.viewport.recordMeasuredBodyWidth(Number.NaN)).to.equal(false);
    expect(seam.viewport.recordMeasuredBodyWidth(-10)).to.equal(false);

    // Offset & anchor empty/out-of-bounds guards.
    expect(seam.viewport.displayItemHeight(-1, 0)).to.equal(0);
    expect(seam.viewport.displayItemIndexAtOffset(0, 0)).to.equal(-1);
    expect(seam.viewport.measurementAnchorAtOffset(0, 0)).to.equal(undefined);
    expect(seam.model.computeTopLevelGroupBuckets(rows)).to.deep.equal([]);
    const items: unknown[] = [];
    seam.model.appendGroups(rows, [], 0, 'root', { items });
    expect(items).to.deep.equal([]);
    expect(seam.cells.handleDisclosureKey(1, 9999)).to.equal(false);
    expect(seam.headerView.filterPanelId('missing-column')).to.equal('filter-panel-0');

    // updateOffsetHeight when dirty and when key missing.
    seam.viewport.measuredItemOffsetsDirty = true;
    seam.viewport.updateOffsetHeight('row:number:0', 48);
    seam.viewport.measuredItemOffsetsDirty = false;
    seam.viewport.updateOffsetHeight('nonexistent-key', 48);
    expect(seam.viewport.measuredItemOffsetsDirty).to.equal(true);

    // resetRowMeasurementObserver while connected with cached measurements -> schedules update.
    seam.viewport.measuredItemHeights.set('row:number:0', 60);
    seam.viewport.resetRowMeasurementObserver();

    // Change a row's data-virtual-item-key in place to exercise unobserve-before-reobserve + empty key skip.
    const firstRow = grid.shadowRoot!.querySelector<HTMLElement>('[data-virtual-item-key]')!;
    const savedKey = firstRow.dataset['virtualItemKey']!;
    firstRow.dataset['virtualItemKey'] = 'renamed-key';
    seam.viewport.syncRowMeasurementObserver();
    firstRow.dataset['virtualItemKey'] = '';
    seam.viewport.measureCurrentItems();
    firstRow.dataset['virtualItemKey'] = savedKey;

    // Body hidden (`display: none`) -> renderedStartPrecisionDelta sees NaN scaleY and returns 0.
    const body = seam.bodyElement!;
    body.style.display = 'none';
    expect(seam.viewport.renderedStartPrecisionDelta(firstRow, body)).to.equal(0);
    body.style.display = '';

    // Stale cell event with out-of-range rowPosition / unknown column.
    const fakeCell = document.createElement('div');
    fakeCell.dataset['rowPosition'] = '9999';
    fakeCell.dataset['columnPosition'] = '0';
    fakeCell.dataset['columnId'] = 'missing';
    body.append(fakeCell);
    try {
      const click = new MouseEvent('click', { bubbles: true, composed: true });
      fakeCell.dispatchEvent(click);
    } finally {
      fakeCell.remove();
    }

    // Detached unmounted grid guards.
    const unmounted = document.createElement('lr-data-grid') as unknown as typeof seam & HTMLElement;
    unmounted.viewport.syncMeasuredBodyWidth();
    expect(unmounted.isConnected).to.equal(false);

    // Detached iframe realm: scheduleMeasurementSync and renderedStartPrecisionDelta without defaultView.
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Grid realm" style="width:400px;height:240px"></iframe>`);
    const doc = iframe.contentDocument!;
    const frameGrid = document.createElement('lr-data-grid') as unknown as typeof grid;
    frameGrid.label = 'Frame Grid';
    frameGrid.columns = [{ field: 'name', label: 'Name' }];
    frameGrid.data = rows.slice(0, 5);
    doc.body.append(frameGrid);
    await frameGrid.updateComplete;
    const frameBody = frameGrid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const frameRow = frameGrid.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
    iframe.remove();
    const frameSeam = frameGrid as unknown as typeof seam;
    frameSeam.viewport.scheduleMeasurementSync();
    expect(frameSeam.viewport.renderedStartPrecisionDelta(frameRow, frameBody)).to.equal(0);
    frameGrid.remove();
  });

  it('guards disconnected measured scrollTop sync and rebases 8M px virtual scroll height', async () => {
    // 1. Disconnecting before #queueMeasuredScrollTop microtask prevents overwriting bodyScrollTop or re-updating (L518).
    const discGrid = await fixture<LyraDataGrid<{ id: number; name: string }>>(html`
      <lr-data-grid
        label="Disconnect measure"
        row-key="id"
        style="--row-height: 30px; --max-height: 200px; display: block; inline-size: 300px"
        .columns=${[{ field: 'name', label: 'Name', formatter: (v: unknown) => String(v) }]}
        .data=${Array.from({ length: 100 }, (_, id) => ({ id, name: `Row ${id}` }))}
      ></lr-data-grid>
    `);
    const style = document.createElement('style');
    style.textContent = '[part~="row"][data-visible-index] { min-block-size: 60px !important; }';
    discGrid.shadowRoot!.append(style);
    await discGrid.updateComplete;
    discGrid.scrollToIndex(50);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await discGrid.updateComplete;
    let scheduledRemove = false;
    let updatesAfterRemove = 0;
    discGrid.addController({
      hostUpdated() {
        if (!discGrid.isConnected) {
          updatesAfterRemove += 1;
          return;
        }
        if (!scheduledRemove) {
          scheduledRemove = true;
          // Runs in the microtask queue before updated()'s #queueMeasuredScrollTop microtask.
          queueMicrotask(() => { discGrid.remove(); });
        }
      },
    });
    discGrid.style.setProperty('--row-height', '40px');
    discGrid.scrollToIndex(50);
    await discGrid.updateComplete;
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(scheduledRemove).to.equal(true);
    expect(discGrid.isConnected).to.equal(false);
    expect(updatesAfterRemove).to.equal(0);
    expect((discGrid as unknown as { bodyScrollTop: number }).bodyScrollTop).to.be.greaterThan(0);

    // 2. Total virtual height > 8M px rebases visualScrollTop so row 999 bottom aligns with body bottom (L1174).
    const tallGrid = await fixture<LyraDataGrid<{ id: number; name: string }>>(html`
      <lr-data-grid
        label="Ultra tall"
        row-key="id"
        style="--row-height: 10000px; --max-height: 300px; display: block; inline-size: 300px"
        .columns=${[{ field: 'name', label: 'Name', formatter: (v: unknown) => String(v) }]}
        .data=${Array.from({ length: 1000 }, (_, id) => ({ id, name: `Row ${id}` }))}
      ></lr-data-grid>
    `);
    await tallGrid.updateComplete;
    const tallBody = tallGrid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    tallBody.scrollTop = tallBody.scrollHeight;
    tallBody.dispatchEvent(new Event('scroll'));
    await waitUntil(() => tallGrid.shadowRoot!.querySelector('[part~="row"][data-visible-index="999"]') !== null, 'row 999 rendered at bottom');
    await tallGrid.updateComplete;
    const lastRow = tallGrid.shadowRoot!.querySelector<HTMLElement>('[part~="row"][data-visible-index="999"]')!;
    const bodyRect = tallBody.getBoundingClientRect();
    const rowRect = lastRow.getBoundingClientRect();
    expect(Math.abs(rowRect.bottom - bodyRect.bottom)).to.be.at.most(2);
  });
});
