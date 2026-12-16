import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import type { LyraChunkInspector } from '../chunk-inspector/chunk-inspector.class.js';
import type { LyraRetrievalResults, RetrievalResultsSource } from './retrieval-results.class.js';

const record = (id: string, extra: object = {}) => ({
  key: id, order: 0,
  value: { id, text: `Text ${id}`, score: 0.5, source: { id: 'source', name: 'Source' }, ...extra },
});

function provider(query: RetrievalResultsSource['query'], overrides: Partial<RetrievalResultsSource> = {}): RetrievalResultsSource {
  return {
    revision: 1, query,
    lookup: async keys => keys.map(key => record(key)),
    locate: async () => 0,
    ...overrides,
  } as RetrievalResultsSource;
}
const part = (el: LyraRetrievalResults, name: string): HTMLElement | null => el.shadowRoot!.querySelector(`[part="${name}"]`);
const shown = (el: LyraRetrievalResults): number => el.shadowRoot!.querySelectorAll<LyraChunkInspector>('lr-chunk-inspector').length
  + (el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('lr-chunk-inspector').length ?? 0);

describe('lr-retrieval-results provider boundaries', () => {
  it('shows rows whose optional scores are not a score record', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results
      .dataSource=${provider(async () => ({ total: 2, rows: [record('a', { scores: [0.1, 0.2] }), { ...record('b', { scores: { dense: 0.4, final: 0.5 } }), order: 1 }], groups: [] }))}
    ></lr-retrieval-results>`);
    await waitUntil(() => shown(el) === 2, 'both rows render');
    expect(part(el, 'source-status') === null).to.equal(true);
  });

  it('rejects groups the query did not ask for and accepts an empty grouped page', async () => {
    const groups = [{ key: 's', label: 'S', startIndex: 0, itemCount: 1 }];
    const ungrouped = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results
      .dataSource=${provider(async () => ({ total: 1, rows: [record('a')], groups }))}></lr-retrieval-results>`);
    await waitUntil(() => part(ungrouped, 'source-retry') !== null, 'unexpected groups fail the page');
    expect(shown(ungrouped)).to.equal(0);
    const grouped = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results grouping="source"
      .dataSource=${provider(async () => ({ total: 0, rows: [], groups: [] }))}></lr-retrieval-results>`);
    await waitUntil(() => part(grouped, 'empty') !== null, 'an empty grouped page is empty, not failed');
    expect(part(grouped, 'source-retry') === null).to.equal(true);
  });

  it('offers a retry when the selected records cannot be looked up', async () => {
    let lookups = 0;
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .selectedChunkIds=${['a']}
      .dataSource=${provider(async () => ({ total: 1, rows: [record('a')], groups: [] }), {
        lookup: (async () => (lookups++ === 0 ? { a: record('a') } : [record('a')])) as unknown as RetrievalResultsSource['lookup'],
      })}></lr-retrieval-results>`);
    await waitUntil(() => part(el, 'source-selection-retry') !== null, 'the failed lookup is reported');
    part(el, 'source-selection-retry')!.click();
    await waitUntil(() => part(el, 'source-selection-status') === null, 'the retry resolves the selection');
    expect(lookups).to.equal(2);
    expect([...el.selectedChunkIds]).to.deep.equal(['a']);
  });

  it('keeps its rows and starts no lookup while the provider revision cannot be read', async () => {
    let armed = false;
    let reads = 0;
    let lookups = 0;
    const source = provider(async () => ({ total: 2, rows: [record('a'), { ...record('b'), order: 1 }], groups: [] }), {
      lookup: async keys => { lookups++; return keys.map(key => record(key)); },
    });
    Object.defineProperty(source, 'revision', { enumerable: true, get() { if (armed && reads++ > 0) throw new Error('unavailable'); return 1; } });
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .dataSource=${source}></lr-retrieval-results>`);
    await waitUntil(() => shown(el) === 2);
    armed = true;
    el.selectedChunkIds = ['a'];
    el.activeChunkId = 'b';
    await el.updateComplete;
    expect([shown(el), lookups]).to.deep.equal([2, 0]);
    armed = false;
    el.selectedChunkIds = ['b'];
    await waitUntil(() => lookups > 0, 'selection resolves once the revision reads again');
    expect([...el.selectedChunkIds]).to.deep.equal(['b']);
  });

  it('reports a selection made in the task that replaced the chunks from the new chunks', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .chunks=${[record('a').value, record('b').value]}></lr-retrieval-results>`);
    const details: Array<{ selectedChunkIds: readonly string[]; chunks: readonly { id: string; text: string }[] }> = [];
    el.addEventListener('lr-selection-change', event => details.push(event.detail as never));
    const checkbox = el.shadowRoot!.querySelector<HTMLElement>('lr-checkbox')!;
    el.chunks = [{ ...record('a').value, text: 'Replaced' }];
    checkbox.click();
    await el.updateComplete;
    for (const detail of details) expect(detail.chunks.every(chunk => chunk.id !== 'a' || chunk.text === 'Replaced')).to.equal(true);
    expect(details.length).to.be.at.most(1);
  });

  it('ignores an error text that is not text', async () => {
    const el = await fixture<LyraRetrievalResults>(html`<lr-retrieval-results .chunks=${[record('a').value]}></lr-retrieval-results>`);
    Object.assign(el, { errorText: 5 });
    await el.updateComplete;
    expect(el.errorText).to.equal('');
    expect([part(el, 'error') === null, shown(el)]).to.deep.equal([true, 1]);
    el.errorText = 'Broken';
    await el.updateComplete;
    expect(part(el, 'error')!.textContent).to.equal('Broken');
  });
});
