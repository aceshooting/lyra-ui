import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraDataView } from '../../src/components/lr-data-view.js';

it('serves the table shell and switches the hydrated dataset to a chart', async function () {
  this.timeout(20_000); // The first case also loads the component graph.
  const template = html`<lr-data-view without-export label="Quarterly totals" .columns=${[{ id: 'region' }, { id: 'total' }]}
    .rows=${[{ region: 'North', total: 3 }]}></lr-data-view>`;
  const server = await ssrStaticDocument(template);
  const served = server.querySelector('lr-data-view')!.shadowRoot!;
  expect(served.querySelector('[part="table"]')?.localName).to.equal('lr-table');
  const el = await ssrFixture<LyraDataView>(template);
  el.view = 'bar';
  await el.updateComplete;
  expect(el.activeView).to.equal('bar');
  expect(el.shadowRoot!.querySelector('[part="chart"]')?.getAttribute('aria-label')).to.equal('Quarterly totals — Bar chart');
});

it('hydrates the default data view shell with its server-rendered export button', async () => {
  const template = html`<lr-data-view label="Quarterly totals" .columns=${[{ id: 'region' }, { id: 'total' }]}
    .rows=${[{ region: 'North', total: 3 }]}></lr-data-view>`;
  const server = await ssrStaticDocument(template);
  const served = server.querySelector('lr-data-view')!.shadowRoot!;
  expect(served.querySelector('[part="table"]')?.localName).to.equal('lr-table');
  const exportHost = served.querySelector('lr-export-button');
  expect(exportHost?.localName).to.equal('lr-export-button');
  expect(exportHost?.shadowRoot !== null).to.equal(true);
  expect(exportHost?.shadowRoot?.querySelector('button[part="trigger"]') !== null).to.equal(true);

  const el = await ssrFixture<LyraDataView>(template);
  const hydratedExport = el.shadowRoot!.querySelector('lr-export-button');
  expect(hydratedExport?.shadowRoot?.querySelector('button[part="trigger"]') !== null).to.equal(true);
});

it('serves a fitted chart host for an initially selected bar view', async () => {
  const server = await ssrStaticDocument(html`<lr-data-view without-export view="bar" label="Quarterly totals"
    .columns=${[{ id: 'region' }, { id: 'total' }]}
    .rows=${[{ region: 'North', total: 3 }]}></lr-data-view>`);
  const chart = server.querySelector('lr-data-view')!.shadowRoot!.querySelector('[part="chart"]');
  expect(chart?.localName).to.equal('lr-lite-chart');
  expect(chart?.shadowRoot !== null).to.equal(true);
});
