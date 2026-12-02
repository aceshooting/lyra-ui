import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-call-block.js';
import type { LyraToolCallBlock } from '../../lr-tool-call-block.js';

it('registers no details while collapsed and only the JSON viewer for an arguments-only call', async () => {
  const block = await fixture<LyraToolCallBlock>(html`<lr-tool-call-block .args=${{ checked: true }}></lr-tool-call-block>`);
  expect(['lr-json-viewer', 'lr-tool-result-view'].filter((name) => customElements.get(name))).to.deep.equal([]);
  expect(block.shadowRoot!.querySelector('lr-json-viewer') === null).to.be.true;

  block.expanded = true;
  await block.updateComplete;
  expect(block.shadowRoot!.querySelector('lr-json-viewer')?.shadowRoot?.textContent).to.contain('checked');
  expect(customElements.get('lr-tool-result-view') === undefined).to.be.true;
});
