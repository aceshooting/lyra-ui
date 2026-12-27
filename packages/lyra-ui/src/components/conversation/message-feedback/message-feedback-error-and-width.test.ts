import { expect, fixture, html, oneEvent, waitUntil, nextFrame } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-message-actions.js';
import '../../lr-message-feedback.js';
import type { LyraMessageActions } from '../../lr-message-actions.js';
import type { LyraMessageFeedback } from './message-feedback.class.js';

const detail = { reasons: [{ id: 'wrong', label: 'The answer is wrong' }], commentable: true };
const partOf = <T extends HTMLElement = HTMLElement>(el: Element, name: string): T => el.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
const widthOf = (el: Element) => el.getBoundingClientRect().width;

describe('lr-message-feedback closed width', () => {
  for (const [motion, dir] of [['no-preference', 'ltr'], ['reduce', 'rtl']] as const) {
    it(`takes no inline space while closed and returns to that after closing (${motion}, ${dir})`, async () => {
      await setReducedMotion(motion);
      try {
        const box = await fixture<HTMLElement>(html`<div dir=${dir} style="inline-size:320px">
          <lr-message-actions .controls=${['feedback', 'copy']} .feedbackDetail=${detail} copy-text="Text"></lr-message-actions></div>`);
        const actions = box.querySelector<LyraMessageActions>('lr-message-actions')!;
        const feedback = partOf<LyraMessageFeedback>(actions, 'feedback');
        await feedback.updateComplete;
        const thumbs = () => partOf(feedback, 'down-button').getBoundingClientRect();
        const copy = () => partOf(actions, 'copy-button').getBoundingClientRect();
        const closed = widthOf(feedback);
        expect(getComputedStyle(partOf(feedback, 'panel')).transitionProperty).to.contain(motion === 'reduce' ? '' : 'inline-size');
        expect(closed).to.be.below(120);
        expect(Math.abs(copy().top + copy().height / 2 - thumbs().top - thumbs().height / 2)).to.be.below(2);

        partOf(feedback, 'down-button').click();
        await feedback.updateComplete;
        expect(widthOf(feedback)).to.be.within(150, 320);
        await waitUntil(() => partOf(feedback, 'comment').getBoundingClientRect().height > 20, 'the panel opened');
        await waitUntil(() => partOf(feedback, 'panel').getBoundingClientRect().height > 100, 'the panel is open');
        expect(Math.abs(widthOf(partOf(feedback, 'panel')) - widthOf(feedback))).to.be.below(1);
        partOf(feedback, 'down-button').click();
        await waitUntil(() => Math.abs(widthOf(feedback) - closed) < 1, 'the closed panel gave its width back');
      } finally {
        await setReducedMotion('no-preference');
      }
    });
  }
});

describe('lr-message-feedback error', () => {
  const said = (text: string) => sinkTexts('assertive').filter(entry => entry === text).length;

  it('announces the error of a failed submission and lets the submit button refer to it', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .detail=${detail}></lr-message-feedback>`);
    partOf(el, 'down-button').click();
    await el.updateComplete;
    el.addEventListener('lr-feedback-submit-request', event => event.preventDefault());
    const request = oneEvent(el, 'lr-feedback-submit-request');
    partOf(el, 'submit-button').focus();
    partOf(el, 'submit-button').click();
    const { submissionId } = (await request).detail;
    await el.updateComplete;
    el.revertPendingSubmit(submissionId);
    el.errorText = 'The feedback was not saved';
    await el.updateComplete;
    await waitUntil(() => said('The feedback was not saved') === 1, 'the error is announced');
    await waitUntil(() => el.shadowRoot!.activeElement === partOf(el, 'submit-button'), 'focus returned to the submit button');
    expect(partOf(el, 'submit-button').getAttribute('aria-describedby')).to.equal(partOf(el, 'error').id);
    expect(partOf(el, 'comment').getAttribute('aria-invalid')).to.equal('false');
    await expect(el).to.be.accessible();

    el.requestUpdate();
    await el.updateComplete;
    el.errorText = null;
    await el.updateComplete;
    expect(partOf(el, 'submit-button').hasAttribute('aria-describedby')).to.equal(false);
    expect(said('The feedback was not saved')).to.equal(1);
    el.errorText = 'Still offline';
    await waitUntil(() => said('Still offline') === 1, 'a new error is announced');
  });

  it('announces a forwarded error once for each change, also after a reconnect', async () => {
    const outer = await fixture<HTMLElement>(html`<div></div>`);
    outer.attachShadow({ mode: 'open' }).innerHTML = '<lr-message-feedback><slot slot="error"></slot></lr-message-feedback>';
    const el = outer.shadowRoot!.firstElementChild as LyraMessageFeedback;
    await el.updateComplete;
    outer.textContent = 'Forwarded one';
    await waitUntil(() => said('Forwarded one') === 1, 'the first text is announced');
    outer.firstChild!.nodeValue = 'Forwarded two';
    await waitUntil(() => said('Forwarded two') === 1, 'the changed text is announced');
    await nextFrame();
    expect([said('Forwarded one'), said('Forwarded two')]).to.deep.equal([1, 1]);
    el.remove();
    outer.shadowRoot!.append(el);
    await el.updateComplete;
    outer.firstChild!.nodeValue = 'Forwarded three';
    await waitUntil(() => said('Forwarded three') === 1, 'a change after the reconnect is announced');
    await nextFrame();
    expect(said('Forwarded three')).to.equal(1);
  });

  it('announces a slotted error that arrives later, and none that was there from the start', async () => {
    const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback error-text="Present at mount"></lr-message-feedback>`);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    const error = document.createElement('span');
    error.slot = 'error';
    error.textContent = 'Slotted failure';
    el.append(error);
    await waitUntil(() => said('Slotted failure') === 1, 'the slotted error is announced');
    expect(said('Present at mount')).to.equal(0);
  });
});
