import { expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';
import { dataGrid, measurementAccess } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

interface Item { id: number; name: string; size: string; parts?: Item[] }
const item = (id: number, extra: Partial<Item> = {}): Item => ({ id, name: `Item ${id}`, size: 'a', ...extra });
const columns: DataGridColumn<Item>[] = [{ field: 'name', label: 'Name' }, { field: 'size', label: 'Size' }];
const root = (grid: LyraDataGrid<Item>) => grid.shadowRoot!;
const body = (grid: LyraDataGrid<Item>) => root(grid).querySelector<HTMLElement>('[part="body"]')!;
const names = (grid: LyraDataGrid<Item>) => [...root(grid).querySelectorAll('[role="gridcell"][data-column-id="name"]')].map(cell => cell.textContent!.trim());
const mountedRows = (grid: LyraDataGrid<Item>) => root(grid).querySelectorAll('[part~="row"][data-visible-index]').length;

describe('lr-data-grid row identity', () => {
  it('shows a repeated row once and skips entries that are not rows', async () => {
    const shared = item(1);
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" .columns=${columns}
      .data=${[shared, 7, null, shared, 'text', item(2)]}></lr-data-grid>`);
    expect(names(grid)).to.deep.equal(['Item 1', 'Item 2']);
  });

  it('leaves rows without a usable key out of an editable grid', async () => {
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" editable .columns=${columns} .data=${[item(1), item(2), item(3)]}
      .rowKey=${(row: Item) => { if (row.id === 2) throw new Error('no key'); return row.id === 3 ? {} : row.id; }}></lr-data-grid>`);
    expect(names(grid)).to.deep.equal(['Item 1']);
    expect(grid.startEditing(2, 'name')).to.equal(false);
    expect(grid.startEditing(1, 'name')).to.equal(true);
    expect(grid.updateCells([{ rowKey: 1, columnId: 'size', value: 'b' }])).to.equal(1);
    expect(grid.data.map(row => row.size)).to.deep.equal(['b', 'a', 'a']);
  });

  it('patches cells of tree and grouped rows', async () => {
    const tree = await dataGrid<Item>(html`<lr-data-grid label="Tree" row-key="id" child-rows="parts" .columns=${columns}
      .expandedKeys=${[1]} .data=${[item(1, { parts: [item(11)] }), item(2)]}></lr-data-grid>`);
    expect(names(tree)).to.deep.equal(['Item 1', 'Item 11', 'Item 2']);
    expect(tree.updateCells([{ rowKey: 2, columnId: 'name', value: 'Renamed' }])).to.equal(1);
    await tree.updateComplete;
    expect(names(tree)).to.deep.equal(['Item 1', 'Item 11', 'Renamed']);

    const grouped = await dataGrid<Item>(html`<lr-data-grid label="Groups" row-key="id" .groupBy=${['size']} .columns=${columns}
      .data=${[item(1), item(2, { size: 'b' })]}></lr-data-grid>`);
    await waitUntil(() => names(grouped).length === 2 || root(grouped).querySelector('[part~="group-row"]') !== null, 'no groups');
    grouped.updateCells([{ rowKey: 1, columnId: 'name', value: 'Renamed' }]);
    await grouped.updateComplete;
    expect(grouped.data.map(row => row.name)).to.deep.equal(['Renamed', 'Item 2']);
  });

  it('offers only the well-formed options of a select editor', async () => {
    const options = [null, 'loose', { value: {}, label: 'Object' }, { value: 'a', label: 'Small' }, { value: 'b', label: 'Large' }];
    const unreadable = new Proxy([] as unknown[], { get(target, key, receiver) {
      if (key === 'slice') throw new Error('unreadable');
      return Reflect.get(target, key, receiver);
    } });
    for (const [editorOptions, expected] of [[options, ['Small', 'Large']], [unreadable, []]] as const) {
      const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" row-key="id" editable .data=${[item(1)]}
        .columns=${[{ field: 'size', label: 'Size', editor: 'select', editorOptions }]}></lr-data-grid>`);
      expect(grid.startEditing(1, 'size')).to.equal(true);
      await waitUntil(() => root(grid).querySelector('select[part~="cell-editor"]') !== null, 'no select editor');
      const labels = [...root(grid).querySelectorAll('select[part~="cell-editor"] option')].map(option => option.textContent!.trim());
      expect(expected.every(label => labels.includes(label))).to.equal(true);
      expect(labels.some(label => label === 'Object' || label === 'loose')).to.equal(false);
    }
  });
});

describe('lr-data-grid window changes', () => {
  const tall = (height: number) => [{ field: 'name', label: 'Name', formatter: (value: unknown) => html`<span style="display:block;height:${height}px">${value}</span>` }];
  const many = Array.from({ length: 300 }, (_, index) => item(index));

  it('mounts fewer rows after its viewport gets shorter, with focus in the last mounted row', async () => {
    for (const custom of [false, true]) {
      const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" row-key="id" style="--row-height:30px;--max-height:900px"
        .columns=${custom ? tall(20) : columns} .data=${many}></lr-data-grid>`);
      await nextFrame();
      const before = mountedRows(grid);
      expect(before).to.be.greaterThan(20);
      const cells = root(grid).querySelectorAll<HTMLElement>('[role="gridcell"][data-column-id="name"]');
      await focusByKeyboard(cells[cells.length - 1]!);
      grid.style.setProperty('--max-height', '90px');
      await waitUntil(() => mountedRows(grid) < before - 10, 'the pool kept its former size');
      body(grid).scrollTop = 0;
      await waitUntil(() => names(grid).includes('Item 0'), 'the first row is not shown');
      expect(root(grid).querySelectorAll('[role="gridcell"][tabindex="0"]').length).to.be.at.most(1);
    }
  });

  it('keeps the visible row in place when rows above it shrink to the ordinary height', async () => {
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" row-key="id" style="--row-height:40px;--cell-padding:0px;--max-height:200px"
      .columns=${tall(80)} .data=${many}></lr-data-grid>`);
    await waitUntil(() => measurementAccess(grid).measuredItemHeights.size > 0, 'no tall row was measured');
    body(grid).scrollTop = 1_000;
    await nextFrame();
    await grid.updateComplete;
    await nextFrame();
    const top = body(grid).getBoundingClientRect().top;
    const first = () => [...root(grid).querySelectorAll<HTMLElement>('[part~="row"][data-visible-index]')]
      .filter(row => row.getBoundingClientRect().bottom > top + 1).sort((a, b) => Number(a.dataset['visibleIndex']) - Number(b.dataset['visibleIndex']))[0]!.dataset['visibleIndex'];
    const anchor = first();
    for (const span of root(grid).querySelectorAll<HTMLElement>('[role="gridcell"] span')) span.style.height = '20px';
    await waitUntil(() => measurementAccess(grid).measuredItemHeights.size === 0 || measurementAccess(grid).lastMeasurementAnchor !== undefined, 'nothing was measured again');
    await nextFrame();
    expect(Math.abs(Number(first()) - Number(anchor))).to.be.at.most(1);
  });

  it('keeps focus on a cell whose column and row both scrolled out of view', async () => {
    const wide = Array.from({ length: 30 }, (_, index) => ({ id: `c${index}`, field: 'name', label: `Column ${index}`, width: 120 })) as DataGridColumn<Item>[];
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Wide" row-key="id" style="inline-size:400px;--row-height:30px;--max-height:150px"
      .columns=${wide} .data=${many}></lr-data-grid>`);
    const cell = root(grid).querySelector<HTMLElement>('[role="gridcell"][data-row-position="1"][data-column-position="0"]')!;
    await focusByKeyboard(cell);
    cell.blur();
    const scroll = async (top: number, left: number) => {
      body(grid).scrollTo({ top, left, behavior: 'instant' });
      await nextFrame();
      await grid.updateComplete;
      await nextFrame();
    };
    await scroll(0, 2_500);
    await scroll(6_000, 2_500);
    await scroll(0, 2_500);
    await scroll(0, 0);
    expect(root(grid).querySelector('[role="gridcell"][tabindex="0"]')?.getAttribute('data-column-id')).to.equal('c0');
  });
});
