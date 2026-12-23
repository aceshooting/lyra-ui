import { expect, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { columns, rows, dataGrid } from '../../../../test/data-grid.js';
import type { LyraDropdown } from '../../lr-dropdown.js';
import { loadAnchoredOverlayRuntime } from '../../../internal/anchored-overlay-runtime.js';

it('retains the valid unique prefix when an untyped key iterable fails mid-stream', async () => {
  const grid = await dataGrid(html`<lr-data-grid label="People" row-key="id" selectable .columns=${columns} .data=${rows}></lr-data-grid>`);
  function* keys() {
    yield 2;
    yield 2;
    yield '';
    yield 1;
    throw new Error('Key stream unavailable');
  }
  Reflect.set(grid, 'selectedKeys', keys());
  Reflect.set(grid, 'expandedKeys', keys());
  await grid.updateComplete;
  expect(grid.selectedKeys).to.deep.equal([2, 1]);
  expect(grid.expandedKeys).to.deep.equal([2, 1]);
  expect(Object.isFrozen(grid.selectedKeys)).to.equal(true);
  expect(grid.selectedRows.map((row) => row.id)).to.deep.equal([1, 2]);
  grid.selectedKeys = [3];
  await grid.updateComplete;
  expect(grid.selectedRows.map((row) => row.id)).to.deep.equal([3]);
});

it('settles the columns menu after Escape and reopens it through its trigger', async () => {
  // The first anchored overlay opened in a page loads the shared positioning runtime. Load it up
  // front, so the waits below cover this menu's own lifecycle rather than a cold module fetch
  // whose duration depends on whatever else the test runner is serving.
  await loadAnchoredOverlayRuntime();
  const grid = await dataGrid(html`<lr-data-grid label="People" with-columns-menu .columns=${columns} .data=${rows}></lr-data-grid>`);
  const dropdown = grid.shadowRoot!.querySelector<LyraDropdown>('[part="columns-menu"]')!;
  const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
  await focusByKeyboard(trigger);
  const firstShow = oneEvent(dropdown, 'lr-after-show');
  await sendKeys({ press: 'Enter' });
  await firstShow;
  expect(dropdown.open).to.equal(true);
  const hidden = oneEvent(dropdown, 'lr-after-hide');
  await sendKeys({ press: 'Escape' });
  await hidden;
  await grid.updateComplete;
  expect(dropdown.open).to.equal(false);
  expect(grid.shadowRoot!.activeElement === trigger, 'Escape restores trigger focus').to.equal(true);
  const secondShow = oneEvent(dropdown, 'lr-after-show');
  await sendKeys({ press: 'Enter' });
  await secondShow;
  expect(dropdown.open).to.equal(true);
  expect(grid.getVisibleRows().length).to.equal(3);
});

it('preserves callable row identity through tree filtering and descendant selection', async () => {
  interface CallableRow {
    (): void;
    id: string;
    title: string;
    children: CallableRow[];
  }
  const child: CallableRow = Object.assign(() => {}, { id: 'child', title: 'Needle', children: [] });
  const parent: CallableRow = Object.assign(() => {}, { id: 'parent', title: 'Parent', children: [child] });
  const grid = await dataGrid<CallableRow>(html`<lr-data-grid
    label="Callable rows" selectable="multiple" filter-from-leaf-rows
    .rowKey=${(row: CallableRow) => row.id}
    .childRows=${(row: CallableRow) => row.children}
    .columns=${[{ id: 'title', label: 'Title', value: (row: CallableRow) => row.title }]}
    .data=${[parent]} .expandedKeys=${['parent']}
  ></lr-data-grid>`);
  expect(grid.shadowRoot!.querySelectorAll('[part~="row"]').length).to.equal(2);
  const parentRow = grid.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!;
  parentRow.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
  await grid.updateComplete;
  expect(grid.selectedKeys).to.deep.equal(['parent', 'child']);
  expect(grid.selectedRows[0] === parent).to.equal(true);
  expect(grid.selectedRows[1] === child).to.equal(true);
  grid.searchTerm = 'Needle';
  await grid.updateComplete;
  expect(grid.getVisibleRows().length).to.equal(1);
  expect(grid.getVisibleRows()[0] === parent).to.equal(true);
  expect(grid.shadowRoot!.textContent).to.contain('Needle');
  grid.shadowRoot!.querySelector<HTMLInputElement>('[part="select-all-checkbox"]')!.click();
  await grid.updateComplete;
  expect(grid.selectedKeys).to.deep.equal([]);
});

it('sorts large columns whose values defeat the fast typed paths', async () => {
  interface Mixed { id: number; num: unknown; text: unknown; accented: string; same: string; nested?: { deep?: string } | null }
  const data: Mixed[] = Array.from({ length: 300 }, (_, id) => ({
    id,
    num: id === 7 ? Number.NaN : 300 - id,
    text: id === 9 ? 42 : `item ${id % 50}`,
    accented: `é ${id % 20}`,
    same: `v${id % 3}`,
    nested: id % 2 ? { deep: `d${id}` } : null,
  }));
  const grid = await dataGrid<Mixed>(html`<lr-data-grid label="Mixed" row-key="id" .data=${data} .columns=${[
    { field: 'num', label: 'Num', sortFn: 'basic' }, { field: 'text', label: 'Text' }, { field: 'accented', label: 'Accented' },
    { field: 'same', label: 'Same' }, { field: 'nested.deep', label: 'Deep' }, { id: 'bare', label: 'Bare' },
  ]}></lr-data-grid>`);
  for (const id of ['num', 'text', 'accented', 'same', 'nested.deep', 'bare']) {
    for (const desc of [false, true]) {
      grid.sort = [{ id, desc }];
      await grid.updateComplete;
      expect(grid.getProcessedRows().length).to.equal(300);
    }
  }
  grid.sort = [{ id: 'same', desc: true }];
  await grid.updateComplete;
  expect(grid.getProcessedRows().slice(0, 2).map((row) => row.id)).to.deep.equal([2, 5]);
  grid.searchTerm = 'd1';
  await grid.updateComplete;
  expect(grid.getProcessedRows().every((row) => row.nested !== null)).to.equal(true);
});

it('patches array rows and nested paths while refusing prototype segments', async () => {
  const data: Array<Record<string, unknown>> = [{ id: 1, plain: 'a', meta: 5 }, { id: 2, plain: 'b' }];
  const grid = await dataGrid<Record<string, unknown>>(html`<lr-data-grid label="Patch" row-key="id" .data=${data} .columns=${[
    { field: 'plain', label: 'Plain' }, { field: 'meta.note', label: 'Note' }, { field: '__proto__', label: 'Proto' },
    { field: 'a.constructor', label: 'Ctor' }, { id: 'set', label: 'Set', value: (row: Record<string, unknown>) => row['plain'],
      valueSetter: (row: Record<string, unknown>, value: unknown) => { row['plain'] = value; } },
  ]}></lr-data-grid>`);
  const changed = grid.updateCells([
    null as never,
    { rowKey: 1, columnId: '__proto__', value: 'x' },
    { rowKey: 1, columnId: 'a.constructor', value: 'x' },
    { rowKey: 1, columnId: 'meta.note', value: 'n' },
    { rowKey: 2, columnId: 'set', value: 'c' },
  ]);
  expect(changed).to.equal(2);
  expect(grid.data.map((row) => [row['plain'], (row['meta'] as { note?: string } | undefined)?.note]))
    .to.deep.equal([['a', 'n'], ['c', undefined]]);
});

it('keys unkeyed rows by occurrence across duplicates, primitives, paging and patches', async () => {
  const shared = { name: 'Twin' };
  const data = [shared, shared, 'stray' as never, { name: 'Solo' }] as Array<{ name: string }>;
  const grid = await dataGrid<{ name: string }>(html`<lr-data-grid label="Loose" selectable paginate page-size="2"
    .data=${data} .columns=${[{ field: 'name', label: 'Name' }]}></lr-data-grid>`);
  const names = (): string[] => grid.getVisibleRows().map((row) => row.name);
  expect(names()).to.deep.equal(['Twin', 'Solo']);
  const key = (grid as unknown as { getVisibleRows(): unknown[] }).getVisibleRows().length;
  expect(key).to.equal(2);
  grid.selectedKeys = ['unknown', 3, 'lr-row:x'];
  await grid.updateComplete;
  expect(grid.selectedRows).to.have.lengthOf(0);
  grid.shadowRoot!.querySelector<HTMLInputElement>('[part~="row"] input')!.click();
  await grid.updateComplete;
  const selected = grid.selectedKeys.at(-1)!;
  expect(grid.updateCells([{ rowKey: selected, columnId: 'name', value: 'Pair' }])).to.equal(1);
  await grid.updateComplete;
  expect(grid.selectedRows.map((row) => row.name)).to.deep.equal(['Pair']);
});
