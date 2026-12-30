import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-retrieval-search.js';
import type { LyraRetrievalSearch } from './retrieval-search.class.js';

describe('lr-retrieval-search lazy sub-tag registration', () => {
  it('registers optional sub-tags only when their branches first render', async () => {
    const el = await fixture<LyraRetrievalSearch>(
      html`<lr-retrieval-search without-mode></lr-retrieval-search>`,
    );
    expect(customElements.get('lr-input') !== undefined).to.equal(true);
    expect(customElements.get('lr-segmented') !== undefined, 'lr-segmented registers statically for the default render').to.equal(true);
    for (const tagName of ['lr-chip', 'lr-chip-group', 'lr-spinner', 'lr-empty']) {
      expect(customElements.get(tagName) === undefined, `${tagName} stays undefined initially`).to.equal(true);
    }

    el.withoutMode = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-segmented')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-chip') === undefined).to.equal(true);

    el.scope = ['docs'];
    await el.updateComplete;
    expect(customElements.get('lr-chip-group') !== undefined).to.equal(true);
    expect(customElements.get('lr-chip') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-chip')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-spinner') === undefined).to.equal(true);
    expect(customElements.get('lr-empty') === undefined).to.equal(true);

    el.loading = true;
    await el.updateComplete;
    expect(customElements.get('lr-spinner') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-spinner')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-empty') === undefined).to.equal(true);

    el.loading = false;
    el.empty = true;
    await el.updateComplete;
    expect(customElements.get('lr-empty') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-empty')?.matches(':defined')).to.equal(true);
  });
});
