import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rubric-form.js';
import type { LyraRubricForm, RubricKey, RubricValue } from './rubric-form.class.js';

const KEYS: RubricKey[] = [
  { key: 'quality', type: 'score', min: 0, max: 100, step: 1 },
  { key: 'notes', type: 'comment' },
];

async function mount(overrides: Partial<LyraRubricForm> = {}): Promise<LyraRubricForm> {
  const el = await fixture<LyraRubricForm>(html`<lr-rubric-form name="review" .keys=${KEYS}></lr-rubric-form>`);
  Object.assign(el, overrides);
  await el.updateComplete;
  return el;
}

it('shows the midpoint for a score the caller could not express as a number', async () => {
  const el = await mount({ value: { quality: 'high' } as unknown as RubricValue });
  const slider = el.shadowRoot!.querySelector<HTMLElement & { value: number }>('lr-slider')!;
  expect(slider.value).to.equal(50);
});

it('treats a null name and custom validity as empty, and an unchanged default as no change', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-rubric-form name="review" .keys=${KEYS}></lr-rubric-form></form>`);
  const el = form.querySelector('lr-rubric-form')!;
  el.name = null as unknown as string;
  await el.updateComplete;
  expect(el.name).to.equal('');
  expect([...new FormData(form).keys()]).to.deep.equal([]);
  el.setCustomValidity('Score it first');
  expect(el.checkValidity()).to.equal(false);
  el.setCustomValidity(null as unknown as string);
  expect(el.checkValidity()).to.equal(true);
  const defaults = { notes: 'Default' } as RubricValue;
  el.defaultValue = defaults;
  await el.updateComplete;
  el.value = { notes: 'Edited' };
  el.defaultValue = defaults;
  form.reset();
  await el.updateComplete;
  expect((el.value as Record<string, unknown>)['notes']).to.equal('Default');
});
