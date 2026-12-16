import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-timeline.js';
import type { LyraToolTimeline } from '../../lr-tool-timeline.js';

it('opens no second approval when closing the first one disables the timeline', async () => {
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${['a', 'b'].map((id) => ({
    id, name: `tool_${id}`, status: 'pending' as const, needsApproval: true, args: {},
  }))}></lr-tool-timeline>`);
  const events: string[] = [];
  el.addEventListener('lr-tool-approval-open', (event) => { events.push(`open ${event.detail.invocationId}`); });
  el.addEventListener('lr-tool-approval-close', (event) => {
    events.push(`close ${event.detail.invocationId}`);
    el.disabled = true;
  });
  const review = (index: number): void =>
    el.shadowRoot!.querySelectorAll('lr-tool-call-chip')[index]!.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  review(0);
  await el.updateComplete;
  review(1);
  await el.updateComplete;
  expect(events).to.deep.equal(['open a', 'close a']);
});
