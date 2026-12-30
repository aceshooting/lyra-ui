import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-message-feedback.js';
import type { LyraMessageFeedback } from '../../lr-message-feedback.js';
import { reasons } from '../../../../test/message-feedback-fixtures.js';

const button = (el: LyraMessageFeedback, part: string): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!;
const up = (el: LyraMessageFeedback): HTMLButtonElement => button(el, 'up-button');
const mount = (): Promise<LyraMessageFeedback> =>
  fixture<LyraMessageFeedback>(html`<lr-message-feedback></lr-message-feedback>`);

it('retires a transaction that its own request listener makes obsolete', async () => {
  for (const withdrawable of [false, true]) {
    const el = await mount();
    el.withdrawable = withdrawable;
    if (withdrawable) el.rating = 'up';
    await el.updateComplete;
    let id = '';
    let changes = 0;
    el.addEventListener('lr-feedback-change', () => { changes += 1; });
    const name = withdrawable ? 'lr-feedback-withdraw-request' : 'lr-feedback-submit-request';
    el.addEventListener(name, (event) => {
      id = (event as CustomEvent<{ submissionId: string }>).detail.submissionId;
      // A second activation inside the request is ignored while this one is dispatching.
      el.pending = false;
      button(el, 'down-button').click();
      el.rating = 'down';
    });
    up(el).click();
    expect(el.pending).to.equal(false);
    expect(el.finalizePendingSubmit(id)).to.equal(false);
    expect(changes).to.equal(withdrawable ? 0 : 1);
  }
});

it('lets a listener settle a withdrawal synchronously', async () => {
  for (const settle of ['finalizePendingSubmit', 'revertPendingSubmit'] as const) {
    const el = await mount();
    el.withdrawable = true;
    el.rating = 'up';
    await el.updateComplete;
    el.addEventListener('lr-feedback-withdraw-request', (event) => {
      event.preventDefault();
      el[settle]((event as CustomEvent<{ submissionId: string }>).detail.submissionId);
    });
    up(el).click();
    expect([el.pending, el.rating]).to.deep.equal([false, settle === 'revertPendingSubmit' ? 'up' : null]);
  }
});

it('withdraws from an open detail panel and ignores activations while disabled', async () => {
  const el = await mount();
  el.detail = { reasons, commentable: true };
  el.detailFor = 'both';
  el.withdrawable = true;
  await el.updateComplete;
  up(el).click();
  await el.updateComplete;
  let withdrawals = 0;
  el.addEventListener('lr-feedback-withdraw-request', () => { withdrawals += 1; });
  up(el).click();
  expect([withdrawals, el.rating]).to.deep.equal([1, null]);
  el.rating = 'up';
  el.disabled = true;
  up(el).dispatchEvent(new MouseEvent('click'));
  expect(withdrawals).to.equal(1);
});

it('drops the queued character announcement once the panel or counter is gone', async () => {
  for (const change of [
    (el: LyraMessageFeedback) => { el.withCount = false; },
    (el: LyraMessageFeedback) => { el.style.display = 'none'; },
  ]) {
    const el = await mount();
    el.detail = { commentable: true };
    el.detailFor = 'both';
    el.withCount = true;
    await el.updateComplete;
    up(el).click();
    await el.updateComplete;
    const area = el.shadowRoot!.querySelector('textarea')!;
    area.value = 'abc';
    area.dispatchEvent(new Event('input'));
    change(el);
    // wait-reason: the count announcement is queued 600 ms out.
    await aTimeout(700);
    expect(el.isConnected).to.equal(true);
  }
});

it('treats a detail record whose reasons have no readable length as having none', async () => {
  const el = await mount();
  el.detail = { commentable: true, reasons: { length: -1 } as never };
  el.detailFor = 'both';
  await el.updateComplete;
  up(el).click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('textarea') !== null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="reason"]')).to.have.lengthOf(0);
});

it('offers toolbar actions that move focus and tab stops, and blurs the focused thumb', async () => {
  const el = await mount();
  const [first, second] = el.getToolbarActions();
  expect([first!.disabled, second!.disabled]).to.deep.equal([false, false]);
  second!.focus();
  expect(el.shadowRoot!.activeElement === button(el, 'down-button')).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  second!.setTabIndex(-1);
  expect(button(el, 'down-button').tabIndex).to.equal(-1);
  second!.releaseTabIndex?.();
  expect(second!.matchesEventPath([button(el, 'down-button')])).to.equal(true);
  expect(first!.matchesEventPath([button(el, 'down-button')])).to.equal(false);
  expect(() => el.blur()).to.not.throw();
  const early = document.createElement('lr-message-feedback') as LyraMessageFeedback;
  const [pending] = early.getToolbarActions();
  expect(pending!.disabled).to.equal(true);
  expect(pending!.matchesEventPath([])).to.equal(false);
});
