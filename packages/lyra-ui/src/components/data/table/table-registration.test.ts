import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from './table.class.js';

type Row = { name: string };
const columns: TableColumn<Row>[] = [{ key: 'name', label: 'Name', cell: (row) => row.name }];

it('registers pager, skeleton, empty, and spinner lazily when each state first renders', async () => {
  const table = await fixture<LyraTable<Row>>(html`<lr-table caption="Rows" page-size="2" .columns=${columns}
    .rows=${[{ name: 'a' }]}></lr-table>`);
  expect(Boolean(customElements.get('lr-pagination'))).to.equal(false);
  expect(Boolean(customElements.get('lr-skeleton'))).to.equal(false);
  expect(Boolean(customElements.get('lr-empty'))).to.equal(false);
  expect(Boolean(customElements.get('lr-spinner'))).to.equal(false);

  table.rows = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
  await table.updateComplete;
  const pager = table.shadowRoot!.querySelector('[part="pagination"]');
  const Pagination = customElements.get('lr-pagination');
  expect(Boolean(Pagination && pager instanceof Pagination)).to.equal(true);
  expect(Boolean(customElements.get('lr-empty'))).to.equal(false);
  expect(Boolean(customElements.get('lr-spinner'))).to.equal(false);

  table.rows = [];
  await table.updateComplete;
  const empty = table.shadowRoot!.querySelector('[part="empty"]');
  const Empty = customElements.get('lr-empty');
  expect(Boolean(Empty && empty instanceof Empty)).to.equal(true);
  expect(Boolean(customElements.get('lr-spinner'))).to.equal(false);

  table.loading = true;
  await table.updateComplete;
  const spinner = table.shadowRoot!.querySelector('lr-spinner');
  const Spinner = customElements.get('lr-spinner');
  expect(Boolean(Spinner && spinner instanceof Spinner)).to.equal(true);
});
