import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-source-picker.js';
import type { LyraSourcePicker } from './source-picker.class.js';

const sources = [{ id: 's1', label: 'Doc.pdf' }];

it('registers input, checkbox and empty lazily only when the state renders them', async () => {
  for (const tag of ['lr-input', 'lr-checkbox', 'lr-empty']) {
    expect(Boolean(customElements.get(tag)), `${tag} not registered on import`).to.equal(false);
  }

  const el = await fixture<LyraSourcePicker>(
    html`<lr-source-picker without-search without-select-all .sources=${sources}></lr-source-picker>`
  );
  for (const tag of ['lr-input', 'lr-checkbox', 'lr-empty']) {
    expect(Boolean(customElements.get(tag)), `${tag} still deferred`).to.equal(false);
  }

  el.withoutSearch = false;
  await el.updateComplete;
  const Input = customElements.get('lr-input');
  expect(Boolean(Input && el.shadowRoot!.querySelector('lr-input') instanceof Input)).to.equal(true);
  expect(Boolean(customElements.get('lr-checkbox'))).to.equal(false);
  expect(Boolean(customElements.get('lr-empty'))).to.equal(false);

  el.withoutSelectAll = false;
  await el.updateComplete;
  const Checkbox = customElements.get('lr-checkbox');
  expect(Boolean(Checkbox && el.shadowRoot!.querySelector('lr-checkbox') instanceof Checkbox)).to.equal(true);
  expect(Boolean(customElements.get('lr-empty'))).to.equal(false);

  el.sources = [];
  await el.updateComplete;
  const Empty = customElements.get('lr-empty');
  expect(Boolean(Empty && el.shadowRoot!.querySelector('lr-empty') instanceof Empty)).to.equal(true);
});
