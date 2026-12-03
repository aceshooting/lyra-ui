import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraHistogram } from '../../src/components/lr-histogram.js';

function plotRoot(host: Element): ShadowRoot {
  return host.shadowRoot!.querySelector('lr-lite-chart')!.shadowRoot!;
}

it('serves the builtin histogram legend and keeps original dataset indices on its first hydrated toggle', async () => {
  const template = html`<lr-histogram renderer="builtin" bins="2" .samples=${[
    { value: 0, category: 'North' }, { value: 5, category: 'South' }, { value: 10, category: 'North' },
  ]}></lr-histogram>`;
  const server = await ssrStaticDocument(template);
  const buttons = (root: ShadowRoot) => root.querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
  const served = buttons(plotRoot(server.querySelector('lr-histogram')!));
  expect(Array.from(served, button => button.textContent!.trim())).to.deep.equal(['North', 'South']);
  expect(Array.from(served, button => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);

  const histogram = await ssrFixture<LyraHistogram>(template);
  const root = plotRoot(histogram);
  const changed = oneEvent(histogram, 'lr-legend-visibility-change');
  buttons(root)[0]!.click();
  expect((await changed).detail).to.deep.equal({ datasetIndex: 0, visible: false, hiddenDatasets: [0] });
  await waitUntil(() => buttons(root)[0]!.getAttribute('aria-pressed') === 'false');
  expect(histogram.hiddenDatasets).to.deep.equal([0]);
  expect(root.querySelectorAll('[part="bar"][data-dataset-index="0"]').length).to.equal(0);
  expect(root.querySelectorAll('[part="bar"][data-dataset-index="1"]').length).to.equal(2);
});

it('keeps fixed intervals and named series colors from the server table to the first hydrated bar activation', async () => {
  const template = html`<lr-histogram renderer="builtin" bins="1" with-data-table
    .binEdges=${[0, 20, 60, 100]} .categoryColors=${[['North', 'teal'], ['South', 'coral']]}
    .samples=${[{ value: 1, category: 'North' }, { value: 60, category: 'South' }, { value: 100, category: 'South' }]}>
  </lr-histogram>`;
  const server = await ssrStaticDocument(template);
  const served = plotRoot(server.querySelector('lr-histogram')!);
  const counts = Array.from(served.querySelectorAll('tbody tr'), row =>
    Array.from(row.querySelectorAll('td'), cell => cell.textContent!.trim()));
  expect(counts).to.deep.equal([['1', '0'], ['0', '0'], ['0', '2']]);
  const swatches = served.querySelectorAll('[part="legend-swatch"]');
  expect(Array.from(swatches, swatch => server.defaultView!.getComputedStyle(swatch).backgroundColor))
    .to.deep.equal(['rgb(0, 128, 128)', 'rgb(255, 127, 80)']);

  const histogram = await ssrFixture<LyraHistogram>(template);
  const last = plotRoot(histogram).querySelector('[part="bar"][data-dataset-index="1"][data-index="2"]')!;
  expect(getComputedStyle(last).fill).to.equal('rgb(255, 127, 80)');
  const activated = oneEvent(histogram, 'lr-datum-activate');
  last.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect((await activated).detail).to.deep.include({ binRange: [60, 100], upperInclusive: true, value: 2 });
});

it('projects an authored data table through the builtin histogram on the server and after hydration', async () => {
  const template = html`<lr-histogram renderer="builtin" bins="2" data-table-toggle .samples=${[
    { value: 1, category: 'North' }, { value: 3, category: 'South' },
  ]}>
    <table slot="data-table">
      <caption>Exact histogram counts</caption>
      <thead><tr><th scope="col">Count</th></tr></thead>
      <tbody><tr><td>2</td></tr></tbody>
    </table>
  </lr-histogram>`;
  const assignedCaption = (root: ShadowRoot) => root.querySelector<HTMLSlotElement>('slot[name="data-table"]')
    ?.assignedElements({ flatten: true })[0]?.querySelector('caption')?.textContent;
  const server = await ssrStaticDocument(template);
  expect(assignedCaption(plotRoot(server.querySelector('lr-histogram')!))).to.equal('Exact histogram counts');

  const histogram = await ssrFixture<LyraHistogram>(template);
  const root = plotRoot(histogram);
  await waitUntil(() => assignedCaption(root) === 'Exact histogram counts' && root.querySelector('table') === null);
  const toggle = root.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
  expect(toggle.getAttribute('aria-expanded')).to.equal('false');
  toggle.click();
  await waitUntil(() => toggle.getAttribute('aria-expanded') === 'true');
});
