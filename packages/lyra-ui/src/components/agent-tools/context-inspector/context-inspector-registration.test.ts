import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-context-inspector.js';
import type { LyraContextInspector } from './context-inspector.class.js';

describe('lr-context-inspector lazy sub-tag registration', () => {
  it('registers empty, populated toolbar, and citation sub-tags only when their branches render', async () => {
    const el = await fixture<LyraContextInspector>(html`<lr-context-inspector></lr-context-inspector>`);
    expect(customElements.get('lr-empty')).to.not.equal(undefined);
    for (const tagName of ['lr-context-meter', 'lr-copy-button', 'lr-export-button', 'lr-citation-badge']) {
      expect(customElements.get(tagName), `${tagName} stays undefined when empty`).to.equal(undefined);
    }

    el.segments = [{ id: 's1', label: 'System', text: 'Be helpful.', tokens: 12 }];
    await el.updateComplete;
    for (const tagName of ['lr-context-meter', 'lr-copy-button', 'lr-export-button']) {
      expect(customElements.get(tagName), `${tagName} upgrades when populated`).to.not.equal(undefined);
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined')).to.equal(true);
    }
    expect(customElements.get('lr-citation-badge')).to.equal(undefined);

    el.segments = [
      {
        id: 's1',
        label: 'Chunk',
        text: 'Evidence text.',
        tokens: 24,
        citation: { id: 'c1', sourceId: 'doc-1', label: 'Doc 1' },
      },
    ];
    await el.updateComplete;
    expect(customElements.get('lr-citation-badge')).to.not.equal(undefined);
    expect(el.shadowRoot!.querySelector('lr-citation-badge')?.matches(':defined')).to.equal(true);
  });
});
