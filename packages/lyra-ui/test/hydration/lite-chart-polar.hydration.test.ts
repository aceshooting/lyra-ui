import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraLiteChart } from '../../src/components/lr-lite-chart.js';

it('hydrates categorical sectors, their table and the center caption before the first slice activation', async () => {
  const template = html`<lr-lite-chart type="doughnut" with-legend with-data-table
    .labels=${['North', 'South']} .datasets=${[{ label: 'Count', data: [3, 1] }]}>
    <span slot="center">4 items</span>
  </lr-lite-chart>`;
  const server = await ssrStaticDocument(template);
  expect(server.querySelector('lr-lite-chart')!.shadowRoot!.querySelectorAll('[part="slice"]').length).to.equal(2);
  const chart = await ssrFixture<LyraLiteChart>(template);
  const root = chart.shadowRoot!;
  expect(root.querySelectorAll('[part="slice"]').length).to.equal(2);
  expect(root.querySelector<HTMLSlotElement>('slot[name="center"]')?.assignedElements()[0]?.textContent).to.equal('4 items');
  expect(root.querySelector('tbody')?.rows.length).to.equal(2);
  const details: unknown[] = [];
  chart.addEventListener('lr-datum-activate', event => details.push((event as CustomEvent).detail));
  root.querySelector('[part="slice"][data-index="1"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(details).to.deep.equal([{ kind: 'slice', datasetIndex: 0, index: 1, label: 'South', value: 1 }]);
});

it('hydrates the points and the reference line of a scatter plot whose code the page has not loaded yet', async () => {
  const template = html`<lr-lite-chart type="scatter" layout="scroll"
    .datasets=${[{ label: 'Load', data: [], points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }]}
    .annotations=${[{ axis: 'y', value: 3, label: 'Limit' }]}></lr-lite-chart>`;
  const server = await ssrStaticDocument(template);
  const chart = await ssrFixture<LyraLiteChart>(template);
  for (const root of [server.querySelector('lr-lite-chart')!.shadowRoot!, chart.shadowRoot!]) {
    expect(root.querySelectorAll('[part="point"]').length).to.equal(2);
    expect(root.querySelectorAll('[part="annotation"]').length).to.equal(1);
  }
});
