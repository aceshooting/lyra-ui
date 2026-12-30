import { expect, fixture, html } from '@open-wc/testing';
import { chunks } from '../../test/retrieval-results-fixtures.js';
import '../components/lr-retrieval-results.js';
import '../components/lr-source-picker.js';
import type { LyraRetrievalResults } from '../components/lr-retrieval-results.js';
import type { LyraSourcePicker } from '../components/lr-source-picker.js';

describe('automatic selection reports across successive row replacements', () => {
  it('reports the final empty selection even when an earlier listener queues more sources', async () => {
    const sources = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }];
    const el = await fixture<LyraSourcePicker>(html`
      <lr-source-picker .sources=${sources} .selectedSourceIds=${['a', 'b']}></lr-source-picker>
    `);
    const reports: string[][] = [];
    el.addEventListener('lr-selection-change', () => {
      el.sources = [];
      queueMicrotask(() => { el.sources = sources; });
    }, { once: true });
    el.addEventListener('lr-selection-change', event => reports.push([...event.detail.selectedSourceIds]));

    el.sources = sources.slice(1);
    await el.updateComplete;
    await el.updateComplete;
    expect(el.selectedSourceIds).to.deep.equal([]);
    expect(reports).to.deep.equal([['b'], []]);
  });

  for (const keep of [true, false]) {
    it(`reports only current records when a queued refresh ${keep ? 'updates' : 'removes'} the surviving chunk`, async () => {
      const el = await fixture<LyraRetrievalResults>(html`
        <lr-retrieval-results .chunks=${chunks} .selectedChunkIds=${['c1', 'c2', 'c3']}></lr-retrieval-results>
      `);
      const reports: string[][] = [];
      const texts: string[][] = [];
      el.addEventListener('lr-selection-change', () => {
        el.chunks = chunks.slice(2);
        queueMicrotask(() => { el.chunks = keep ? [{ ...chunks[2]!, text: 'Updated' }] : []; });
      }, { once: true });
      el.addEventListener('lr-selection-change', event => {
        reports.push([...event.detail.selectedChunkIds]);
        texts.push(event.detail.chunks.map(chunk => chunk.text));
      });

      el.chunks = chunks.slice(1);
      await el.updateComplete;
      await el.updateComplete;
      expect(el.selectedChunkIds).to.deep.equal(keep ? ['c3'] : []);
      expect(reports).to.deep.equal([['c2', 'c3'], keep ? ['c3'] : []]);
      expect(texts[1]).to.deep.equal(keep ? ['Updated'] : []);
    });
  }
});
