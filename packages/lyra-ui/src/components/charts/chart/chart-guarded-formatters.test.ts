import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-lite-chart.js';
import '../../lr-box-plot.js';
import type { LyraBoxPlot } from '../../lr-box-plot.js';
import type { LyraChart, LyraChartFormatter, LyraChartValueFormatter } from './chart.class.js';
import { loadChartCanvasRuntime } from './chart-model.js';
import type { LyraLiteChart } from './lite-chart.class.js';

before(() => loadChartCanvasRuntime());

const throwing = (() => {
  throw new Error('formatter failed');
}) as unknown as LyraChartFormatter & LyraChartValueFormatter;

type TickConfig = { options: { scales: { y: { ticks: { callback(value: unknown): unknown } } } } };

function chart(): LyraChart {
  const el = document.createElement('lr-chart') as LyraChart;
  el.type = 'bar';
  el.labels = ['Q1', 'Q2'];
  el.datasets = [{ label: 'Revenue', data: [10, 20] }];
  return el;
}

describe('caller formatter guards', () => {
  it('lr-chart: a throwing formatter falls through to valueFormatter, then to the default', () => {
    const el = chart();
    const tick = () =>
      (el as unknown as { buildConfig(): TickConfig }).buildConfig().options.scales.y.ticks.callback(2);
    el.formatter = throwing;
    el.valueFormatter = (value) => `v${value}`;
    expect(tick()).to.equal('v2');
    expect(el.exportData('csv').split('\r\n')[1]).to.equal('Q1,v10');
    el.valueFormatter = throwing;
    expect(tick()).to.equal(2);
    expect(el.exportData('csv').split('\r\n')[1]).to.equal('Q1,10');
    el.formatter = ((context: { value: number }) => context.value * 2) as unknown as LyraChartFormatter;
    expect(el.exportData('csv').split('\r\n')[1], 'a non-string result is converted to text').to.equal('Q1,20');
  });

  it('lr-chart: a formatter result that cannot become text falls back on legend, tooltip and ticks', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="doughnut" locale="en-US" legend-mode="datum"
      legend-display="value-percentage" without-animation style="inline-size:320px;block-size:320px"
      .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [1, 3] }]}></lr-chart>`);
    el.formatter = (() => Object.create(null)) as unknown as LyraChartFormatter;
    await el.updateComplete;
    await waitUntil(
      () => el.shadowRoot?.querySelectorAll('[part~="legend-item"]').length === 2,
      'value-percentage legend entries never rendered',
    );
    expect(
      [...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')].map((item) => item.textContent?.trim()),
    ).to.deep.equal(['A: 1 (25%)', 'B: 3 (75%)']);
    const tooltip = (el as unknown as { canvas: { tooltipLabel(context: unknown): unknown } }).canvas.tooltipLabel({
      parsed: 3, raw: 3, datasetIndex: 0, dataIndex: 1, dataset: { label: 'S', data: [1, 3] },
    });
    expect(tooltip === undefined || typeof tooltip === 'string').to.equal(true);
    const bar = chart();
    bar.formatter = (() => Object.create(null)) as unknown as LyraChartFormatter;
    const tick = (bar as unknown as { buildConfig(): TickConfig }).buildConfig().options.scales.y.ticks.callback(2);
    expect(() => String(tick)).not.to.throw();
    expect(tick).to.equal(2);
  });

  it('lr-lite-chart: a throwing formatter or tickFormat falls back to the default text', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart style="inline-size: 320px"
      .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [3, 4] }]}></lr-lite-chart>`);
    el.formatter = throwing;
    expect(el.exportData('csv')).to.equal('label,S\r\nA,3\r\nB,4');
    el.tickFormat = throwing as unknown as (value: number) => string;
    const tick = (el as unknown as { plot: { formatValueAxisTick(value: number): string } }).plot.formatValueAxisTick(5);
    expect(tick).to.equal('5');
  });

  it('lr-box-plot: a throwing formatter falls through to valueFormatter, then to the raw CSV value', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot></lr-box-plot>`);
    el.labels = ['A'];
    el.datasets = [{ label: 'S', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    el.formatter = throwing;
    el.valueFormatter = (value) => `v${value}`;
    expect(el.exportData('csv').split('\r\n')[1]).to.equal('A,S,v1,v2,v3,v4,v5');
    el.valueFormatter = throwing;
    expect(el.exportData('csv').split('\r\n')[1]).to.equal('A,S,1,2,3,4,5');
  });
});

describe('exportData CSV options', () => {
  it('lr-chart keeps comma/CRLF by default and honors a delimiter and line ending', () => {
    const el = chart();
    el.labels = ['Q;1', 'Q2'];
    expect(el.exportData('csv')).to.equal('label,Revenue\r\nQ;1,10\r\nQ2,20');
    expect(el.exportData('csv', { delimiter: ';', lineEnding: '\n' })).to.equal('label;Revenue\n"Q;1";10\nQ2;20');
  });

  it('lr-lite-chart and lr-box-plot honor a delimiter and line ending', async () => {
    const lite = await fixture<LyraLiteChart>(html`<lr-lite-chart style="inline-size: 320px"
      .labels=${['A']} .datasets=${[{ label: 'S', data: [3] }]}></lr-lite-chart>`);
    expect(lite.exportData('csv', { delimiter: '\t', lineEnding: '\n' })).to.equal('label\tS\nA\t3');
    const box = await fixture<LyraBoxPlot>(html`<lr-box-plot></lr-box-plot>`);
    box.labels = ['A'];
    box.datasets = [{ label: 'S', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    expect(box.exportData('csv', { delimiter: ';' })).to.equal('category;series;min;q1;median;q3;max\r\nA;S;1;2;3;4;5');
  });
});
