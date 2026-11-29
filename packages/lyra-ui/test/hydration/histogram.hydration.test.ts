import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraHistogram } from '../../src/components/lr-histogram.js';

it('serves the builtin histogram legend and keeps original dataset indices on its first hydrated toggle', async () => {
  const template = html`<lr-histogram renderer="builtin" bins="2" .samples=${[
    { value: 0, category: 'North' }, { value: 5, category: 'South' }, { value: 10, category: 'North' },
  ]}></lr-histogram>`;
  const server = await ssrStaticDocument(template);
  const plotRoot = (host: Element) => host.shadowRoot!.querySelector('lr-lite-chart')!.shadowRoot!;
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
