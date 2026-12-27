import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { TemplateResult } from 'lit';

type Radio = HTMLElement & { checked: boolean; value: string };

const radios = html`<lr-radio value="">Empty</lr-radio><lr-radio checked value="other">Other</lr-radio><lr-radio value="gold">Gold</lr-radio>`;

for (const [name, template, expected] of [
  ['an empty value attribute', html`<form><lr-radio-group label="Plan" name="f" value="">${radios}</lr-radio-group></form>`, ['']],
  ['an empty value property', html`<form><lr-radio-group label="Plan" name="f" .value=${''}>${radios}</lr-radio-group></form>`, ['']],
  ['a value attribute', html`<form><lr-radio-group label="Plan" name="f" value="gold">${radios}</lr-radio-group></form>`, ['gold']],
  ['no value', html`<form><lr-radio-group label="Plan" name="f">${radios}</lr-radio-group></form>`, ['other']],
] as [string, TemplateResult, string[]][]) {
  it(`lr-radio-group with ${name} keeps the served selection beside a checked radio`, async () => {
    const served = await ssrStaticDocument(template);
    const shown = [...served.querySelectorAll('lr-radio')]
      .filter((radio) => radio.shadowRoot!.querySelector('[role="radio"]')!.getAttribute('aria-checked') === 'true')
      .map((radio) => radio.getAttribute('value'));
    expect(shown, 'served').to.deep.equal(expected);
    const form = await ssrFixture<HTMLFormElement>(template);
    expect([...form.querySelectorAll<Radio>('lr-radio')].filter((radio) => radio.checked).map((radio) => radio.value)).to.deep.equal(expected);
    expect(new FormData(form).getAll('f')).to.deep.equal(expected);
  });
}
