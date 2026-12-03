import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraHeatmap } from '../../src/components/lr-heatmap.js';

it('hydrates the matrix scrollport and positions the axis buttons after the first canvas draw', async () => {
  const template = html`<lr-heatmap multiple fit-to-width axis-selection="both" col-label-height="16"
    style="position:fixed;inset-block-start:0;inline-size:200px;--lr-icon-button-size-scope:32px"
    .data=${{ kind: 'matrix', rowLabels: ['One'], colLabels: ['West', 'East'], values: [[1, 2]] }}></lr-heatmap>`;
  const server = await ssrStaticDocument(template);
  expect(server.querySelector('lr-heatmap')!.shadowRoot!.querySelector('[part="grid"] [part="canvas"]') !== null).to.equal(true);
  const chart = await ssrFixture<LyraHeatmap>(template);
  await waitUntil(() => chart.shadowRoot!.querySelectorAll('[data-axis="col"]').length === 2);
  const header = chart.shadowRoot!.querySelector<HTMLButtonElement>('[data-axis="col"]')!;
  expect(header.getAttribute('aria-label')).to.equal('West');
  expect(header.getBoundingClientRect().height).to.equal(chart.matrixGeometry?.padTop);
});

it('hydrates a calendar before measuring its fitted week window', async () => {
  const template = html`<lr-heatmap accessible-cells fit-to-width fit-calendar-window
    min-cell-size="28" style="position:fixed;inset-block-start:0;inline-size:88px;--lr-icon-button-size:28px"
    .data=${{
      kind: 'calendar',
      days: [{ date: '2026-01-04', value: 1 }, { date: '2026-01-25', value: 2 }],
    }}></lr-heatmap>`;
  const server = await ssrStaticDocument(template);
  expect(server.querySelector('lr-heatmap')!.shadowRoot!.querySelector('[role="grid"]')?.getAttribute('aria-colcount')).to.equal('4');
  const chart = await ssrFixture<LyraHeatmap>(template);
  await waitUntil(() => chart.calendarGeometry?.weekCount === 2);
  expect(chart.calendarGeometry?.visibleStart).to.equal('2026-01-18');
  expect(chart.shadowRoot!.querySelector('[role="grid"]')?.getAttribute('aria-colcount')).to.equal('2');
});
