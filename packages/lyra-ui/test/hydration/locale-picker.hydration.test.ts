import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

it('keeps the language name through hydration when the browser lacks a display name', async () => {
  const template = () => html`<lr-locale-picker value="ga" without-flags></lr-locale-picker>`;
  const label = (picker: Element) => picker.shadowRoot!.querySelector('[part="trigger-label"]')!.textContent!.trim();
  const served = await ssrStaticDocument(template());
  expect(label(served.body.querySelector('lr-locale-picker')!)).to.equal('Gaeilge');
  const original = Intl.DisplayNames.prototype.of;
  Intl.DisplayNames.prototype.of = tag => tag;
  try {
    const picker = await ssrFixture(template());
    expect(label(picker)).to.equal('Gaeilge');
  } finally { Intl.DisplayNames.prototype.of = original; }
});
