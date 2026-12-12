import { expect, html } from '@open-wc/testing';
import { columns, dataGrid, header, rows } from '../../../../test/data-grid.js';

// A plain JavaScript caller can omit the side argument. The column then reads back as unpinned,
// never as `undefined`, and renders without a pin.
it('reports a column pinned without a side as unpinned', async () => {
  const element = await dataGrid(html`<lr-data-grid label="People" .columns=${columns} .data=${rows}></lr-data-grid>`);
  element.pinColumn('name', 'left');
  await element.updateComplete;
  expect(element.getColumnPin('name')).to.equal('left');

  (element.pinColumn as (columnId: string, side?: unknown) => void)('name');
  await element.updateComplete;
  expect(element.getColumnPin('name')).to.equal(false);
  expect(header(element, 'name').hasAttribute('data-pin')).to.equal(false);
});
