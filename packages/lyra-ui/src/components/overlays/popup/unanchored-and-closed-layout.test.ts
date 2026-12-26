import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-popup.js';
import '../../lr-popover.js';
import '../../lr-message-feedback.js';
import type { LyraPopup } from '../../lr-popup.js';
import type { LyraPopover } from '../../lr-popover.js';
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';

describe('unanchored popup/popover and closed message-feedback layout removal', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  it('keeps an unanchored active lr-popup hidden and inert until its anchor resolves', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-popup active anchor="missing-anchor"><button id="inner">Inside</button></lr-popup>
      </div>
    `);
    const popup = wrapper.querySelector<LyraPopup>('lr-popup')!;
    await popup.updateComplete;
    const surface = popup.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

    expect(surface.hidden, 'unanchored popup stays hidden out of layout').to.equal(true);
    expect(surface.inert, 'unanchored popup is inert').to.equal(true);
    expect(getComputedStyle(surface).display).to.equal('none');

    const anchor = document.createElement('button');
    anchor.id = 'late-anchor';
    anchor.textContent = 'Anchor';
    wrapper.append(anchor);
    popup.anchor = 'late-anchor';
    await popup.updateComplete;
    await waitUntil(() => !surface.hidden && surface.hasAttribute('data-active'));
    expect(surface.inert).to.equal(false);
    expect(getComputedStyle(surface).display).to.not.equal('none');

    popup.active = false;
    await popup.updateComplete;
    expect(surface.inert).to.equal(true);
    await waitUntil(() => surface.hidden);
    expect(getComputedStyle(surface).display).to.equal('none');
  });

  it('keeps an unanchored open lr-popover hidden out of layout until anchored', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-popover open for="missing-target"><p>Content</p></lr-popover>
      </div>
    `);
    const popover = wrapper.querySelector<LyraPopover>('lr-popover')!;
    await popover.updateComplete;
    const panel = popover.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    expect(panel.hidden).to.equal(true);
    expect(getComputedStyle(panel).display).to.equal('none');

    const trigger = document.createElement('button');
    trigger.id = 'late-trigger';
    trigger.textContent = 'Trigger';
    wrapper.append(trigger);
    popover.for = 'late-trigger';
    await popover.updateComplete;
    await waitUntil(() => !panel.hidden);
    expect(getComputedStyle(panel).display).to.not.equal('none');

    popover.open = false;
    await popover.updateComplete;
  });

  it('hides the closed lr-message-feedback detail panel out of layout and unhides it when opened', async () => {
    const feedback = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback .detail=${{ reasons: [{ id: 'a', label: 'Incorrect' }], commentable: true }}></lr-message-feedback>
    `);
    await feedback.updateComplete;
    const panel = feedback.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    expect(panel.hidden).to.equal(true);
    expect(getComputedStyle(panel).display).to.equal('none');

    feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
    await feedback.updateComplete;
    expect(panel.hidden).to.equal(false);
    expect(getComputedStyle(panel).display).to.not.equal('none');

    feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!.click();
    await waitUntil(() => panel.hidden);
    expect(getComputedStyle(panel).display).to.equal('none');
  });
});
