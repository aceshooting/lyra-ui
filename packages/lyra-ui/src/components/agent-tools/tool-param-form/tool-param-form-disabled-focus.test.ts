import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-param-form.js';
import type { FlatToolParamSchema, LyraToolParamForm } from '../../lr-tool-param-form.js';

const schema = { type: 'object', properties: {
  tags: { type: 'array', items: { type: 'string' } }, city: { type: 'string' },
} } as unknown as FlatToolParamSchema;
const mount = () => fixture<LyraToolParamForm>(html`<lr-tool-param-form .schema=${schema}></lr-tool-param-form>`);

describe('lr-tool-param-form without an enabled control', () => {
  it('takes no focus while disabled and focuses its first control once enabled', async () => {
    const el = await mount();
    el.disabled = true;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(false);
  });

  it('adds a row without focusing it when the form is disabled in the same update', async () => {
    const el = await mount();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="array-add"]')!.click();
    el.disabled = true;
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="array-item"]').length).to.equal(1);
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('clears a custom error when the message is null', async () => {
    const el = await mount();
    el.setCustomValidity('Rejected by the server');
    expect(el.checkValidity()).to.equal(false);
    el.setCustomValidity(null as unknown as string);
    expect(el.checkValidity()).to.equal(true);
  });
});
