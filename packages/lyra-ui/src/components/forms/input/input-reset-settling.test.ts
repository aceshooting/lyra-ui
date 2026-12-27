import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-input.js';
import type { LyraInput } from '../../lr-input.js';

it('ends an edit when a settled listener resets the form to the same value', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-input name="n" label="Name" value="A" debounce="5000"></lr-input></form>`);
  const el = form.querySelector<LyraInput>('lr-input')!;
  const input = el.shadowRoot!.querySelector('input')!;
  const seen: string[] = [];
  for (const type of ['lr-change-request', 'lr-change', 'change']) el.addEventListener(type, () => seen.push(type));
  el.addEventListener('lr-input-settled', () => form.reset());
  for (const text of ['B', 'A']) {
    input.value = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  }
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(seen).to.deep.equal([]);
  // Still pristine: the live value follows a new default.
  el.defaultValue = 'C';
  expect(el.value).to.equal('C');
});
