import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraChart } from '../../src/components/lr-chart.js';

it('captures a connected hydrated chart before its hidden plot first receives layout', async function () {
  this.timeout(20_000); // The first case also loads the component graph.
  const chart = await ssrFixture<LyraChart>(html`<lr-chart style="display:none"
    .labels=${['A', 'B']} .datasets=${[{ label: 'Value', data: [2, 5] }]}></lr-chart>`);
  const image = new Image();
  image.src = await chart.snapshotPng({ width: 160, height: 90 });
  await image.decode();
  expect([image.naturalWidth, image.naturalHeight]).to.deep.equal([160, 90]);
  expect(chart.chart === undefined).to.equal(true);
  expect(getComputedStyle(chart).display).to.equal('none');
});
