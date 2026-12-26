import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraDataGrid } from '../../src/components/lr-data-grid.js';
import type { LyraTable } from '../../src/components/lr-table.js';

// The style sheets of these controls load on demand. The first test of each control therefore
// hydrates before its sheet is there, and the second one after it is.
const columns = [{ key: 'name', field: 'name', label: 'Name' }];
const tableColumns = [{ key: 'name', label: 'Name', editTrigger: 'always' as const }];
const rows = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }, { id: 'c', name: 'Gamma' }];
const cases = [
  {
    tagName: 'lr-data-grid', part: 'pager', name: 'pager',
    template: () => html`<lr-data-grid label="Stations" paginate page-size="2" .rowKey=${'id'}
      .columns=${columns} .data=${rows}></lr-data-grid>`,
  },
  {
    tagName: 'lr-data-grid', part: 'search', name: 'search field',
    template: () => html`<lr-data-grid label="Stations" with-search .rowKey=${'id'}
      .columns=${columns} .data=${rows}></lr-data-grid>`,
  },
  {
    tagName: 'lr-table', part: 'more-button', name: 'load-more button',
    template: () => html`<lr-table aria-label="Stations" has-more .columns=${tableColumns} .rows=${rows}></lr-table>`,
  },
  {
    tagName: 'lr-table', part: 'filter', name: 'filter field',
    template: () => html`<lr-table aria-label="Stations" filterable .columns=${tableColumns} .rows=${rows}></lr-table>`,
  },
] as const;

describe('optional grid and table controls under SSR', () => {
  for (const { tagName, part, name, template } of cases) {
    for (const state of ['before', 'after'] as const) {
      it(`${tagName} serves and adopts its ${name} ${state} the styles are loaded`, async function () {
        this.timeout(20_000); // The first case also loads the component graph.
        const served = await ssrStaticDocument(template());
        expect(served.querySelector(tagName)!.shadowRoot!.querySelector(`[part="${part}"]`) !== null).to.equal(true);
        const host = await ssrFixture<LyraDataGrid | LyraTable>(template());
        expect(host.shadowRoot!.querySelector(`[part="${part}"]`) !== null).to.equal(true);
      });
    }
  }
});
