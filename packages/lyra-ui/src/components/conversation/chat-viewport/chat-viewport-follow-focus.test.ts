import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';

describe('lr-chat-viewport focus when following resumes', () => {
  it('moves focus from the jump pill to the transcript when following resumes', async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport style="height: 100px"><div style="height: 600px" tabindex="0">Long</div></lr-chat-viewport>`);
    await el.updateComplete;
    el.follow = false;
    await el.updateComplete;
    const pill = (): HTMLElement | null => el.shadowRoot!.querySelector('[part="jump-pill"]');
    await waitUntil(() => pill() !== null, 'the pill is offered');
    pill()!.focus();
    expect(el.shadowRoot!.activeElement === pill()).to.equal(true);
    el.follow = true;
    await el.updateComplete;
    await waitUntil(() => el.matches(':focus-within'), 'focus stays in the viewport');
    expect(el.shadowRoot!.activeElement !== null && el.shadowRoot!.activeElement === pill()).to.equal(false);
  });
});
