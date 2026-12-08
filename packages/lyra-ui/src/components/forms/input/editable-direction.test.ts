import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-textarea.js';
import '../../lr-token-input.js';
import '../../lr-combobox.js';
import '../../lr-emoji-picker.js';
import '../../lr-locale-picker.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraTextarea } from '../../lr-textarea.js';

for (const [name, template, selector] of [
  ['textarea', html`<lr-textarea dir="auto"></lr-textarea>`, 'textarea'],
  ['token draft', html`<lr-token-input dir="auto" .value=${['Latin']}></lr-token-input>`, '[part="input"]'],
  ['combobox', html`<lr-combobox dir="auto"></lr-combobox>`, '[part="combobox-input"]'],
  ['emoji search', html`<lr-emoji-picker dir="auto"></lr-emoji-picker>`, '[part="search"]'],
  ['locale search', html`<lr-locale-picker dir="auto" searchable open without-flags .locales=${['en', 'fr']}></lr-locale-picker>`, '[part="search-input"]'],
] as const) {
  it(`resolves ${name} from the editable text while preserving the surrounding direction`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div dir="ltr">${template}</div>`);
    const host = wrapper.firstElementChild as LyraElement;
    const field = host.shadowRoot!.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    const direction = (element: Element) => getComputedStyle(element).direction;
    expect(field.hasAttribute('dir')).to.equal(false);
    for (const [text, expected] of [['123 مرحبا', 'rtl'], ['123 hello', 'ltr']]) {
      field.value = text!;
      field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await host.updateComplete;
      expect(field.dir).to.equal('auto');
      expect(direction(field)).to.equal(expected);
      expect(direction(field.parentElement!)).to.equal('ltr');
    }
    host.dir = 'RTL';
    expect(direction(field)).to.equal('rtl');
    host.dir = 'ltr';
    field.value = 'مرحبا';
    field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await host.updateComplete;
    expect(direction(field)).to.equal('ltr');
    host.removeAttribute('dir');
    wrapper.dir = 'rtl';
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await host.updateComplete;
    expect(field.hasAttribute('dir')).to.equal(false);
    expect(direction(field)).to.equal('rtl');
  });
}

it('recomputes textarea direction for programmatic value changes', async () => {
  const host = await fixture<LyraTextarea>(html`<lr-textarea dir="auto" value="مرحبا"></lr-textarea>`);
  const field = host.shadowRoot!.querySelector('textarea')!;
  expect(getComputedStyle(field).direction).to.equal('rtl');
  host.value = 'Hello';
  await host.updateComplete;
  expect(getComputedStyle(field).direction).to.equal('ltr');
});

it('resolves token renaming independently from the new-token draft', async () => {
  const host = await fixture<LyraElement>(html`<lr-token-input dir="auto" editable .value=${['مرحبا']}></lr-token-input>`);
  const root = host.shadowRoot!;
  root.querySelector<HTMLElement>('[part~="token-label"]')!.click();
  await host.updateComplete;
  const field = root.querySelector<HTMLInputElement>('[part="token-editor"]')!;
  expect(field.dir).to.equal('auto');
  expect(getComputedStyle(field).direction).to.equal('rtl');
  expect(root.querySelector('[part="input"]')!.hasAttribute('dir')).to.equal(false);
  field.value = 'New';
  field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await host.updateComplete;
  expect(getComputedStyle(field).direction).to.equal('ltr');
});

it('aligns Latin text to the inline-start edge under an inherited RTL ancestor while honoring explicit dir="auto"', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="inline-size: 320px">
      <lr-combobox label="Fruit" value="apple" clearable>
        <lr-option value="apple">Apple</lr-option>
      </lr-combobox>
      <lr-combobox dir="auto" label="Auto" value="apple">
        <lr-option value="apple">Apple</lr-option>
      </lr-combobox>
    </div>
  `);
  const [inherited, autoHost] = [...wrapper.querySelectorAll<LyraElement>('lr-combobox')];
  await Promise.all([inherited!.updateComplete, autoHost!.updateComplete]);
  const inheritedInput = inherited!.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  const autoInput = autoHost!.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
  expect(getComputedStyle(inheritedInput).direction).to.equal('ltr');
  expect(getComputedStyle(inheritedInput).textAlign).to.equal('right');
  expect(getComputedStyle(autoInput).direction).to.equal('ltr');
  expect(getComputedStyle(autoInput).textAlign).to.equal('start');
});
