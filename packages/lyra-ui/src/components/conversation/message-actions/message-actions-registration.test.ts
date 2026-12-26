import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-message-actions.js';
import type { LyraMessageActions } from './message-actions.class.js';

describe('lr-message-actions lazy sub-tag registration', () => {
  it('registers copy-button and message-feedback only when their controls render', async () => {
    const el = await fixture<LyraMessageActions>(
      html`<lr-message-actions .controls=${['regenerate', 'edit']}></lr-message-actions>`,
    );
    expect(customElements.get('lr-copy-button') === undefined).to.equal(true);
    expect(customElements.get('lr-message-feedback') === undefined).to.equal(true);

    el.controls = ['copy', 'regenerate'];
    el.copyText = 'Copied text';
    await el.updateComplete;
    expect(customElements.get('lr-copy-button') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-copy-button')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-message-feedback') === undefined).to.equal(true);

    el.controls = ['copy', 'feedback'];
    await el.updateComplete;
    expect(customElements.get('lr-message-feedback') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-message-feedback')?.matches(':defined')).to.equal(true);
  });
});
