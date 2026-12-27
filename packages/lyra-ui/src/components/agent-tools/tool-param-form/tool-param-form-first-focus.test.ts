import { expect, fixture, html } from '@open-wc/testing';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-tool-param-form.js';
import type { LyraToolParamForm } from '../../lr-tool-param-form.js';

// Each field element registers once per page, so every case uses its own one.
let releaseNumber!: () => void;
let releaseSelect!: () => void;
const numberGate = new Promise<void>((resolve) => { releaseNumber = resolve; });
const selectGate = new Promise<void>((resolve) => { releaseSelect = resolve; });
defineLazyChildren('tool-param-form', {
  'number-input': () => numberGate.then(() => import('../../lr-number-input.js')),
  select: () => selectGate.then(() => import('../../lr-select.js')),
});

async function formWith(property: object, beforeRender?: 'click' | 'focus'): Promise<{ form: LyraToolParamForm; opener: HTMLButtonElement; other: HTMLButtonElement }> {
  const root = await fixture<HTMLDivElement>(html`<div><button id="opener">Edit</button><button id="other">Other</button></div>`);
  const form = document.createElement('lr-tool-param-form');
  form.schema = { type: 'object', properties: { field: property } } as LyraToolParamForm['schema'];
  if (beforeRender) await focusByKeyboard(root.querySelector<HTMLButtonElement>('#opener')!);
  root.append(form);
  if (beforeRender) form[beforeRender]();
  await twoFrames();
  return { form, opener: root.querySelector('#opener')!, other: root.querySelector('#other')! };
}

it('moves focus into a number field that registers after click() asked for it', async () => {
  const { form, opener } = await formWith({ type: 'integer' });
  const field = form.shadowRoot!.querySelector('lr-number-input')!;
  expect(field.matches(':defined')).to.equal(false);
  await focusByKeyboard(opener);
  opener.addEventListener('click', () => form.click());
  opener.click();
  releaseNumber();
  await form.updateComplete;
  await twoFrames();
  expect(document.activeElement === form).to.equal(true);
  expect(form.shadowRoot!.activeElement === field).to.equal(true);
});

it('leaves focus where the user moved it while the field was loading', async () => {
  const property = { type: 'string', enum: ['a', 'b'] };
  const clicked = await formWith(property, 'click');
  const focused = await formWith(property, 'focus');
  const { form, opener, other } = await formWith(property);
  const field = form.shadowRoot!.querySelector('lr-select')!;
  expect(field.matches(':defined')).to.equal(false);
  await focusByKeyboard(opener);
  form.click();
  await focusByKeyboard(other);
  releaseSelect();
  await Promise.all([form.updateComplete, clicked.form.updateComplete, focused.form.updateComplete]);
  await twoFrames();
  expect(field.matches(':defined')).to.equal(true);
  expect(document.activeElement === other).to.equal(true);
  form.click();
  expect(document.activeElement === form).to.equal(true);
});
