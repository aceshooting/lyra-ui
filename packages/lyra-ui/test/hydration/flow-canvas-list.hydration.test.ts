import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

const nodes = [{ id: 'a', data: { label: 'Extract' } }, { id: 'b', data: { label: 'Publish' } }];
const edges = [{ id: 'e', source: 'a', target: 'b' }];

describe('lr-flow-canvas list presentation under SSR', () => {
  // The first case hydrates before the browser has the list code, the second one after it.
  for (const state of ['before', 'after']) {
    it(`serves and adopts the list ${state} its code is loaded`, async function () {
      this.timeout(20_000);
      const template = html`<lr-flow-canvas presentation="list" .nodes=${nodes} .edges=${edges}></lr-flow-canvas>`;
      const served = (await ssrStaticDocument(template)).querySelector('lr-flow-canvas')!.shadowRoot!;
      expect(served.querySelectorAll('[part="list-item"]').length).to.equal(2);
      const canvas = await ssrFixture<HTMLElement>(template);
      expect(canvas.shadowRoot!.querySelectorAll('[part="list"]').length).to.equal(1);
      expect(canvas.shadowRoot!.querySelectorAll('[part="list-item"]').length).to.equal(2);
    });
  }
});
