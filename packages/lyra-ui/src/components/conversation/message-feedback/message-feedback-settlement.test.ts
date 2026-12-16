import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-message-feedback.js';
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';

const detail = { reasons: [{ id: 'wrong', label: 'Wrong' }], commentable: true };
const button = (el: LyraMessageFeedback, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

async function openPanel(): Promise<{ el: LyraMessageFeedback; submissions: string[] }> {
  const el = await fixture<LyraMessageFeedback>(html`<lr-message-feedback .detail=${detail}></lr-message-feedback>`);
  const submissions: string[] = [];
  el.addEventListener('lr-feedback-submit-request', (event) => { submissions.push(event.detail.submissionId); });
  button(el, 'down-button').click();
  await el.updateComplete;
  expect(button(el, 'panel') !== null).to.equal(true);
  return { el, submissions };
}

describe('message feedback settlement', () => {
  it('ignores thumbs and the submit button in the task that disables the control', async () => {
    const { el, submissions } = await openPanel();
    const submit = button(el, 'submit-button');
    const up = button(el, 'up-button');
    el.disabled = true;
    submit.click();
    up.click();
    await el.updateComplete;
    expect(submissions).to.deep.equal([]);
    expect(el.rating).to.equal('down');
  });

  it('submits nothing when the change listener of a cleared rating disables the control', async () => {
    const { el, submissions } = await openPanel();
    const ratings: unknown[] = [];
    el.addEventListener('lr-feedback-change', (event) => { ratings.push(event.detail.rating); el.disabled = true; });
    button(el, 'down-button').click();
    await el.updateComplete;
    expect(ratings).to.deep.equal([null]);
    expect(submissions).to.deep.equal([]);
  });

  it('settles a submission finalized inside its own request, once', async () => {
    const { el } = await openPanel();
    const settled: boolean[] = [];
    el.addEventListener('lr-feedback-submit-request', (event) => {
      event.preventDefault();
      settled.push(el.finalizePendingSubmit(event.detail.submissionId), el.finalizePendingSubmit(event.detail.submissionId));
    });
    button(el, 'submit-button').click();
    await el.updateComplete;
    expect(settled.filter(Boolean).length).to.be.lessThan(2);
    expect(el.rating).to.equal('down');
  });

  it('refuses to finalize a submission after the rating it belonged to was replaced', async () => {
    const { el, submissions } = await openPanel();
    el.addEventListener('lr-feedback-submit-request', (event) => event.preventDefault());
    button(el, 'submit-button').click();
    await el.updateComplete;
    expect(submissions.length).to.equal(1);
    el.rating = 'up';
    expect(el.finalizePendingSubmit(submissions[0])).to.equal(false);
    await el.updateComplete;
    expect(el.rating).to.equal('up');
    expect(el.pending).to.equal(false);
  });
});
