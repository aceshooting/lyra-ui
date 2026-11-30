import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraLiteChart } from '../../src/components/lr-lite-chart.js';

it('hydrates categorical sectors, their table and the center caption before the first slice activation', async () => {
  const chart = await ssrFixture<LyraLiteChart>(html`<lr-lite-chart type="doughnut" with-legend with-data-table
    .labels=${['North', 'South']} .datasets=${[{ label: 'Count', data: [3, 1] }]}>
    <span slot="center">4 items</span>
  </lr-lite-chart>`);
  const root = chart.shadowRoot!;
  expect(root.querySelectorAll('[part="slice"]').length).to.equal(2);
  expect(root.querySelector<HTMLSlotElement>('slot[name="center"]')?.assignedElements()[0]?.textContent).to.equal('4 items');
  expect(root.querySelector('tbody')?.rows.length).to.equal(2);
  const details: unknown[] = [];
  chart.addEventListener('lr-datum-activate', event => details.push((event as CustomEvent).detail));
  root.querySelector('[part="slice"][data-index="1"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(details).to.deep.equal([{ kind: 'slice', datasetIndex: 0, index: 1, label: 'South', value: 1 }]);
});
