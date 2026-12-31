import { expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { dataGrid } from '../../../../test/data-grid.js';
import { GRID_CONTROL_SHEETS } from './data-grid-lazy-sheet.js';
import { sortRowIndices } from './data-grid-processing.js';
import type { DataGridColumn } from './data-grid-types.js';
import type { LyraDataGrid } from './data-grid.class.js';

const COUNT = 2000;

it('reads the keys of the mounted rows only when an editable grid is sorted and filtered', async () => {
  let keyReads = 0;
  const data = Array.from({ length: COUNT }, (_, index) => ({
    get id() { keyReads += 1; return `row-${index}`; },
    name: `Name ${index}`,
    score: (index * 37) % COUNT,
  }));
  const el = await dataGrid<(typeof data)[number]>(html`<lr-data-grid
    label="Scores" editable selectable="multiple" row-key="id"
    style="display: block; block-size: 300px; --max-height: 300px"
    .columns=${[{ field: 'name', label: 'Name' }, { field: 'score', label: 'Score' }]}
    .data=${data}
  ></lr-data-grid>`);
  const mounted = (): string[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"][data-visible-index]')]
    .sort((left, right) => Number(left.dataset['visibleIndex']) - Number(right.dataset['visibleIndex']))
    .map((row) => row.querySelector('[data-column-id="score"]')!.textContent!.trim());
  expect(mounted().length).to.be.within(1, 100);
  keyReads = 0;
  el.sort = [{ id: 'score', desc: true }];
  await el.updateComplete;
  expect(mounted().slice(0, 3)).to.deep.equal(['1999', '1998', '1997']);
  el.filters = [{ id: 'name', value: 'Name 1' }];
  await el.updateComplete;
  expect(keyReads).to.be.below(COUNT / 2);
  expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="select-all-checkbox"]')!.disabled).to.equal(false);
});

it('orders several plain columns exactly as the general comparison does', () => {
  const rows = Array.from({ length: 700 }, (_, index) => ({
    region: ['EMEA', 'amer', 'AMER', 'apac'][(index * 7) % 4]!,
    rate: ((index * 53) % 40) / 4 - 5,
    name: `Node ${(index * 31) % 90}`,
    mixed: index % 9 === 0 ? undefined : index % 50,
  }));
  type Row = (typeof rows)[number];
  const fields = ['region', 'rate', 'name', 'mixed'] as const;
  const plain: DataGridColumn<Row>[] = fields.map((field) => ({ field }));
  const general: DataGridColumn<Row>[] = fields.map((field) => ({ id: field, value: (row) => row[field] }));
  for (const sorting of [
    [{ id: 'region', desc: false }, { id: 'rate', desc: true }],
    [{ id: 'name', desc: true }, { id: 'region', desc: true }, { id: 'rate', desc: false }],
    [{ id: 'mixed', desc: true }, { id: 'region', desc: false }],
    [{ id: 'region', desc: true }, { id: 'mixed', desc: false }],
  ]) {
    expect([...sortRowIndices(rows, undefined, plain, sorting, 'en')])
      .to.deep.equal([...sortRowIndices(rows, undefined, general, sorting, 'en')]);
  }
});

it('renders once per page, sort, and filter without measuring rows when --max-height is none', async () => {
  interface PagedRow {
    readonly id: number;
    readonly name: string;
    readonly region: string;
    readonly note: string;
  }
  const rows: PagedRow[] = Array.from({ length: 120 }, (_, id) => ({
    id,
    name: `Service Node ${id}`,
    region: id % 2 === 0 ? 'AMER' : 'EMEA',
    note: `Long wrapping description for row ${id} that exceeds the default single-line height`,
  }));
  const cols: DataGridColumn<PagedRow>[] = [
    { id: 'id', field: 'id', label: 'ID', width: 80, sortable: true, filterable: true, resizable: true },
    { id: 'name', field: 'name', label: 'Name', width: 110, sortable: true, filterable: true, resizable: true },
    { id: 'region', field: 'region', label: 'Region', width: 90, sortable: true, filterable: true, resizable: true },
    { id: 'note', field: 'note', label: 'Note', width: 110, sortable: true, filterable: true, resizable: true },
  ];
  const el = await dataGrid<PagedRow>(html`<lr-data-grid
    label="Paged" row-key="id" paginate page-size="25"
    style="display: block; inline-size: 460px; --max-height: none"
    .columns=${cols}
    .data=${rows}
  ></lr-data-grid>`);
  await nextFrame();
  await el.updateComplete;

  // Filterable columns preload panel code without adopting header-panel styles until a panel opens.
  const sheetsBeforePanel = el.shadowRoot!.adoptedStyleSheets.length;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
  await el.updateComplete;
  const openPanel = el.shadowRoot!.querySelector<HTMLElement>('[part="filter-panel"]')!;
  expect(openPanel !== null).to.equal(true);
  expect(getComputedStyle(openPanel).display).to.equal('flex');
  expect(el.shadowRoot!.adoptedStyleSheets.length).to.equal(sheetsBeforePanel + 1);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-button"]')!.click();
  await el.updateComplete;
  await nextFrame();

  let renders = 0;
  let rowStyleReads = 0;
  const updatable = el as unknown as { update(changed: Map<PropertyKey, unknown>): void };
  const origUpdate = updatable.update.bind(el);
  const origGetComputedStyle = window.getComputedStyle;
  updatable.update = (changed) => {
    renders += 1;
    origUpdate(changed);
  };
  window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
    if (target.getRootNode() === el.shadowRoot && target.hasAttribute('data-virtual-item-key')) {
      rowStyleReads += 1;
    }
    return origGetComputedStyle.call(window, target, pseudo);
  }) as typeof window.getComputedStyle;
  try {
    el.page = 2;
    await el.updateComplete;
    await nextFrame();
    el.sort = [{ id: 'name', desc: true }];
    await el.updateComplete;
    await nextFrame();
    el.filters = [{ id: 'region', value: 'AMER' }];
    await el.updateComplete;
    await nextFrame();
    expect(renders, 'one render each for page, sort, and filter').to.equal(3);
    expect(rowStyleReads, 'no per-row computed style reads while unvirtualized').to.equal(0);
  } finally {
    updatable.update = origUpdate;
    window.getComputedStyle = origGetComputedStyle;
  }

  // Reconnecting while unvirtualized does not trigger per-row measurements.
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  await nextFrame();

  // Switching --max-height to a bounded height transitions back into virtualization cleanly,
  // and returning to --max-height: none unobserves rows and renders the full page again.
  el.filters = [];
  el.paginate = false;
  el.style.setProperty('--max-height', '200px');
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="row"]').length < rows.length, 'virtualization activates');
  expect(el.shadowRoot!.querySelectorAll('[part~="row"]').length).to.be.below(rows.length);

  el.style.setProperty('--max-height', 'none');
  el.paginate = true;
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="row"]').length === 25, 'unvirtualized page restored');
  expect(el.shadowRoot!.querySelectorAll('[part~="row"]').length).to.equal(25);
});

