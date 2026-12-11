import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-message-feedback.js';
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';

describe('pending feedback settlement focus', () => {
  for (const settle of ['finalizePendingSubmit', 'revertPendingSubmit'] as const) {
    for (const timing of ['before', 'after'] as const) {
      it(`preserves outside focus moved ${timing} ${settle}`, async () => {
        const wrapper = await fixture<HTMLDivElement>(html`<div>
          <lr-message-feedback .detail=${{ commentable: true }}></lr-message-feedback>
          <button id="outside">Other work</button>
        </div>`);
        const feedback = wrapper.querySelector<LyraMessageFeedback>('lr-message-feedback')!;
        const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
        let submissionId = '';
        feedback.addEventListener('lr-feedback-submit-request', (event) => {
          event.preventDefault();
          submissionId = (event as CustomEvent<{ submissionId: string }>).detail.submissionId;
        });
        feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
        await feedback.updateComplete;
        const submit = feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
        submit.focus();
        submit.click();
        await feedback.updateComplete;
        expect(feedback.pending).to.be.true;
        if (timing === 'before') outside.focus();
        expect(feedback[settle](submissionId)).to.be.true;
        if (timing === 'after') outside.focus();
        await feedback.updateComplete;
        await Promise.resolve();
        expect(feedback.pending).to.be.false;
        expect(document.activeElement === outside).to.be.true;
        expect(feedback.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute('data-open')).to.equal(settle === 'revertPendingSubmit');
      });
    }
  }
});

it('paints the thumbs from the shared icon-button tokens', async () => {
  const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback style="--lr-icon-button-radius: 7px; --lr-icon-button-color: rgb(1, 2, 3); --lr-icon-button-bg: rgb(4, 5, 6)"></lr-message-feedback>`);
  const up = el.shadowRoot!.querySelector<HTMLElement>('[part="up-button"]')!;
  const style = getComputedStyle(up);
  expect([style.borderTopLeftRadius, style.color, style.backgroundColor]).to.deep.equal(['7px', 'rgb(1, 2, 3)', 'rgb(4, 5, 6)']);
});

for (const withDetail of [false, true]) {
  it(`honors a host correction when clearing a rating ${withDetail ? 'with an open detail panel' : 'without a detail panel'}`, async () => {
    const feedback = await fixture<LyraMessageFeedback>(html`<lr-message-feedback
      .detail=${withDetail ? { commentable: true } : undefined}></lr-message-feedback>`);
    const thumb = feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!;
    thumb.click();
    await feedback.updateComplete;
    expect(feedback.rating).to.equal('down');
    expect(feedback.shadowRoot!.querySelector('[part="panel"]')?.hasAttribute('data-open') ?? false).to.equal(withDetail);

    let requests = 0;
    feedback.addEventListener('lr-feedback-submit-request', () => { requests++; });
    feedback.addEventListener('lr-feedback-change', () => { feedback.rating = 'up'; }, { once: true });
    thumb.click();
    await feedback.updateComplete;
    expect(requests).to.equal(0);
    expect(feedback.rating).to.equal('up');
    expect(feedback.pending).to.equal(false);
    expect(feedback.shadowRoot!.querySelector('[part="up-button"]')?.getAttribute('aria-pressed')).to.equal('true');
  });
}
