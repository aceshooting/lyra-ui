import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-callout.js';
import '../../lr-button.js';
import type { LyraCallout } from '../../lr-callout.js';

const rect = (el: Element): DOMRect => el.getBoundingClientRect();
const part = (el: LyraCallout, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;

describe('lr-callout actions slot', () => {
  it('hides the actions wrapper until an action is slotted', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout >Message</lr-callout>`);
    expect(getComputedStyle(part(el, 'actions')).display).to.equal('none');
    const button = document.createElement('lr-button');
    button.slot = 'actions';
    button.textContent = 'Retry';
    el.append(button);
    await waitUntil(() => getComputedStyle(part(el, 'actions')).display !== 'none');
    expect(button.assignedSlot?.name).to.equal('actions');
  });

  it('places actions at the inline end of a wide message', async () => {
    const el = await fixture<LyraCallout>(html`<div style="inline-size: 900px"><lr-callout >Short message<lr-button slot="actions">Retry</lr-button></lr-callout></div>`).then((w) => w.firstElementChild as LyraCallout);
    await el.updateComplete;
    const message = part(el, 'message');
    const actions = part(el, 'actions');
    expect(rect(actions).left).to.be.at.least(rect(message).left);
    expect(Math.abs(rect(actions).top + rect(actions).height / 2 - (rect(message).top + rect(message).height / 2))).to.be.lessThan(rect(message).height + 24);
    expect(rect(actions).top).to.be.lessThan(rect(message).bottom);
    expect(rect(actions).right).to.be.closeTo(rect(el).right - 16, 20);
  });

  it('wraps actions below the message when the surface is narrow', async () => {
    const el = await fixture<LyraCallout>(html`<div style="inline-size: 240px"><lr-callout >A message long enough to need the room beside it<lr-button slot="actions">Retry</lr-button></lr-callout></div>`).then((w) => w.firstElementChild as LyraCallout);
    await el.updateComplete;
    expect(rect(part(el, 'actions')).top).to.be.at.least(rect(part(el, 'message')).bottom - 1);
  });

  it('spaces actions with --lr-callout-actions-gap', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout  style="--lr-callout-actions-gap: 13px">Message<lr-button slot="actions">A</lr-button><lr-button slot="actions">B</lr-button></lr-callout>`);
    expect(getComputedStyle(part(el, 'actions')).columnGap).to.equal('13px');
  });
});
