import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import '../../lr-chart.js';
import '../../lr-histogram.js';
import type { LyraChart } from './chart.class.js';
import type { LyraHistogram } from './histogram.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import { MAX_LITE_CHART_RECORDS } from './chart-table-sampling.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
expectDevWarning('lr-chart-series-cap');

async function mount(template: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = await fixture<LyraLiteChart>(template);
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return chart.plotWidth > 0 && chart.plotHeight > 0;
  });
  await el.updateComplete;
  return el;
}

/** A fleet comparison: `count` thin station traces of `length` samples, each split by one gap. */
function fleet(count: number, length: number): LyraPreparedSeriesData {
  const series = Array.from({ length: count }, (_, seriesIndex) => ({
    id: `station-${seriesIndex}`, label: `Station ${seriesIndex}`,
    counts: { sourceCount: length + 1, validCount: length, invalidCount: 1 },
    xDomain: { min: 0, max: length }, yDomain: { min: 0, max: count + length },
    samples: Array.from({ length }, (_, index) => {
      const sourceIndex = index < length / 2 ? index : index + 1;
      return { x: sourceIndex, y: seriesIndex + index, sourceIndex, breakBefore: index === 0 || sourceIndex === Math.ceil(length / 2) + 1 };
    }),
  }));
  return { kind: 'series', revision: `fleet-${count}x${length}`, getPoint: ref => ({ x: ref.sourceIndex, y: 1 }), series };
}

/** Rendered entries: samples, one separator per interior gap, and the two reserved overlay slots. */
function entries(data: LyraPreparedSeriesData): number {
  let total = 2;
  for (const series of data.series) series.samples.forEach((sample, index) => { total += index > 0 && sample.breakBefore ? 2 : 1; });
  return total;
}

describe('lr-lite-chart record ceiling above 1,000', () => {
  it('keeps the 1,000 default when maxRecords is unset, blank, invalid or removed', async () => {
    const data = fleet(264, 12);
    // An over-budget summary shows the unavailable state instead of a plot, so wait for it alone.
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="inline-size:600px;block-size:240px"
      .preparedData=${data}></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.textContent!.includes('unavailable'), 'the over-budget summary is reported');
    expect(el.maxRecords).to.equal(1000);
    expect(entries(data)).to.be.greaterThan(1000);
    expect(el.shadowRoot!.textContent).to.include('unavailable');
    el.setAttribute('max-records', ''); await el.updateComplete;
    expect(el.maxRecords).to.equal(1000);
    expect(el.shadowRoot!.textContent).to.include('unavailable');
    // A non-numeric attribute is kept as NaN on the property and rendered with the default budget.
    el.setAttribute('max-records', 'abc'); await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.include('unavailable');
    el.maxRecords = Number.NaN; await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.include('unavailable');
    el.setAttribute('max-records', '4000'); await el.updateComplete;
    el.removeAttribute('max-records'); await el.updateComplete;
    expect(el.maxRecords).to.equal(1000);
    expect(el.shadowRoot!.textContent).to.include('unavailable');
  });

  it('plots a 264-station comparison with gaps once max-records admits its entries', async () => {
    const data = fleet(264, 12);
    const el = await mount(html`<lr-lite-chart type="line" max-records="4000" style="inline-size:600px;block-size:240px"
      .preparedData=${data}></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="line"]').length === 264, 'every station is plotted');
    expect(el.shadowRoot!.textContent).to.not.include('unavailable');
    expect(el.shadowRoot!.querySelectorAll('[part="data-list"] li').length).to.equal(264 * 12);
  });

  it('samples raw datasets beyond 1,000 records when maxRecords is raised', async () => {
    const labels = Array.from({ length: 3000 }, (_, index) => `t${index}`);
    const data = Array.from({ length: 3000 }, (_, index) => index % 7);
    const el = await mount(html`<lr-lite-chart type="bar" layout="scroll" .maxRecords=${1500}
      .labels=${labels} .datasets=${[{ label: 'S', data }]}></lr-lite-chart>`);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1500);
    el.maxRecords = 1000; await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1000);
  });

  it('clamps values above the documented 5,000-record hard maximum to it', () => {
    expect(MAX_LITE_CHART_RECORDS).to.equal(5000);
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    const length = MAX_LITE_CHART_RECORDS + 500;
    el.labels = Array.from({ length }, (_, index) => `t${index}`);
    el.datasets = [{ label: 'S', data: Array.from({ length }, (_, index) => index % 5) }];
    const probe = (el as unknown as { model: { tableSample(): { rowIndexes: readonly number[] } } }).model;
    el.maxRecords = 1_000_000;
    expect(probe.tableSample().rowIndexes.length).to.equal(MAX_LITE_CHART_RECORDS);
    el.maxRecords = Number.POSITIVE_INFINITY;
    expect(probe.tableSample().rowIndexes.length).to.equal(1000);
    el.maxRecords = 2500;
    expect(probe.tableSample().rowIndexes.length).to.equal(2500);
  });

  it('still fails visibly when a summary exceeds the configured or hard maximum ceiling', async () => {
    const data = fleet(264, 20);
    expect(entries(data)).to.be.greaterThan(MAX_LITE_CHART_RECORDS);
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" max-records="3000"
      style="inline-size:600px;block-size:240px" .preparedData=${data}></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.textContent!.includes('unavailable'), 'over the configured ceiling');
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);
    el.maxRecords = 1_000_000; await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.include('unavailable');
    expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);
  });
});

describe('charts that keep the shared 1,000-record ceiling', () => {
  it('lr-chart samples its data alternative to 1,000 records whatever maxRecords asks for', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.datasets = [{ label: 'Series', data: Array.from({ length: 3000 }, (_, index) => index) }];
    el.maxRecords = 2500;
    const probe = el as unknown as { model: { dataTableSample(): { rowIndexes: readonly number[] } } };
    expect(probe.model.dataTableSample().rowIndexes.length).to.equal(1000);
  });

  it('lr-histogram hands its built-in plot the shared 1,000-record ceiling', async () => {
    const samples = Array.from({ length: 60 }, (_, index) => ({ value: index, category: `c${index % 3}` }));
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="20" max-records="2500"
      .samples=${samples}></lr-histogram>`);
    await waitUntil(() => el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart') !== null);
    const plot = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
    expect(el.maxRecords).to.equal(2500);
    expect(plot.maxRecords).to.equal(1000);
    el.maxRecords = 12; await el.updateComplete;
    expect(plot.maxRecords).to.equal(12);
  });
});
