import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

it('serves the marks of a histogram whose nested chart needs its plot parts', async () => {
  const template = html`<lr-histogram-core renderer="builtin" bins="2" .values=${[1, 2, 9]}></lr-histogram-core>`;
  const server = await ssrStaticDocument(template);
  const nested = server.querySelector('lr-histogram-core, lr-histogram')!.shadowRoot!.querySelector('lr-lite-chart')!;
  expect(nested.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(2);
});
