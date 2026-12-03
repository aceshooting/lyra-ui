import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import type { LyraChart } from './chart.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import '../../lr-line-chart.js';
import '../../lr-lite-chart.js';

const prepared: LyraPreparedSeriesData = {
  kind: 'series',
  revision: 'partial-observations',
  getPoint: ({ sourceIndex }) => sourceIndex === 1 ? { x: 1, y: 1 } : null,
  series: [
    {
      id: 'signal',
      label: 'Signal',
      counts: { sourceCount: 4, validCount: 3, invalidCount: 1 },
      xDomain: { min: 0, max: 3 },
      yDomain: { min: 1, max: 7 },
      samples: [{ x: 0, y: 2, sourceIndex: 0, breakBefore: true },
        { x: 3, y: 7, sourceIndex: 3, breakBefore: true }],
    },
    {
      id: 'empty',
      label: 'Offline sensor',
      counts: { sourceCount: 3, validCount: 0, invalidCount: 3 },
      xDomain: null,
      yDomain: null,
      samples: [],
    },
  ],
};

const strings = {
  chartPreparedSummary: 'Valid {validCount}; invalid {invalidCount}; displayed {displayedCount}',
  chartSummary: '{label}: {min} to {max}; {trend}',
  chartTrendIncreasing: 'increasing',
};

for (const renderer of ['canvas', 'svg']) {
  it(`keeps full-source summary domains through exact-point reveal on the ${renderer} chart`, async () => {
    const host = await fixture<HTMLDivElement>(renderer === 'canvas'
      ? html`<div><lr-line-chart without-animation .preparedData=${prepared} .strings=${strings}></lr-line-chart></div>`
      : html`<div><lr-lite-chart type="line" .preparedData=${prepared} .strings=${strings}></lr-lite-chart></div>`);
    const chart = host.querySelector<LyraChart | LyraLiteChart>('lr-line-chart, lr-lite-chart');
    if (!chart) throw new Error('Chart fixture missing');
    const summary = () => chart.shadowRoot!.querySelector('[part="description"]')?.textContent ?? '';
    await waitUntil(() => summary().includes('Valid 3; invalid 4; displayed 2'));
    expect(summary()).to.include('Signal: 1 to 7; increasing');
    expect(summary()).not.to.include('Offline sensor');

    expect(await chart.revealSourcePoint({ seriesId: 'signal', sourceIndex: 1 })).to.equal(true);
    await waitUntil(() => summary().includes('Valid 3; invalid 4; displayed 3'));
    expect(summary()).to.include('Signal: 1 to 7; increasing');
    expect(summary()).not.to.include('Offline sensor');
  });
}

it('keeps canvas gaps separate from valid prepared points when series have different sample counts', async () => {
  const el = await fixture<LyraChart>(html`<lr-line-chart without-animation .preparedData=${prepared}></lr-line-chart>`);
  await waitUntil(() => el.chart?.data.datasets.length === 2);
  const datasets = el.chart!.data.datasets;
  expect(datasets[0]!.data).to.deep.equal([{ x: 0, y: 2, label: '0' }, { x: 3, y: null }, { x: 3, y: 7, label: '3' }]);
  const first = datasets[0]!;
  expect('spanGaps' in first && first.spanGaps === false).to.equal(true);
  expect(datasets[1]!.data).to.deep.equal([]);
});

it('clamps both prepared line axes against declared full-source domains', async () => {
  const chart = await fixture<LyraChart>(html`<lr-line-chart zoomable zoom-axis="xy"
    .zoomLimits=${{ x: { min: -10, max: 2 }, y: { min: 3, max: 'original' } }}
    .preparedData=${prepared}></lr-line-chart>`);
  await waitUntil(() => typeof chart.chart?.zoomScale === 'function');
  const peer = chart.chart as typeof chart.chart & { zoom(amount: number): void; scales: Record<'x' | 'y', { min: number; max: number }> };
  peer.zoom(1.7);
  for (let step = 0; step < 5; step++) peer.zoom(0.1);
  expect([peer.scales.x.min, peer.scales.x.max, peer.scales.y.min, peer.scales.y.max]).to.deep.equal([0, 2, 3, 7]);
  chart.resetZoom();
  expect([peer.scales.x.min, peer.scales.x.max, peer.scales.y.min, peer.scales.y.max]).to.deep.equal([0, 3, 1, 7]);
});
