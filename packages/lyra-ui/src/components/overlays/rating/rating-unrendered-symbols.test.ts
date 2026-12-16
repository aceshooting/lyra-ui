import { expect, fixture, html } from '@open-wc/testing';
import type { LyraRating } from '../../lr-rating.js';
import '../../lr-rating.js';

it('commits the whole symbol activated while the rating has no layout', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating precision="0.5" style="display: none"></lr-rating>`);
  const values: number[] = [];
  el.addEventListener('lr-change', () => { values.push(el.value); });
  el.shadowRoot!.querySelector('[data-value="3"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(values).to.deep.equal([3]);
});

it('clears a custom error for a nullish message', async () => {
  const el = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
  for (const message of [null, undefined] as unknown as string[]) {
    el.setCustomValidity('Pick a score');
    expect([el.validity.customError, el.checkValidity()]).to.deep.equal([true, false]);
    el.setCustomValidity(message);
    expect([el.validity.customError, el.checkValidity(), el.validationMessage]).to.deep.equal([false, true, '']);
  }
});
