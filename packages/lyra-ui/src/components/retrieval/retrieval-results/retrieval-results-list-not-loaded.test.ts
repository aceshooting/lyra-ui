import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraRetrievalResults, RetrievalResultsSource } from './retrieval-results.class.js';

it('sets the active result of a source while the virtual list is not registered', async () => {
  // The code of the inner elements never arrives on this page.
  defineLazyChildren('retrieval-results', {});
  defineLazyChildren('chunk-inspector', {});
  const rows = [0, 1, 2].map(order => ({ key: `c${order}`, order, value: { id: `c${order}`, text: `Text ${order}`, score: 0.5, source: { id: 's', name: 'Source' } } }));
  const source = {
    revision: 1,
    query: async () => ({ total: rows.length, rows, groups: [] }),
    lookup: async (keys: readonly string[]) => rows.filter(row => keys.includes(row.key)),
    locate: async (key: string) => rows.findIndex(row => row.key === key),
  } as unknown as RetrievalResultsSource;
  const rejections: string[] = [];
  const onRejection = (event: PromiseRejectionEvent): void => { rejections.push(String(event.reason)); event.preventDefault(); };
  window.addEventListener('unhandledrejection', onRejection);
  try {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .dataSource=${source}></lr-retrieval-results>`);
    await waitUntil(() => el.sourceTotal === 3 && el.shadowRoot!.querySelector('lr-virtual-list') !== null, 'the rows arrive');
    expect(customElements.get('lr-virtual-list') === undefined, 'precondition').to.equal(true);
    el.activeChunkId = 'c2';
    await el.updateComplete;
    // wait-reason: no rejection may follow from work the update started.
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(rejections).to.deep.equal([]);
  } finally {
    window.removeEventListener('unhandledrejection', onRejection);
  }
});
