import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import type { LyraRetrievalResults, RetrievalResultsSource } from './retrieval-results.class.js';
import type { RetrievalChunk } from '../../../ai/types.js';

// Registration is global to a page, so each kind of list has its own file.
const chunk = (index: number): RetrievalChunk =>
  ({ id: `c${index}`, text: `Passage ${index}`, score: 0.5, source: { id: 's', name: 'Source' } });
const rows = Array.from({ length: 60 }, (_, order) => ({ key: `c${order}`, order, value: chunk(order) }));
const source: RetrievalResultsSource = {
  revision: 1,
  query: async () => ({ total: rows.length, rows, groups: [] }),
  lookup: async (keys) => rows.filter(row => keys.includes(row.key)),
  locate: async (key) => Number(key.slice(1)),
};

it('shows the row checkboxes of a data source that was first rendered while hidden', async () => {
  const panel = await fixture<HTMLElement>(html`<div style="display: none">
    <lr-retrieval-results style="block-size: 400px" .dataSource=${source}></lr-retrieval-results>
  </div>`);
  const el = panel.querySelector<LyraRetrievalResults>('lr-retrieval-results')!;
  let leaked = 0;
  panel.addEventListener('lr-visible-range-change', () => { leaked++; });
  const list = () => el.shadowRoot!.querySelector('lr-virtual-list');
  await waitUntil(() => list()?.matches(':defined'), 'the list is registered');
  await el.updateComplete;
  expect(list()!.shadowRoot!.querySelector('lr-checkbox') === null, 'a hidden list has no rows').to.equal(true);
  expect(customElements.get('lr-checkbox') === undefined).to.equal(true);

  panel.style.display = 'block';
  await waitUntil(() => list()!.shadowRoot!.querySelector('lr-checkbox')?.matches(':defined'), 'the checkboxes are registered');
  expect(leaked, 'the event of the internal list stays inside').to.equal(0);
});
