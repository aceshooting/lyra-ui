import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraLiteChart } from '../../src/components/lr-lite-chart.js';

it('hydrates a category gap and its hidden band label with the same accessible data', async () => {
  const template = html`<lr-lite-chart layout="scroll" with-data-table
    .labels=${['Spring', 'Summer']} .datasets=${[{ label: 'Visits', data: [null, 0] }]}
    .missingCategories=${['Spring']} .categoryBands=${[
      { start: 0, end: 0, label: 'Survey period', labelVisible: false, edge: 'dashed', fill: 'none' },
    ]}></lr-lite-chart>`;
  const server = await ssrStaticDocument(template);
  const chart = await ssrFixture<LyraLiteChart>(template);
  for (const root of [server.querySelector('lr-lite-chart')!.shadowRoot!, chart.shadowRoot!]) {
    expect(root.querySelector('[part="category-gap"]')?.getAttribute('aria-label')).to.include('Survey period');
    expect(root.querySelectorAll('[part="category-band-label"]').length).to.equal(0);
    expect([...root.querySelectorAll('tbody td')].map(cell => cell.textContent)).to.deep.equal(['No data', '0']);
  }
  chart.missingCategories = [];
  await chart.updateComplete;
  expect(chart.shadowRoot!.querySelectorAll('[part="category-gap"]').length).to.equal(0);
});
