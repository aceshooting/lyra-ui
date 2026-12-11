import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-prompt-queue.js';
import type { LyraPromptQueue, PromptQueueItem } from './prompt-queue.class.js';

describe('lr-prompt-queue without a collection', () => {
  it('renders the empty state for a missing items value and recovers when rows arrive', async () => {
    // Framework bindings commonly pass null before data loads; the queue must not throw.
    const missing = null as unknown as readonly PromptQueueItem[];
    const el = await fixture<LyraPromptQueue>(html`<lr-prompt-queue .items=${missing}></lr-prompt-queue>`);
    expect(el.shadowRoot!.querySelector('[part="empty"]')?.textContent?.trim()).to.equal('No prompts queued');
    expect(el.shadowRoot!.querySelectorAll('[data-id]')).to.have.lengthOf(0);
    await expect(el).to.be.accessible();

    el.items = [{ id: 'first', value: 'Summarize the thread' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]') === null).to.equal(true);
    expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-id]')].map((row) => row.dataset['id']))
      .to.deep.equal(['first']);

    el.items = 'not a collection' as unknown as readonly PromptQueueItem[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-id]')).to.have.lengthOf(0);
  });
});
