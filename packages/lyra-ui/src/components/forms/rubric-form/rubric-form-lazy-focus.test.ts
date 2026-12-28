import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { tag } from '../../../internal/prefix.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraRubricForm } from '../../lr-rubric-form.js';
import { LyraOption } from '../combobox/option.class.js';
import { LyraSelect } from '../select/select.class.js';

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

it('waits for the category control in the rubric’s own registry before moving item focus', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({ 'lr-rubric-form': LyraRubricForm, 'lr-option': LyraOption });
  const el = scope.createElement('lr-rubric-form');
  (await fixture<HTMLElement>(html`<div></div>`)).append(el);
  await el.updateComplete;
  el.keys = [{ key: 'tone', type: 'category', options: [{ value: 'calm' }, { value: 'tense' }] }];
  el.itemId = 'next';
  await el.updateComplete;
  const control = el.shadowRoot!.querySelector('lr-select')!;
  expect(control.matches(':defined')).to.equal(false);
  scope.define('lr-select', LyraSelect);
  await waitUntil(() => el.shadowRoot!.activeElement === control, 'the scoped select takes focus');
});
