import { expect, fixture, html } from '@open-wc/testing';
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
