import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-result-view.js';
import type { LyraToolResultView } from '../../lr-tool-result-view.js';

it('keeps unused fallback registrations out of the default text and custom render routes', async () => {
  const custom = await fixture<LyraToolResultView>(html`<lr-tool-result-view
    tool-name="custom"
    .registry=${new Map([['custom', { render: () => html`<span>Custom</span>` }]])}
  ></lr-tool-result-view>`);
  const plain = await fixture<LyraToolResultView>(html`<lr-tool-result-view
    fallback="text"
    .result=${'Simple text'}
  ></lr-tool-result-view>`);
  expect(custom.shadowRoot!.textContent).to.contain('Custom');
  expect(plain.shadowRoot!.querySelector('pre')?.textContent).to.equal('Simple text');
  expect(['lr-json-viewer', 'lr-copy-button', 'lr-skeleton'].filter((name) => customElements.get(name))).to.deep.equal([]);

  plain.copyable = true;
  await plain.updateComplete;
  expect(plain.shadowRoot!.querySelector('lr-copy-button')?.value).to.equal('Simple text');
  expect(plain.shadowRoot!.querySelector('lr-copy-button')?.shadowRoot?.childElementCount).to.be.greaterThan(0);

  plain.fallback = 'json';
  await plain.updateComplete;
  expect(plain.shadowRoot!.querySelector('lr-json-viewer')?.shadowRoot?.childElementCount).to.be.greaterThan(0);
  expect(customElements.get('lr-skeleton') === undefined).to.be.true;
});
