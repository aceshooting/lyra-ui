import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraCombobox } from '../../src/components/lr-combobox.js';

it('serves and hydrates the placeholder for an unmatched empty single selection', async () => {
  const template = html`<lr-combobox required placeholder="Choose" with-unknown-option .value=${''}></lr-combobox>`;
  const server = await ssrStaticDocument(template);
  const root = server.querySelector('lr-combobox')!.shadowRoot!;
  expect(root.querySelector('input')?.placeholder).to.equal('Choose');
  const el = await ssrFixture<LyraCombobox>(template);
  expect(el.input!.placeholder).to.equal('Choose');
  expect(el.validity.valueMissing).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="unknown-value"]').length).to.equal(0);
});
