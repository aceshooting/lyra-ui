import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraInput } from '../../src/components/lr-input.js';

it('adopts the served field, then adds its digit pad', async () => {
  const host = await ssrFixture<LyraInput>(html`<lr-input keypad label="Tax ID" value="RO1"></lr-input>`);
  const root = host.shadowRoot!;
  const keys = Array.from(root.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]'));
  expect(keys.length).to.equal(11);
  // Engines differ on the caret of a field nobody has focused yet.
  root.querySelector<HTMLInputElement>('[part="input"]')!.setSelectionRange(3, 3);
  keys.find(key => key.textContent === '3')!.click();
  await host.updateComplete;
  expect(host.value).to.equal('RO13');
});

it('adopts a staged pad and a masked value', async () => {
  const host = await ssrFixture<LyraInput>(html`<lr-input keypad keypad-commit="staged" mask="999-999"
    label="Code" value="123456"></lr-input>`);
  const root = host.shadowRoot!;
  expect(root.querySelector<HTMLInputElement>('[part="input"]')!.value).to.equal('123-456');
  expect(root.querySelector('[part="keypad-output"]')!.textContent).to.equal('123-456');
  expect(host.value).to.equal('123456');
});
