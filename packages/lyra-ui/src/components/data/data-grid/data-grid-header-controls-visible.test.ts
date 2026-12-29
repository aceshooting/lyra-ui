import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraDataGrid } from './data-grid.class.js';
import '../../lr-data-grid.js';

interface Row { id: string; name: string; state: string }
const rows: Row[] = [{ id: '1', name: 'Mustermann', state: 'Aktiv' }];

for (const label of ['Kundenbezeichnung', 'Customer Name', 'ID']) {
  for (const dir of ['ltr', 'rtl']) {
    it(`keeps the filter button of "${label}" inside its header cell (${dir})`, async () => {
      const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid dir=${dir}
        style="display:block;inline-size:320px;block-size:220px" aria-label="Customers"></lr-data-grid>`);
      grid.columns = [
        { field: 'name', label, width: 112, sortable: true, filterable: true },
        { field: 'state', label: 'Status', width: 158, sortable: true },
      ];
      grid.sort = [{ id: 'name', desc: false }];
      grid.data = rows;
      await grid.updateComplete;
      const root = grid.shadowRoot!;
      const button = root.querySelector<HTMLElement>('[part="filter-button"]')!;
      const cell = button.closest<HTMLElement>('[part~="header-cell"]')!.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      expect(box.left, 'left edge').to.be.at.least(cell.left - 0.5);
      expect(box.right, 'right edge').to.be.at.most(cell.right + 0.5);
      expect(root.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest('button') === button).to.equal(true);
    });
  }
}

it('draws the filter icon in the centre of its button, in the text colour', async () => {
  const check = async (dir: string, size: string): Promise<void> => {
    const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid dir=${dir} size=${size}
      style="display:block;inline-size:320px;line-height:2.3" aria-label="Customers"></lr-data-grid>`);
    grid.columns = [{ field: 'name', label: 'Name', filterable: true }];
    grid.data = rows;
    await grid.updateComplete;
    const button = grid.shadowRoot!.querySelector<HTMLElement>('[part="filter-button"]')!;
    const icon = button.querySelector('svg')!;
    const [outer, inner] = [button.getBoundingClientRect(), icon.getBoundingClientRect()];
    const at = `${dir} ${size}`;
    expect(button.textContent!.trim(), at).to.equal('');
    expect(icon.getAttribute('aria-hidden'), at).to.equal('true');
    expect(inner.left + inner.width / 2, `${at} inline`).to.be.closeTo(outer.left + outer.width / 2, 0.5);
    expect(inner.top + inner.height / 2, `${at} block`).to.be.closeTo(outer.top + outer.height / 2, 0.5);
    expect(getComputedStyle(icon).stroke, `${at} colour`).to.equal(getComputedStyle(button).color);
    expect(Math.min(outer.width, outer.height), `${at} hit area`).to.be.at.least(24);
  };
  for (const dir of ['ltr', 'rtl']) for (const size of ['xs', 'm', 'xl']) await check(dir, size);
  if (!(await enterForcedColors())) return;
  try { await check('ltr', 'm'); } finally { await setForcedColors('none'); }
});

it('sizes a column to the whole label, not to the part that is visible', async () => {
  const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid style="display:block;inline-size:600px;block-size:220px" aria-label="Customers"></lr-data-grid>`);
  grid.columns = [{ field: 'name', label: 'Kundenbezeichnung', width: 90, filterable: true }];
  grid.data = rows;
  await grid.updateComplete;
  const label = grid.shadowRoot!.querySelector<HTMLElement>('.header-label')!;
  expect(label.scrollWidth, 'cut at first').to.be.greaterThan(label.clientWidth);
  for (const size of [() => grid.autoSizeColumn('name'), () => grid.autoSizeColumns()]) {
    grid.resetColumns();
    await grid.updateComplete;
    size();
    await grid.updateComplete;
    expect(label.scrollWidth).to.be.at.most(label.clientWidth + 1);
  }
});

for (const virtual of [false, true]) {
  it(`makes a column that is too wide as narrow as its content (${virtual ? 'fixed row height' : 'plain rows'})`, async () => {
    const grid = await fixture<LyraDataGrid<Row>>(html`<lr-data-grid style="display:block;inline-size:900px;block-size:220px" aria-label="Customers"></lr-data-grid>`);
    grid.columns = [{ field: 'name', label: 'Name', width: 400 }, { field: 'state', label: 'St', width: 400 }];
    grid.data = Array.from({ length: virtual ? 300 : 3 }, (_, i) => ({ id: String(i), name: i ? 'OK' : 'Longest customer name', state: 'A' }));
    await grid.updateComplete;
    const cell = (): HTMLElement => [...grid.shadowRoot!.querySelectorAll<HTMLElement>('[part~="cell"][data-column-id="name"]')]
      .find(node => node.textContent!.includes('Longest'))!;
    await waitUntil(() => cell() !== undefined);
    expect(cell().closest('[data-fixed-height]') !== null).to.equal(virtual);
    const height = cell().getBoundingClientRect().height;
    for (const size of [() => grid.autoSizeColumn('name'), () => grid.autoSizeColumns()]) {
      grid.resetColumns();
      await grid.updateComplete;
      size();
      const width = grid.getState().widths!['name']!;
      expect(width).to.be.within(100, 300);
      await grid.updateComplete;
      await waitUntil(() => Math.abs(cell().getBoundingClientRect().width - width) < 1, 'the cell takes the width');
      expect(cell().scrollWidth, 'nothing is cut').to.be.at.most(cell().clientWidth);
      expect(cell().getBoundingClientRect().height, 'no new line break').to.be.closeTo(height, 0.5);
      size();
      expect(grid.getState().widths!['name'], 'the width is stable').to.be.closeTo(width, 1);
    }
    expect(grid.getState().widths!['state']).to.be.lessThan(grid.getState().widths!['name']!);
  });
}
