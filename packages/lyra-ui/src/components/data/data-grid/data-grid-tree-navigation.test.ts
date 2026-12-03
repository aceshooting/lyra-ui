import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-data-grid.js';
import type { LyraDataGrid, DataGridColumn } from '../../lr-data-grid.js';

type Row = { id: string; children?: Row[] };
const columns: DataGridColumn<Row>[] = [{ field: 'id', label: 'Record' }];
const row = (id: string, children?: Row[]): Row => children ? { id, children } : { id };

for (const dir of ['ltr', 'rtl']) {
  it(`moves from a last nested leaf past an expanded sibling subtree to the correct parent in ${dir}`, async () => {
    const data = [row('root', [row('parent', [row('sibling', [row('cousin')]), row('last')])])];
    const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Records" row-key="id" child-rows="children" dir=${dir}
      .expandedKeys=${['root', 'parent', 'sibling']} .data=${data} .columns=${columns}></lr-data-grid>`);
    const cells = [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[role="gridcell"][data-column-position="0"]')];
    expect(cells.length).to.equal(5);
    await focusByKeyboard(cells[4]!);
    await sendKeys({ press: dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft' });
    await waitUntil(() => grid.shadowRoot!.activeElement?.getAttribute('data-row-position') === '1');
    expect(grid.expandedKeys).to.deep.equal(['root', 'parent', 'sibling']);
  });
}

it('filters cyclic tree data without duplicating reachable rows or admitting a nonmatching cycle', async () => {
  const cycle = row('cycle');
  cycle.children = [cycle];
  const hit = row('needle');
  const nested = row('branch', [cycle, hit, hit]);
  const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Records" child-rows="children" row-key="id"
    filter-from-leaf-rows .columns=${columns} .data=${[cycle, nested]} .expandedKeys=${['cycle','branch']}
    .filters=${[{ id: 'id', value: 'needle' }]}></lr-data-grid>`);
  expect(grid.getProcessedRows().map(record => record.id)).to.deep.equal(['branch']);
  const cells = [...grid.shadowRoot!.querySelectorAll('[role="gridcell"][data-column-position="0"]')];
  expect(cells.map(cell => cell.textContent!.trim())).to.deep.equal(['branch', 'needle']);
});

it('recovers after a revoked row collection and excludes malformed descendants while expanding new data', async () => {
  const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Records" child-rows="children"
    row-key="id" .columns=${columns} .data=${[row('initial')]}></lr-data-grid>`);
  const retired = Proxy.revocable([row('unavailable')], {});
  retired.revoke();
  grid.data = retired.proxy;
  await grid.updateComplete;
  expect(grid.getVisibleRows()).to.deep.equal([]);
  const invalidChildren = [null, 3, undefined, row('last')] as unknown as Row[];
  grid.data = [row('parent', invalidChildren)];
  grid.expandAllRows();
  await grid.updateComplete;
  const cells = [...grid.shadowRoot!.querySelectorAll('[role="gridcell"][data-column-position="0"]')];
  expect(cells.map(cell => cell.textContent!.trim())).to.deep.equal(['parent', 'last']);
});

it('keeps bounded natural tracks aligned with headers across selection and column replacement', async () => {
  const fixed: DataGridColumn<Row> = { id: 'key', field: 'id', label: 'Key', maxWidth: 75 };
  const flexible: DataGridColumn<Row> = { id: 'description', field: 'id', label: 'Description', minWidth: 40, flex: 2 };
  const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid label="Records" row-key="id" style="width:350px"
    .columns=${[fixed, flexible]} .data=${[row('sample')]}></lr-data-grid>`);
  const width = (role: string, id: string) => grid.shadowRoot!.querySelector<HTMLElement>(
    `[role="${role}"][data-column-id="${id}"]`)!.getBoundingClientRect().width;
  for (const mode of ['none', 'multiple'] as const) {
    grid.selectable = mode;
    await grid.updateComplete;
    expect(width('columnheader', 'key')).to.be.closeTo(75, 1);
    expect(width('gridcell', 'key')).to.be.closeTo(width('columnheader', 'key'), 1);
  }
  grid.columns = [{ ...fixed, minWidth: 90 }, flexible];
  await grid.updateComplete;
  expect(width('columnheader', 'key')).to.be.closeTo(90, 1);
  expect(width('gridcell', 'key')).to.be.closeTo(90, 1);
});
