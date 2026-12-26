import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import type { LyraRetrievalResults, RetrievalResultsSource } from './retrieval-results.class.js';
import type { LyraChunkInspector } from '../chunk-inspector/chunk-inspector.class.js';
import type { RetrievalChunk } from '../../../ai/types.js';

const chunks: RetrievalChunk[] = [
  { id: 'low', text: 'Low', score: 0.1, source: { id: 's1', name: 'One' } },
  { id: 'high', text: 'High', score: 0.9, source: { id: 's2', name: 'Two' } },
];
const order = (el: LyraRetrievalResults): string[] =>
  [...el.shadowRoot!.querySelectorAll<LyraChunkInspector>('lr-chunk-inspector')].map((inspector) => inspector.dataset['chunkId'] ?? '');
const loose = (el: LyraRetrievalResults): Record<string, unknown> => el as unknown as Record<string, unknown>;

const entry = (order: number) => ({ key: `c${order}`, order, value: { id: `c${order}`, text: `Text ${order}`, score: 0.5, source: { id: 'source', name: 'Source' } } });
function source(): RetrievalResultsSource {
  return { revision: 1,
    query: async ({ pageSize }) => ({ total: 3, rows: Array.from({ length: Math.min(pageSize, 3) }, (_, i) => entry(i)), groups: [] }),
    lookup: async (keys) => keys.map((key) => entry(Number(key.slice(1)))), locate: async (key) => Number(key.slice(1)) };
}

describe('retrieval-results hardening', () => {
  it('restores the default sort, grouping, presentation and active chunk when attributes are removed or invalid', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results sort="none" grouping="source"
      presentation="compact" active-chunk-id="high" .chunks=${chunks}></lr-retrieval-results>`);
    for (const name of ['sort', 'grouping', 'presentation', 'active-chunk-id']) el.removeAttribute(name);
    await el.updateComplete;
    expect([el.sort, el.grouping, el.presentation, el.activeChunkId]).to.deep.equal(['score', 'none', 'expanded', '']);
    expect(order(el)).to.deep.equal(['high', 'low']);
    const inspector = el.shadowRoot!.querySelector<LyraChunkInspector>('lr-chunk-inspector')!;
    expect(inspector.activeChunkId).to.equal('');
    el.setAttribute('sort', 'bogus');
    el.setAttribute('grouping', 'bogus');
    expect([el.sort, el.grouping]).to.deep.equal(['score', 'none']);
  });

  it('keeps a removed grouping attribute usable with a data source', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results grouping="none" .dataSource=${source()}></lr-retrieval-results>`);
    el.removeAttribute('grouping');
    await waitUntil(() => el.sourceTotal === 3, 'the source page is accepted');
    expect(el.shadowRoot!.querySelector('[part="source-retry"]') === null).to.equal(true);
  });

  it('reads a removed error-text as no error and keeps the empty state', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results error-text="Broken"></lr-retrieval-results>`);
    el.removeAttribute('error-text');
    await el.updateComplete;
    expect(el.errorText).to.equal('');
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  });

  it('shows no selection failure after a valid source is replaced by an invalid one', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .selectedChunkIds=${['c0']} .dataSource=${source()}></lr-retrieval-results>`);
    await waitUntil(() => el.sourceTotal === 3 && !el.shadowRoot!.querySelector('[part="source-selection-status"]'), 'the selection resolves');
    el.dataSource = { revision: 2, query: source().query } as unknown as RetrievalResultsSource;
    el.selectedChunkIds = ['c1'];
    await el.updateComplete;
    await aTimeout(50);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="source-selection-status"]') === null).to.equal(true);
  });

  for (const bad of [null, undefined, {}, new Set(['x'])]) {
    it(`renders the empty state for non-array chunks, selection and groupOrder (${Object.prototype.toString.call(bad)})`, async () => {
      const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results grouping="custom" .groupBy=${() => 'g'}></lr-retrieval-results>`);
      loose(el)['chunks'] = bad;
      loose(el)['selectedChunkIds'] = bad;
      loose(el)['groupOrder'] = bad;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
      el.chunks = chunks;
      await el.updateComplete;
      // Custom grouping renders through the internal virtual list.
      const list = el.shadowRoot!.querySelector<HTMLElement & { items: unknown[] }>('lr-virtual-list')!;
      expect(el.shadowRoot!.querySelector('[part="empty"]') === null).to.equal(true);
      expect(list.items.length).to.be.greaterThan(0);
    });
  }

  for (const [name, lead, valid] of [['accepts', 0, true], ['rejects', 1, false]] as const) {
    it(`${name} group coverage by the retried page when the total grows between attempts`, async () => {
      let attempts = 0;
      const growing: RetrievalResultsSource = { ...source(), query: async ({ pageNumber, pageSize }) => {
        if (++attempts === 1) return { total: 3, rows: [], groups: [] };
        const start = (pageNumber - 1) * pageSize;
        return { total: 8, rows: [entry(start), entry(start + 1)],
          groups: [{ key: 'group', label: 'Group', startIndex: start + lead, itemCount: valid ? pageSize : 5 }] };
      } };
      const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results grouping="source" .sourcePageSize=${2} .sourcePageNumber=${6} .dataSource=${growing}></lr-retrieval-results>`);
      await waitUntil(() => el.sourceTotal !== null || el.shadowRoot!.querySelector('[part="source-retry"]') !== null, 'the retried page settles');
      expect(attempts).to.equal(2);
      expect(el.shadowRoot!.querySelectorAll('[part="source-retry"]').length).to.equal(valid ? 0 : 1);
      expect(el.sourceTotal).to.equal(valid ? 8 : null);
      if (valid) expect(el.sourcePageNumber).to.equal(2);
    });
  }
});