it('measures rendered rows at most once per finishRender when heights invalidate with a pending anchor', async () => {
  const rows = Array.from({ length: 80 }, (_, id) => ({ id, name: `Row ${id}` }));
  const el = await dataGrid<(typeof rows)[number]>(html`<lr-data-grid
    label="Anchored" row-key="id"
    style="display: block; inline-size: 400px; --max-height: 200px; --row-height: 36px"
    .columns=${[{
      id: 'name', field: 'name', label: 'Name',
      formatter: (_v: unknown, row: (typeof rows)[number]) => html`<span style="display: block; block-size: ${row.id % 3 === 0 ? 54 : 36}px">${row.name}</span>`,
    }]}
    .data=${rows}
  ></lr-data-grid>`);
  await nextFrame();
  await el.updateComplete;

  const viewport = (el as unknown as {
    viewport: {
      measureCurrentItems(fromRender?: boolean): void;
      finishRender(): void;
    };
  }).viewport;
  const origMeasure = viewport.measureCurrentItems.bind(viewport);
  let callsInRender = 0;
  let maxCallsInSingleFinish = 0;
  const origFinish = viewport.finishRender.bind(viewport);
  viewport.measureCurrentItems = (fromRender?: boolean) => {
    callsInRender += 1;
    origMeasure(fromRender);
  };
  viewport.finishRender = () => {
    callsInRender = 0;
    origFinish();
    if (callsInRender > maxCallsInSingleFinish) maxCallsInSingleFinish = callsInRender;
  };
  try {
    el.data = rows.map((row) => ({ ...row }));
    await el.updateComplete;
    expect(maxCallsInSingleFinish, 'at most one row measurement pass per finishRender').to.equal(1);
  } finally {
    viewport.measureCurrentItems = origMeasure;
    viewport.finishRender = origFinish;
  }
});

