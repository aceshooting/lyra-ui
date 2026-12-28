import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-context-inspector.js';
import type { LyraContextInspector } from './context-inspector.class.js';
import { registrationsDuring } from '../../../../test/registrations-during.js';

describe('lr-context-inspector sub-tag registration', () => {
  it('has what every segment view shows, and loads the citation and the empty state on first use', async () => {
    let el!: LyraContextInspector;
    const segment = { id: 's1', label: 'System', text: 'Be helpful.', tokens: 12 };
    expect(await registrationsDuring(async () => {
      el = await fixture<LyraContextInspector>(html`<lr-context-inspector .segments=${[segment]} total="100"></lr-context-inspector>`);
      await el.updateComplete;
    }), 'a populated view').to.deep.equal([]);
    for (const tagName of ['lr-context-meter', 'lr-copy-button', 'lr-export-button']) {
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined'), tagName).to.equal(true);
    }

    expect(await registrationsDuring(async () => {
      el.segments = [{ ...segment, citation: { id: 'c1', sourceId: 'doc-1', label: 'Doc 1' } }];
      await el.updateComplete;
    }), 'a citation').to.deep.equal(['lr-citation-badge']);
    expect(el.shadowRoot!.querySelector('lr-citation-badge')?.matches(':defined')).to.equal(true);

    expect(await registrationsDuring(async () => {
      el.segments = [];
      await el.updateComplete;
    }), 'the empty state').to.deep.equal(['lr-empty']);
  });
});
