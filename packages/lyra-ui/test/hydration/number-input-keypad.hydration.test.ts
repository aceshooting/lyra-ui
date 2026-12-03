import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraNumberInput } from '../../src/components/lr-number-input.js';

it('hydrates the numeric keypad and applies its first edit to the field', async () => {
  const host = await ssrFixture<LyraNumberInput>(html`<lr-number-input keypad without-steppers
    label="Amount" locale="en" value="8" fraction-digits="0"></lr-number-input>`);
  const root = host.shadowRoot!;
  const keys = Array.from(root.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]'));
  expect(root.querySelector('output')!.textContent).to.equal('8');
  expect(keys.some(key => key.textContent === '.')).to.equal(false);
  keys.find(key => key.textContent === '3')!.click();
  await host.updateComplete;
  expect(host.value).to.equal('3');
  expect(root.querySelector('output')!.textContent).to.equal('3');
});
