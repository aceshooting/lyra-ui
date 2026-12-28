import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { tag } from '../../../internal/prefix.js';
import '../../lr-rubric-form.js';
import type { LyraRubricForm } from './rubric-form.class.js';

// Its own page: the category control must still be unregistered when the transition starts.
it('drops a pending item-transition focus once the rubric is moved before the control registers', async function () {
  oncePerPage(this);
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-rubric-form
    .keys=${[{ key: 'notes', type: 'comment' }]}></lr-rubric-form><section></section></div>`);
  const el = wrapper.querySelector<LyraRubricForm>('lr-rubric-form')!;
  await el.updateComplete;
  expect(customElements.get(tag('select'))).to.equal(undefined);
  el.keys = [{ key: 'tone', type: 'category', options: [{ value: 'calm' }, { value: 'tense' }] }];
  el.itemId = 'next';
  // Let the item-transition update run and queue its wait for the lazy control's definition.
  for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
  expect(customElements.get(tag('select'))).to.equal(undefined);
  const pending = el as unknown as { pendingControlFocus?: () => void };
  expect(typeof pending.pendingControlFocus).to.equal('function');
  wrapper.querySelector('section')!.append(el);
  expect(typeof pending.pendingControlFocus).to.equal('undefined');
  await waitUntil(() => customElements.get(tag('select')) !== undefined, 'the lazy select never registered', { timeout: 5000 });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});
