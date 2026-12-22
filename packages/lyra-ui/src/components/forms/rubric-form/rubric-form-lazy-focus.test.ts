import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { tag } from '../../../internal/prefix.js';
import '../../lr-rubric-form.js';
import type { LyraRubricForm } from './rubric-form.class.js';

// Its own page: the category controls must still be unregistered when the transition starts.
it('moves item-transition focus to a category control that registers lazily', async function () {
  oncePerPage(this);
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form .keys=${[{ key: 'notes', type: 'comment' }]}></lr-rubric-form>`);
  expect(customElements.get(tag('select'))).to.equal(undefined);
  el.keys = [{ key: 'tone', type: 'category', options: [{ value: 'calm' }, { value: 'tense' }] }];
  el.itemId = 'next';
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement?.localName === tag('select'), 'the lazily registered select never took focus', { timeout: 5000 });
});
