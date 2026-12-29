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

  it('keeps function-keyed rows distinct when a patch precedes the next page render', async () => {
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" paginate page-size="1" .columns=${columns}
      .rowKey=${(row: Item) => row.id} .data=${[item(1), item(2)]}></lr-data-grid>`);
    expect(names(grid)).to.deep.equal(['Item 1']);
    grid.page = 2;
    expect(grid.updateCells([{ rowKey: 2, columnId: 'name', value: 'Renamed' }])).to.equal(1);
    await grid.updateComplete;
    expect(names(grid)).to.deep.equal(['Renamed']);
    grid.page = 1;
    await grid.updateComplete;
    expect(names(grid)).to.deep.equal(['Item 1']);
  });

  it('addresses a patched row by its new key for both field and function keys', async () => {
    for (const rowKey of ['size', (row: Item) => row.size]) {
      const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" .rowKey=${rowKey}
        .columns=${columns} .data=${[item(1)]}></lr-data-grid>`);
      expect(grid.updateCells([{ rowKey: 'a', columnId: 'size', value: 'b' }])).to.equal(1);
      await grid.updateComplete;
      expect(grid.updateCells([{ rowKey: 'b', columnId: 'name', value: 'Updated' }])).to.equal(1);
      expect(grid.updateCells([{ rowKey: 'a', columnId: 'name', value: 'Stale' }])).to.equal(0);
      await grid.updateComplete;
      expect(names(grid)).to.deep.equal(['Updated']);
    }
  });

  it('replaces rich formatter output with plain text after a cell patch', async () => {
    const formatter = (value: unknown) => value === 'Item 1' ? html`<strong>Original</strong>` : String(value);
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" row-key="id" .data=${[item(1)]}
      .columns=${[{ field: 'name', label: 'Name', formatter }]}></lr-data-grid>`);
    expect(names(grid)).to.deep.equal(['Original']);
    expect(grid.updateCells([{ rowKey: 1, columnId: 'name', value: 'Updated' }])).to.equal(1);
    await grid.updateComplete;
    expect(names(grid)).to.deep.equal(['Updated']);
  });

  it('updates a visible alias when a hidden column writes the same field', async () => {
    const aliases = [
      { id: 'raw', field: 'name', label: 'Raw', hidden: true },
      { field: 'name', label: 'Name', formatter: (value: unknown) => String(value).toUpperCase() },
    ];
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" row-key="id" .data=${[item(1)]}
      .columns=${aliases}></lr-data-grid>`);
    expect(names(grid)).to.deep.equal(['ITEM 1']);
    expect(grid.updateCells([{ rowKey: 1, columnId: 'raw', value: 'Updated' }])).to.equal(1);
    await grid.updateComplete;
    expect(names(grid)).to.deep.equal(['UPDATED']);
  });

  it('patches cells of tree and grouped rows', async () => {
    const tree = await dataGrid<Item>(html`<lr-data-grid label="Tree" row-key="id" child-rows="parts" .columns=${columns}
      .expandedKeys=${[1]} .data=${[item(1, { parts: [item(11)] }), item(2)]}></lr-data-grid>`);
    expect(names(tree)).to.deep.equal(['Item 1', 'Item 11', 'Item 2']);
    expect(tree.updateCells([{ rowKey: 2, columnId: 'name', value: 'Renamed' }])).to.equal(1);
    await tree.updateComplete;
    expect(names(tree)).to.deep.equal(['Item 1', 'Item 11', 'Renamed']);

    let written = 0;
    tree.columns = [{ field: 'name', label: 'Name', valueSetter: (row, value) => { written += 1; return { ...row, name: String(value) }; } }];
    await tree.updateComplete;
    expect(tree.updateCells([{ rowKey: 11, columnId: 'name', value: 'Lost' }]), 'a nested row is not in data').to.equal(0);
    expect(written).to.equal(0);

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

  it('keeps the scroll place of rows taller than the ordinary height when their look, the columns or the width change', async () => {
    const changes: readonly [string, (grid: LyraDataGrid<Item>) => void, number?][] = [
      ['row class', (grid) => (grid.rowClass = () => 'marked')],
      ['selection column', (grid) => (grid.selectable = 'multiple')],
      ['texts', (grid) => (grid.strings = { noData: 'Nothing' })],
      ['columns', (grid) => (grid.columns = tall(60))],
      ['width', (grid) => (grid.style.inlineSize = '300px')],
      ['row class, and the app scrolls', (grid) => {
        body(grid).scrollTop = 500;
        grid.rowClass = () => 'marked';
      }, 250],
    ];
    for (const count of [20, 300]) for (const [name, change, scrolled = 0] of changes) {
      const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" row-key="id" style="--row-height:40px;--max-height:240px"
        .columns=${tall(60)} .data=${many.slice(0, count)}></lr-data-grid>`);
      await waitUntil(() => measurementAccess(grid).measuredItemHeights.size > 0, 'no tall row was measured');
      body(grid).scrollTop = 250;
      await nextFrame();
      await grid.updateComplete;
      await nextFrame();
      const place = () => {
        const row = root(grid).querySelector('[part~="row"][data-visible-index="5"]')!;
        return Math.round(row.getBoundingClientRect().top - body(grid).getBoundingClientRect().top);
      };
      const before = place() - scrolled;
      change(grid);
      // The rows can be measured and drawn again several times, but all before the next picture.
      await new Promise(requestAnimationFrame);
      expect(Math.abs(place() - before), `${name}, ${count} rows, in the first picture`).to.be.at.most(1);
      for (let index = 0; index < 4; index += 1) await nextFrame();
      expect(Math.abs(place() - before), `${name}, ${count} rows, later`).to.be.at.most(1);
    }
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

describe('lr-data-grid pending cell patches', () => {
  interface Coded extends Item { code: string }
  const coded = (): Coded[] => [{ ...item(1), code: 'x' }, { ...item(2), code: 'y' }, { ...item(3), code: 'z' }];
  const patched = ['New', 'Item 2', 'Item 3'];
  const mount = (data: Item[] = coded()) => dataGrid<Item>(html`<lr-data-grid label="Parts" row-key="id" .columns=${columns} .data=${data}></lr-data-grid>`);
  const patch = (grid: LyraDataGrid<Item>, rowKey: number | string, value: string) => grid.updateCells([{ rowKey, columnId: 'name', value }]);

  const cases: [string, (grid: LyraDataGrid<Item>) => void | Promise<void>][] = [
    ['a read right after a new rowKey', (grid) => { grid.rowKey = 'code'; }],
    ['an update with a new rowKey', async (grid) => { grid.rowKey = 'code'; await grid.updateComplete; }],
    ['a refresh without a property', async (grid) => { grid.requestUpdate(); await grid.updateComplete; }],
    ['a reconnect', async (grid) => { const parent = grid.parentElement!; grid.remove(); parent.append(grid); await grid.updateComplete; }],
  ];
  for (const [name, act] of cases) {
    it(`keeps the patched row through ${name}`, async () => {
      const grid = await mount();
      expect(patch(grid, 1, 'New')).to.equal(1);
      await act(grid);
      expect(grid.data.map(row => row.name)).to.deep.equal(patched);
      await grid.updateComplete;
      expect(names(grid)).to.deep.equal(patched);
    });
  }

  it('patches by the new keys right after rowKey changed', async () => {
    const grid = await mount();
    patch(grid, 1, 'New');
    grid.rowKey = 'code';
    expect(patch(grid, 'y', 'Second')).to.equal(1);
    grid.selectedKeys = ['x'];
    expect(grid.selectedRows.map(row => row.name)).to.deep.equal(['New']);
    expect(grid.data.map(row => row.name)).to.deep.equal(['New', 'Second', 'Item 3']);
  });

  for (const sorted of [false, true]) {
    it(`leaves a later row with the same key alone ${sorted ? 'while sorted by the patched column' : 'in place'}`, async () => {
      const grid = await mount([item(1, { name: 'A' }), item(1, { name: 'B' })]);
      if (sorted) { grid.sort = [{ id: 'name', desc: false }]; await grid.updateComplete; }
      expect(patch(grid, 1, 'New')).to.equal(1);
      expect(grid.data.map(row => row.name)).to.deep.equal(['New', 'B']);
    });
  }
});

describe('lr-data-grid group keys', () => {
  const groups = async (data: { id: number; a: unknown; b: unknown }[], groupBy: string[]) => {
    const grid = await dataGrid<{ id: number; a: unknown; b: unknown }>(html`<lr-data-grid label="Groups" row-key="id" .groupBy=${groupBy}
      .columns=${[{ field: 'id' }, { field: 'a' }, { field: 'b' }]} .data=${data}></lr-data-grid>`);
    await waitUntil(() => grid.shadowRoot!.querySelector('[part~="group-row"]') !== null, 'no groups');
    grid.expandAllRows();
    await grid.updateComplete;
    const shown = (): string[] => [...grid.shadowRoot!.querySelectorAll('[role="gridcell"][data-column-id="id"]')].map(cell => cell.textContent!.trim());
    return { grid, shown };
  };
  const pairs: [string, unknown, unknown, unknown, unknown][] = [
    ['values that contain the separator', 'x:b:string:y', 'z', 'x', 'y:b:string:z'],
    ['symbols with the same description', Symbol('s'), 'z', Symbol('s'), 'z'],
  ];
  for (const [name, a1, b1, a2, b2] of pairs) {
    it(`separates ${name}`, async () => {
      const { grid, shown } = await groups([{ id: 1, a: a1, b: b1 }, { id: 2, a: a2, b: b2 }], ['a', 'b']);
      const keys = [...grid.expandedKeys];
      expect(new Set(keys).size).to.equal(4);
      expect(shown()).to.have.members(['1', '2']);
      const inner = keys.find(key => String(key).includes(':b:string:'));
      grid.expandedKeys = keys.filter(key => key !== inner);
      await grid.updateComplete;
      expect(shown().length, 'one inner group closes alone').to.equal(1);
      const state = grid.getState();
      const kept = shown();
      grid.expandAllRows();
      await grid.updateComplete;
      grid.setState(state);
      await grid.updateComplete;
      expect(shown()).to.deep.equal(kept);
    });
  }
});
