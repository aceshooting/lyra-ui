import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-message-feedback.js';
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';

const thumb = (el: LyraMessageFeedback, direction: 'up' | 'down'): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${direction}-button"]`)!;

describe('lr-message-feedback clearing a rating a change listener rewrites', () => {
  it('sends no clearing request after a listener re-rates the closed control', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback rating="up"></lr-message-feedback>`);
    const requests: (string | null)[] = [];
    el.addEventListener('lr-feedback-submit-request', (event) => requests.push(event.detail.rating));
    el.addEventListener('lr-feedback-change', (event) => {
      if (event.detail.rating === null) el.rating = 'down';
    }, { once: true });

    thumb(el, 'up').click();
    await el.updateComplete;
    expect([el.rating, requests, el.pending]).to.deep.equal(['down', [], false]);
    expect(thumb(el, 'down').getAttribute('aria-pressed')).to.equal('true');
    expect(thumb(el, 'up').getAttribute('aria-pressed')).to.equal('false');
  });

  it('sends no clearing request after a listener disables the control with its detail panel open', async () => {
    const el = await fixture<LyraMessageFeedback>(html`
      <lr-message-feedback .detail=${{ commentable: true }}></lr-message-feedback>
    `);
    const requests: (string | null)[] = [];
    el.addEventListener('lr-feedback-submit-request', (event) => requests.push(event.detail.rating));
    thumb(el, 'down').click();
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    expect(panel.hasAttribute('data-open')).to.equal(true);

    el.addEventListener('lr-feedback-change', () => { el.disabled = true; }, { once: true });
    thumb(el, 'down').click();
    await el.updateComplete;
    expect([el.rating, el.disabled, requests]).to.deep.equal([null, true, []]);
    expect(panel.hasAttribute('data-open')).to.equal(false);
    await expect(el).to.be.accessible();
  });
});
