import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraTileMap } from '../../src/components/lr-tile-map.js';

it('hydrates the ranked values and region tiles from the same data', async () => {
  const template = html`<lr-tile-map lang="en" label="Orders" with-data-table
    .regions=${[{ code: 'FR', value: 12 }, { code: 'DE', value: 25 }]}>
  </lr-tile-map>`;
  const server = await ssrStaticDocument(template, { serverLocale: 'en' });
  const hydrated = await ssrFixture<LyraTileMap>(template, { serverLocale: 'en' });
  for (const root of [server.querySelector('lr-tile-map')!.shadowRoot!, hydrated.shadowRoot!]) {
    expect(root.querySelector('tbody th')!.textContent).to.equal('Germany');
    expect(root.querySelectorAll('svg [data-valued]').length).to.equal(2);
    expect(root.querySelector('[data-code="DE"]')!.parentElement!.getAttribute('aria-label')).to.include('Germany');
  }
  const cell = hydrated.shadowRoot!.querySelector('[data-code="DE"]')!.parentElement!;
  expect(cell.querySelector('title')!.textContent).to.equal(cell.getAttribute('aria-label'));
});
