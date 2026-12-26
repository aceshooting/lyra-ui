import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraLiteChart } from '../../src/components/lr-lite-chart.js';

it('serves the marks of a histogram whose nested chart needs its plot parts', async () => {
  const template = html`<lr-histogram-core renderer="builtin" bins="2" .values=${[1, 2, 9]}></lr-histogram-core>`;
  const server = await ssrStaticDocument(template);
  const nested = server.querySelector('lr-histogram-core, lr-histogram')!.shadowRoot!.querySelector('lr-lite-chart')!;
  expect(nested.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(2);
});

it('serves the marks of prepared data and keeps them through hydration', async () => {
  const values = [{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 2 }];
  const { prepareLyraSeriesData } = await import('../../src/utilities/data-preparation.js');
  const preparedData = await prepareLyraSeriesData([{ id: 'samples', label: 'Samples', input: {
    count: values.length, revision: 'r', read: (start: number, count: number) => values.slice(start, start + count),
  } }]);
  const template = html`<lr-lite-chart type="line" .preparedData=${preparedData}></lr-lite-chart>`;
  const server = await ssrStaticDocument(template);
  const marks = (root: ShadowRoot): number => root.querySelectorAll('svg path, svg polyline, svg circle').length;
  const served = marks(server.querySelector('lr-lite-chart')!.shadowRoot!);
  expect(served).to.be.greaterThan(0);
  const chart = await ssrFixture<LyraLiteChart>(template);
  await chart.updateComplete;
  expect(marks(chart.shadowRoot!)).to.equal(served);
});
