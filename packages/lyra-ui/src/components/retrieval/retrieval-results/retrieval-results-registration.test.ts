import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-retrieval-results.js';
import type { LyraRetrievalResults } from './retrieval-results.class.js';
import type { RetrievalChunk } from '../../../ai/types.js';

const SAMPLE_CHUNKS: RetrievalChunk[] = [
  { id: 'c1', text: 'Alpha passage', score: 0.9, source: { id: 's1', name: 'Doc 1' } },
  { id: 'c2', text: 'Beta passage', score: 0.8, source: { id: 's2', name: 'Doc 2' } },
];

describe('lr-retrieval-results lazy sub-tag registration', () => {
  it('registers checkbox and spinner lazily, including checkboxes inside virtual-list rows', async () => {
    const el = await fixture<LyraRetrievalResults>(
      html`<lr-retrieval-results without-selection .chunks=${SAMPLE_CHUNKS}></lr-retrieval-results>`,
    );
    for (const tagName of ['lr-checkbox', 'lr-spinner', 'lr-virtual-list', 'lr-pagination']) {
      expect(customElements.get(tagName) === undefined, `${tagName} stays undefined without selection/loading`).to.equal(true);
    }

    el.hasMore = true;
    el.loading = true;
    await el.updateComplete;
    expect(customElements.get('lr-spinner') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-spinner')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-checkbox') === undefined).to.equal(true);

    el.loading = false;
    el.hasMore = false;
    el.virtualizeAt = 1;
    el.withoutSelection = false;
    await el.updateComplete;
    expect(customElements.get('lr-virtual-list') !== undefined).to.equal(true);
    expect(customElements.get('lr-checkbox') !== undefined).to.equal(true);
    const virtualList = el.shadowRoot!.querySelector('lr-virtual-list');
    expect(virtualList?.shadowRoot?.querySelector('lr-checkbox')?.matches(':defined')).to.equal(true);
  });
});
