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

    const settle = (bar: LyraMessageActions): boolean[] => [bar.finalizePendingSubmit('old'), bar.revertPendingSubmit('old')];
    expect(settle(document.createElement('lr-message-actions')), 'before the first render').to.deep.equal([false, false]);
    el.controls = ['copy', 'feedback'];
    while (!el.shadowRoot!.querySelector('lr-message-feedback')) await Promise.resolve();
    expect(customElements.get('lr-message-feedback') === undefined).to.equal(true);
    expect(settle(el), 'while the feedback control loads').to.deep.equal([false, false]);
    expect(el.feedbackPending).to.equal(false);
    await el.updateComplete;
    expect(customElements.get('lr-message-feedback') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-message-feedback')?.matches(':defined')).to.equal(true);
  });
});