it('skips re-rendering the table body when a lazy control sheet arrives on an idle grid', async () => {
  const pagerSheet = GRID_CONTROL_SHEETS.pager as { css?: string; load: () => Promise<string> };
  const origLoad = pagerSheet.load;
  const origCss = pagerSheet.css;
  let resolveSheet!: () => void;
  const held = new Promise<void>((resolve) => { resolveSheet = resolve; });
  delete pagerSheet.css;
  pagerSheet.load = () => held.then(() => origLoad());
  try {
    const rows = Array.from({ length: 10 }, (_, id) => ({ id, name: `Row ${id}` }));
    const el = document.createElement('lr-data-grid') as unknown as LyraDataGrid<(typeof rows)[number]>;
    el.setAttribute('label', 'Lazy Pager');
    el.rowKey = 'id';
    el.paginate = true;
    el.pageSize = 5;
    el.columns = [{ id: 'name', field: 'name', label: 'Name' }];
    el.data = rows;
    document.body.append(el);
    try {
      await nextFrame();
      await nextFrame();
      expect(el.shadowRoot!.querySelector('[part="pager"]') === null).to.equal(true);

      const bodyView = (el as unknown as { bodyView: { renderBodyContent(): unknown } }).bodyView;
      const origBodyRender = bodyView.renderBodyContent.bind(bodyView);
      let bodyRenders = 0;
      bodyView.renderBodyContent = () => {
        bodyRenders += 1;
        return origBodyRender();
      };
      try {
        resolveSheet();
        await waitUntil(() => el.shadowRoot!.querySelector('[part="pager"]') !== null, 'pager appeared');
        await el.updateComplete;
        expect(bodyRenders, 'body template not re-diffed for chrome-only sheet update').to.equal(0);
        expect(getComputedStyle(el.shadowRoot!.querySelector('[part="pager"]')!).display).to.equal('flex');
      } finally {
        bodyView.renderBodyContent = origBodyRender;
      }
    } finally {
      el.remove();
    }
  } finally {
    pagerSheet.load = origLoad;
    if (origCss !== undefined) pagerSheet.css = origCss;
    else delete pagerSheet.css;
  }
});

it('keeps resize handle aria-valuemax stable and avoids an extra render when gestures arrive for resizable-only columns', async () => {
  type Seam = { tracks: { loadGestures: () => Promise<typeof import('./data-grid-column-gestures.js')> } };
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const el = document.createElement('lr-data-grid') as unknown as LyraDataGrid<{ id: number; name: string }>;
  (el as unknown as Seam).tracks.loadGestures = () => held.then(() => import('./data-grid-column-gestures.js'));
  el.setAttribute('label', 'Resizable Only');
  el.rowKey = 'id';
  el.columns = [{ id: 'name', field: 'name', label: 'Name', width: 130, resizable: true }];
  el.data = [{ id: 1, name: 'Ada' }];
  document.body.append(el);
  try {
    await nextFrame();
    await nextFrame();
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
    expect(handle.getAttribute('aria-valuemax')).to.equal(String(Number.MAX_SAFE_INTEGER));

    let rendersAfterArrival = 0;
    const updatable = el as unknown as { update(changed: Map<PropertyKey, unknown>): void };
    const origUpdate = updatable.update.bind(el);
    updatable.update = (changed) => {
      rendersAfterArrival += 1;
      origUpdate(changed);
    };
    try {
      release();
      await el.updateComplete;
      await nextFrame();
      expect(rendersAfterArrival, 'no redundant render for resizable-only gesture arrival').to.equal(0);
      expect(handle.getAttribute('aria-valuemax')).to.equal(String(Number.MAX_SAFE_INTEGER));
    } finally {
      updatable.update = origUpdate;
    }
  } finally {
    el.remove();
  }
});
