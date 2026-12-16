import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-model-select.js';
import { LyraModelSelect } from './model-select.class.js';

class HostSelect extends LyraModelSelect {
  announceValue(): void { this.catalogEditing.emitValueEvents(); }
}
customElements.define('model-select-host-probe', HostSelect);

describe('lr-model-select extension and validity', () => {
  it('lets a subclass announce the current value with native events around the component event', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const select = new HostSelect();
    select.value = 'small';
    wrapper.append(select);
    await select.updateComplete;
    const seen: string[] = [];
    for (const type of ['input', 'lr-input', 'change']) wrapper.addEventListener(type, (event) => {
      seen.push(type === 'lr-input' ? `${type}:${(event as CustomEvent<{ value: string }>).detail.value}` : type);
    });
    select.announceValue();
    expect(seen).to.deep.equal(['input', 'lr-input:small', 'change']);
  });

  it('clears a server-side error when the message is null', async () => {
    const el = await fixture<LyraModelSelect>(html`<lr-model-select></lr-model-select>`);
    el.setCustomValidity('Rejected by the server');
    expect(el.validationMessage).to.equal('Rejected by the server');
    (el.setCustomValidity as (message: string | null) => void).call(el, null);
    expect(el.validity.customError).to.equal(false);
  });
});
