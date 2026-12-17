import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { seriesPalette, LyraChart } from '../../lr-chart.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'loading',
]);

expectLocaleFallback('ar', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartSummary',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'chartValueLabel',
  'liteChartMarkSummary',
  'loading',
]);

expectLocaleFallback('ar-EG', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendFlat',
  'chartTypeBar',
  'loading',
]);

// Unsupported-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-chart', 'horizontal');

expectStaleAttribute('lr-chart', 'annotations');

testLegendVisibilityEvents('chart', async (controlledHidden = false) => {
  const element = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  element.labels = ['A'];
  element.datasets = [{ label: 'Revenue', data: [1] }];
  element.hiddenDatasets = controlledHidden ? [0] : undefined;
  await element.updateComplete;
  return element;
});

// --- updateChartArea(): non-finite geometry guard ------------------------------------------------

it('ignores a chartArea update whose geometry is non-finite instead of corrupting the cached area', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  (el as any).updateChartArea({ chartArea: { top: NaN, left: 0, right: 100, bottom: 100, width: 100, height: 100 } });
  expect(el.chartArea).to.equal(undefined);
});

// --- draw()'s in-place-update branch: prior/current dataset-count and options fallbacks ----------

it('treats a Chart.js instance with no prior datasets array as having zero prior datasets, instead of throwing', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  chart.data.datasets = undefined; // simulate a corrupted/never-initialized prior data.datasets

  el.datasets = [{ label: 'y', data: [3, 4] }];
  await el.updateComplete;

  expect(chart.isDatasetVisible(0)).to.be.true;
});

it('defaults chart.options to an empty object if buildConfig() ever produces a config with no options (defensive fallback)', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const originalBuildConfig = (el as any).buildConfig.bind(el);
  (el as any).buildConfig = () => ({ ...originalBuildConfig(), options: undefined });
  try {
    // Chart.js's own `options` setter re-resolves whatever it's assigned against its internal
    // per-type defaults, so the exact resulting shape isn't ours to assert on -- what this line
    // guards is that assigning `undefined` doesn't reach Chart.js at all (which throws) by
    // substituting `{}` first.
    expect(() => (el as any).draw()).to.not.throw();
    expect((el as any).chart.options).to.be.an('object');
  } finally {
    (el as any).buildConfig = originalBuildConfig;
  }
});

it('treats a rebuilt config with no datasets array as having zero current datasets, instead of throwing on an out-of-range restore', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  chart.setDatasetVisibility(0, false); // a legend-hidden dataset before the corrupted redraw

  const originalUpdate = chart.update.bind(chart);
  const originalSetDatasetVisibility = chart.setDatasetVisibility.bind(chart);
  const calledIndexes: number[] = [];
  // Chart.js's own `data` setter re-normalizes a missing `datasets` back to `[]` immediately, so
  // corrupting `config.data.datasets` before assignment never leaves it unset by the time draw()
  // reads it back. Instead, corrupt it as a side effect of the (stubbed) update() call itself --
  // exactly where draw() reads `this.chart.data.datasets` afterward -- to exercise the `?? 0`
  // fallback for `currentDatasetCount`.
  chart.update = () => {
    chart.data.datasets = undefined;
  };
  chart.setDatasetVisibility = (datasetIndex: number, visible: boolean) => {
    calledIndexes.push(datasetIndex);
    return originalSetDatasetVisibility(datasetIndex, visible);
  };
  try {
    expect(() => (el as any).draw()).to.not.throw();
    // currentDatasetCount fell back to 0, so index 0's restore attempt (0 >= 0) is skipped --
    // if the fallback didn't engage, this stub would come back with `[0]`.
    expect(calledIndexes).to.deep.equal([]);
  } finally {
    chart.update = originalUpdate;
    chart.setDatasetVisibility = originalSetDatasetVisibility;
    // The stubbed update() left chart.data.datasets undefined -- restore real Chart.js-managed
    // data via a normal draw cycle so fixture cleanup's disconnectedCallback()/chart.destroy()
    // doesn't crash on the next test (Chart.js's own teardown reads data.datasets.length).
    el.datasets = [{ label: 'x', data: [1, 2] }];
    await el.updateComplete;
  }
});

// --- seriesValues(): a series with neither data nor points reports "no data" ---------------------

it('reports "no data" for a series with neither data nor points, instead of throwing on an undefined data array', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = [];
  el.datasets = [{ label: 'Empty' } as never];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const description = el.shadowRoot!.querySelector('[part="description"]')!;
  expect(description.textContent).to.contain('Empty: no data');
});

// --- LyraChartSeries.pointRadius array, LyraChartSeries.segmentColors, public seriesPalette() -----------------------

it('accepts a per-point pointRadius array', async () => {
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B', 'C'];
  el.datasets = [{ label: 'S', data: [1, 2, 3], pointRadius: [2, 6, 2] }];
  const config = (el as any).buildConfig();
  expect(config.data.datasets[0].pointRadius).to.deep.equal([2, 6, 2]);
});

it('samples the shared labels array to the rendering budget for a very large single-series dataset', async () => {
  const rowCount = 2000;
  const labels = Array.from({ length: rowCount }, (_, i) => String(i));
  const data = Array.from({ length: rowCount }, (_, i) => i);
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = labels;
  el.datasets = [{ label: 'S', data }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect(config.data.labels.length).to.be.at.most(1000);
  expect(config.data.labels.length).to.be.greaterThan(2);
  expect(config.data.labels[0]).to.equal('0');
  expect(config.data.labels.at(-1)).to.equal('1999');
});

it("row-samples every series' own data/color/pointRadius arrays to match the sampled labels, even when the series dimension itself is within budget", async () => {
  // Regression test: `buildConfig()`'s dataset branch (the `visualSeries ? ... : this.datasets.map(...)`
  // fork) used to forward the computed `visualRows` sample into `seriesToDataset()` only when the
  // *series* dimension also needed sampling. With few series and many rows -- the common case -- only
  // `labels` got sampled down to the 1,000-record budget while each series' own `data`/`color`/
  // `pointRadius`/`pointColors`/`segmentColors` arrays stayed at full source length, producing a
  // `config.data.labels`/`config.data.datasets[i].data` length mismatch fed straight to Chart.js.
  // Also a standing guard on per-point color cost: series A carries a 2,000-entry `color` array,
  // which `resolveCanvasColor` once probed the DOM for *per entry*. That made this the one chart
  // test to overrun the 6s per-test timeout on WebKit. `resolveCanvasColors` memoizes by string,
  // so the 2,000 identical reds now cost one probe -- and if that memo is ever lost, this test
  // times out again rather than merely getting slower.
  const rowCount = 2000;
  const labels = Array.from({ length: rowCount }, (_, i) => String(i));
  const dataA = Array.from({ length: rowCount }, (_, i) => i);
  const dataB = Array.from({ length: rowCount }, (_, i) => rowCount - i);
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = labels;
  el.datasets = [
    { label: 'A', data: dataA, color: dataA.map(() => '#ff0000') },
    { label: 'B', data: dataB },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect((el as any).visualDatasetSourceIndexes, 'series dimension stayed within budget').to.be
    .undefined;
  const sourceIndexes = (el as any).visualRowSourceIndexes as number[];
  expect(sourceIndexes.length, 'row dimension must have been sampled').to.be.lessThan(rowCount);
  expect(config.data.labels.length).to.equal(sourceIndexes.length);

  const probe = Math.floor(sourceIndexes.length / 2);
  expect(config.data.datasets[0].data.length, 'series A data').to.equal(sourceIndexes.length);
  expect(config.data.datasets[0].data[probe]).to.equal(dataA[sourceIndexes[probe]!]);
  expect(config.data.datasets[0].backgroundColor.length, 'series A colors').to.equal(
    sourceIndexes.length,
  );
  expect(config.data.datasets[1].data.length, 'series B data').to.equal(sourceIndexes.length);
  expect(config.data.datasets[1].data[probe]).to.equal(dataB[sourceIndexes[probe]!]);
});

it('keeps every series plotted and in the legend when rows are thinned', async () => {
  const rowCount = 600;
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = Array.from({ length: rowCount }, (_, i) => String(i));
  el.datasets = ['A', 'B', 'C'].map((label) => ({ label, data: Array.from({ length: rowCount }, (_, i) => i) }));
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect(config.data.datasets.map((d: { label: string }) => d.label)).to.deep.equal(['A', 'B', 'C']);
  expect(config.data.labels.length).to.be.at.most(333);
  expect(config.data.labels.length).to.be.greaterThan(2);
  expect(el.shadowRoot!.querySelectorAll('[part~="legend-item"]').length).to.equal(3);
});

it('maps a click on a row-sampled chart back to its original source row index/value in the emitted detail', async () => {
  const rowCount = 1001;
  const labels = Array.from({ length: rowCount }, (_, i) => String(i));
  const data = Array.from({ length: rowCount }, (_, i) => i);
  const el = (await fixture(html`
    <lr-chart
      type="line"
      without-animation
      without-legend
      .labels=${['0']}
      .datasets=${[{ label: 'S', data: [0] }]}
    ></lr-chart>
  `)) as LyraChart;
  await waitUntil(
    () => {
      const liveChart = (el as any).chart;
      return liveChart?.getDatasetMeta(0).data.length === 1 && liveChart.chartArea?.width > 0;
    },
    'live chart never became ready',
  );

  const chart = (el as any).chart;
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  const originalHitTest = chart.getElementsAtEventForMode;
  try {
    // Keep the live canvas small while exercising the real high-cardinality config and sampler.
    // The sibling sampling tests cover the corresponding 1,000-row accessible DOM separately.
    (el as any).requestUpdate = () => {};
    el.labels = labels;
    el.datasets = [{ label: 'S', data }];
    (el as any).buildConfig();

    const sourceIndexes = (el as any).visualRowSourceIndexes as number[];
    expect(sourceIndexes, 'row sampling must have activated for a 1001-row single series').to.be.an(
      'array',
    );
    expect(sourceIndexes.length).to.be.at.most(1000);
    // Sampling may retain the midpoint unchanged; choose a row that exercises index remapping.
    const visualRow = sourceIndexes.findIndex((sourceIndex, index) => sourceIndex !== index);
    expect(visualRow, 'the sampled rows must include a remapped source index').to.be.at.least(0);
    const originalRow = sourceIndexes[visualRow]!;
    expect(originalRow).to.not.equal(visualRow);

    chart.getElementsAtEventForMode = (
      event: unknown,
      mode: string,
      options: { intersect?: boolean },
      useFinalPosition: boolean,
    ) => {
      if (mode === 'nearest' && options.intersect === true && useFinalPosition) {
        return [{ datasetIndex: 0, index: visualRow }];
      }
      return originalHitTest.call(chart, event, mode, options, useFinalPosition);
    };
    const eventPromise = oneEvent(el, 'lr-point-activate');
    const rect = canvas.getBoundingClientRect();
    const area = chart.chartArea;
    canvas.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX: Math.round(rect.left + (area.left + area.right) / 2),
      clientY: Math.round(rect.top + (area.top + area.bottom) / 2),
    }));
    const event = (await eventPromise) as CustomEvent;
    expect(event.detail).to.deep.equal({
      datasetIndex: 0,
      index: originalRow,
      label: String(originalRow),
      value: originalRow,
    });
  } finally {
    chart.getElementsAtEventForMode = originalHitTest;
    delete (el as any).requestUpdate;
  }
});

it('maps segmentColors to Chart.js segment.borderColor', async () => {
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B', 'C'];
  el.datasets = [{ label: 'S', data: [1, 2, 3], segmentColors: ['red', 'green'] }];
  const config = (el as any).buildConfig();
  const segmentBorderColor = config.data.datasets[0].segment.borderColor;
  expect(segmentBorderColor({ p0DataIndex: 0 })).to.equal('rgb(255, 0, 0)');
  expect(segmentBorderColor({ p0DataIndex: 1 })).to.equal('rgb(0, 128, 0)');
});

it('exposes seriesPalette() publicly', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  expect(el.seriesPalette()).to.be.an('array').with.length.greaterThan(0);
});

it('resolves the series palette before a chart instance exists', () => {
  const scope = document.createElement('div');
  scope.style.setProperty('--lr-theme-color-chart-1', 'rgb(11, 12, 13)');
  scope.style.setProperty('--lr-color-chart-2', 'rgb(21, 22, 23)');
  document.body.append(scope);
  try {
    const palette = seriesPalette(scope);
    expect(palette).to.have.lengthOf(8);
    expect(palette[0]).to.equal('rgb(11, 12, 13)');
    expect(palette[1]).to.equal('rgb(21, 22, 23)');
  } finally {
    scope.remove();
  }
});

it('returns a fresh light-mode fallback palette without a DOM target', () => {
  const first = seriesPalette(null);
  const second = seriesPalette(null);
  expect(first).to.have.lengthOf(8);
  expect(first).to.deep.equal(second);
  expect(first).to.not.equal(second);
});

it('applies the public point-radius default without adding an inert segment object', async () => {
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B', 'C'];
  el.datasets = [{ label: 'S', data: [1, 2, 3] }];

  const ds = (el as any).buildConfig().data.datasets[0];
  // No `segment` key at all -- not a present-but-empty one. Chart.js branches on the key's
  // presence, so an unconditional `segment: {}` would change line rendering for every consumer
  // who never asked for per-segment colors.
  expect(Object.prototype.hasOwnProperty.call(ds, 'segment')).to.be.false;
  expect(ds.pointRadius).to.be.a('number').and.greaterThan(0);
  expect(Object.keys(ds)).to.deep.equal([
    'label',
    'data',
    'type',
    'fill',
    'borderRadius',
    'borderWidth',
    'borderDash',
    // Present but `undefined` outside `forced-colors: active`, exactly like `borderDash`: Chart.js
    // resolves an undefined dataset option from its own defaults, so the key's presence is inert
    // here (unlike `segment`, asserted above).
    'pointStyle',
    'backgroundColor',
    'borderColor',
    'pointBackgroundColor',
    'pointRadius',
    'yAxisID',
  ]);
});

it('still passes a scalar pointRadius straight through, unchanged by the array widening', async () => {
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'S', data: [1, 2], pointRadius: 5 }];

  expect((el as any).buildConfig().data.datasets[0].pointRadius).to.equal(5);
});

it('cycles segmentColors when the array is shorter than the segment count', async () => {
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B', 'C', 'D'];
  el.datasets = [{ label: 'S', data: [1, 2, 3, 4], segmentColors: ['red'] }];

  const segmentBorderColor = (el as any).buildConfig().data.datasets[0].segment.borderColor;
  expect(segmentBorderColor({ p0DataIndex: 0 })).to.equal('rgb(255, 0, 0)');
  expect(segmentBorderColor({ p0DataIndex: 2 })).to.equal('rgb(255, 0, 0)');
});

it('drops an empty segmentColors array rather than emitting an inert segment key', async () => {
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'S', data: [1, 2], segmentColors: [] }];

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(Object.prototype.hasOwnProperty.call(ds, 'segment')).to.be.false;
});

it('resolves seriesPalette() against the live --lr-color-chart-* custom properties', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.style.setProperty('--lr-color-chart-1', 'rgb(1, 1, 1)');
  el.style.setProperty('--lr-color-chart-2', 'rgb(2, 2, 2)');
  el.datasets = [{ label: 'uncolored', data: [1, 2] }];
  await el.updateComplete;

  const palette = el.seriesPalette();
  expect(palette[0]).to.equal('rgb(1, 1, 1)');
  expect(palette[1]).to.equal('rgb(2, 2, 2)');
  // Same resolved ramp buildConfig() hands an uncolored series, so app code coloring adjacent
  // UI from this stays in sync with the chart itself rather than drifting from it.
  expect((el as any).buildConfig().data.datasets[0].borderColor).to.equal(palette[0]);
});

it('returns a fresh array from the detached-host fallback branch too, so a caller cannot corrupt the shared default', async () => {
  // The method is public now, so its "fresh array every call" guarantee has to hold on the
  // fallback path as well -- that path used to hand back the module-level fallback constant by
  // reference, letting one caller's push()/reverse() permanently re-shape every later chart's
  // default ramp (and, since the resolve loop is bounded by that same array's length, make every
  // later chart probe custom properties past --lr-color-chart-8).
  const detached = document.createElement('lr-chart') as LyraChart;
  // Proves we are genuinely on the fallback path: a detached host resolves no custom property.
  expect(getComputedStyle(detached).getPropertyValue('--lr-color-chart-1').trim()).to.equal('');

  const first = detached.seriesPalette();
  expect(first.length).to.be.greaterThan(0);
  const baseline = [...first];

  try {
    first.push('#000000');
    first.reverse();
    const second = document.createElement('lr-chart') as LyraChart;
    expect(second.seriesPalette()).to.deep.equal(baseline);
  } finally {
    // If the guarantee is broken, `first` IS the shared constant -- restore it so a single
    // failure here does not cascade into every later chart in this file.
    first.length = 0;
    first.push(...baseline);
  }
});

it('controls complete cartesian axis visibility independently from grid lines', async () => {
  const el = await fixture<LyraChart>(html`<lr-chart type="bar" without-animation grid="none"
    .labels=${['January', 'February']} .datasets=${[
      { label: 'Trips', data: [4, 8] }, { label: 'Hours', data: [2, 5], axis: 'y2' },
    ]}></lr-chart>`);
  const runtime = () => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime());
  expect(runtime()!.scales['y']!.width).to.be.greaterThan(0);
  el.axes = 'x';
  await el.updateComplete;
  await waitUntil(() => runtime()!.scales['y']!.width === 0, 'value axes hidden');
  expect(runtime()!.scales['y2']!.width).to.equal(0);
  expect(runtime()!.scales['x']!.height).to.be.greaterThan(0);
  el.axes = 'y';
  await el.updateComplete;
  await waitUntil(() => runtime()!.scales['x']!.height === 0, 'category axis hidden');
  expect(runtime()!.scales['y']!.width).to.be.greaterThan(0);
  Reflect.set(el, 'axes', 'invalid');
  await el.updateComplete;
  await waitUntil(() => runtime()!.scales['x']!.height > 0, 'invalid axes restores the default');
});

it('fills a compact plot while retaining accessible data, keyboard actions and explicit config overrides', async () => {
  const el = await fixture<LyraChart>(html`<lr-chart type="bar" size="s" without-legend without-animation
    height="64px" style="inline-size:320px" label="Monthly trips" lang="ar" dir="rtl"
    .labels=${['January', 'February']} .datasets=${[{ label: 'Trips', data: [4, 8] }]}
    .valueFormatter=${(value: number) => `Trips: ${value}`}></lr-chart>`);
  const runtime = () => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime());
  await waitUntil(() => runtime()!.chartArea.left === 0, 'compact plot has no axis gutter');
  expect(runtime()!.chartArea.right).to.equal(runtime()!.width);
  expect(runtime()!.chartArea.top).to.equal(0);
  expect(runtime()!.chartArea.bottom).to.equal(runtime()!.height);
  expect(el.shadowRoot!.querySelector('[part="data-table"]')!.textContent).to.contain('Trips: 8');
  const activated: number[] = [];
  el.addEventListener('lr-datum-activate', event => activated.push(event.detail.index));
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  await focusByKeyboard(canvas);
  await sendKeys({ press: 'ArrowLeft' });
  await sendKeys({ press: 'Enter' });
  expect(activated).to.deep.equal([1]);
  el.style.setProperty('--lr-chart-tick-color', 'rgb(1, 2, 3)');
  el.config = { options: { scales: { x: { display: true } }, layout: { padding: 2 } } };
  await el.updateComplete;
  await waitUntil(() => runtime()!.scales['x']!.height > 0, 'explicit axis display wins over compact');
  expect(runtime()!.chartArea.left).to.equal(2);
  el.config = undefined;
  el.size = 'm';
  await el.updateComplete;
  await waitUntil(() => runtime()!.scales['y']!.width > 0, 'leaving compact restores ordinary axes');
  await expect(el).to.be.accessible();
});

it('keeps radial scale presentation unchanged when compact cartesian options are supplied', async () => {
  const el = await fixture<LyraChart>(html`<lr-chart type="radar" size="s" axes="none" without-animation
    .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'Score', data: [2, 4, 3] }]}></lr-chart>`);
  const runtime = () => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime());
  expect(runtime()!.scales['r']!.options.display).to.equal(true);
  expect(runtime()!.options.layout!.autoPadding).to.equal(true);
});

it('renders dense positive bars with configured controller borders and restores generated defaults', async () => {
  const el = await fixture<LyraChart>(html`<lr-chart type="bar" size="s" without-legend without-animation height="48px"
    style="inline-size:340px;--border-color-1:transparent;--fill-color-1:rgb(30, 90, 160)"
    .labels=${Array.from({ length: 240 }, (_, index) => String(index))}
    .datasets=${[{ label: 'Monthly count', data: Array.from({ length: 240 }, (_, index) => index % 8 + 1) }]}
    .config=${{ options: { datasets: { bar: { borderWidth: 0, borderRadius: 0 } } } }}></lr-chart>`);
  const runtime = () => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime());
  const firstBar = () => runtime()!.getDatasetMeta(0).data[0] as import('chart.js').BarElement;
  expect(firstBar().options.borderWidth).to.equal(0);
  expect(firstBar().options.borderRadius).to.equal(0);
  const canvas = runtime()!.canvas;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  expect(pixels.some((value, index) => index % 4 === 3 && value > 0), 'dense bars paint visible pixels').to.equal(true);
  el.config = { options: { datasets: { bar: { borderWidth: 2, borderRadius: 3 } } } };
  el.datasets = [{ label: 'Monthly count', data: [1, 2], width: 0 }];
  await el.updateComplete;
  await waitUntil(() => runtime()!.data.datasets[0]!.data.length === 2);
  expect(firstBar().options.borderWidth, 'explicit series width wins').to.equal(0);
  expect(firstBar().options.borderRadius).to.equal(3);
  el.datasets = [{ label: 'Monthly count', data: [1, 2] }];
  el.config = { options: { elements: { bar: { borderWidth: 0, borderRadius: 2 } } } };
  await el.updateComplete;
  await waitUntil(() => firstBar().options.borderRadius === 2);
  expect(firstBar().options.borderWidth).to.equal(0);
  el.config = undefined;
  await el.updateComplete;
  await waitUntil(() => firstBar().options.borderWidth === 1, 'unsetting config restores theme defaults');
  el.style.setProperty('--border-width', '0');
  el.refreshTheme();
  await waitUntil(() => firstBar().options.borderWidth === 0, 'CSS-only border control remains supported');
});

it('retains scriptable bar borders and mixed-series widths through native option resolution', async () => {
  const el = await fixture<LyraChart>(html`<lr-chart type="bar" without-animation .labels=${['A', 'B']}
    .datasets=${[{ label: 'Bars', data: [1, 2] }, { label: 'Line', type: 'line', width: 3, data: [2, 1] }]}
    .config=${{ options: { datasets: { bar: {
      borderWidth: (context: { dataIndex: number }) => context.dataIndex === 0 ? 0 : 2,
      elements: { bar: { borderRadius: 3 } },
    } } } }}></lr-chart>`);
  const runtime = () => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime());
  const bars = () => runtime()!.getDatasetMeta(0).data as import('chart.js').BarElement[];
  expect(bars()[0]!.options.borderWidth).to.equal(0);
  expect(bars()[1]!.options.borderWidth).to.equal(2);
  expect(bars()[0]!.options.borderRadius).to.equal(3);
  expect((runtime()!.getDatasetMeta(1).dataset as import('chart.js').LineElement).options.borderWidth).to.equal(3);
  el.config = { options: { barBorderWidth: 0, barBorderRadius: 2 } };
  await el.updateComplete;
  await waitUntil(() => bars()[0]!.options.borderRadius === 2);
  expect(bars()[1]!.options.borderWidth).to.equal(0);
});

it('lets authored elements.arc.borderWidth win over the generated default on slice charts', async () => {
  const el = await fixture<LyraChart>(html`<lr-chart type="doughnut" without-animation
    .labels=${['A', 'B']}
    .datasets=${[{ label: 'Distribution', data: [1, 2] }]}
    .config=${{ options: { elements: { arc: { borderWidth: 0 } } } }}></lr-chart>`);
  const runtime = () => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime());
  const firstArc = () => runtime()!.getDatasetMeta(0).data[0] as import('chart.js').ArcElement;
  expect(firstArc().options.borderWidth).to.equal(0);
  el.config = { options: { datasets: { doughnut: { borderWidth: 4 } } } };
  await el.updateComplete;
  await waitUntil(() => firstArc().options.borderWidth === 4);
  el.config = undefined;
  await el.updateComplete;
  await waitUntil(() => firstArc().options.borderWidth !== 4, 'unsetting config restores the generated default');
  expect(firstArc().options.borderWidth).to.be.greaterThan(0);
});

it('lets authored elements.point.radius win over the generated default on point-bearing charts', async () => {
  const el = await fixture<LyraChart>(html`<lr-chart type="line" without-animation
    .labels=${['A', 'B']}
    .datasets=${[{ label: 'Series', data: [1, 2] }]}
    .config=${{ options: { elements: { point: { radius: 0 } } } }}></lr-chart>`);
  const runtime = () => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime());
  const firstPoint = () => runtime()!.getDatasetMeta(0).data[0] as import('chart.js').PointElement;
  expect(firstPoint().options.radius).to.equal(0);
  el.config = { options: { datasets: { line: { pointRadius: 6 } } } };
  await el.updateComplete;
  await waitUntil(() => firstPoint().options.radius === 6);
  el.config = undefined;
  await el.updateComplete;
  await waitUntil(() => firstPoint().options.radius !== 6, 'unsetting config restores the generated default');
  expect(firstPoint().options.radius).to.be.greaterThan(0);
});

it('gives radar the same line-weight borderWidth default as line, not the thinner generic border default', async () => {
  const line = await fixture<LyraChart>(html`<lr-chart type="line" without-animation
    .labels=${['A', 'B']}
    .datasets=${[{ label: 'Series', data: [1, 2] }]}></lr-chart>`);
  const radar = await fixture<LyraChart>(html`<lr-chart type="radar" without-animation
    .labels=${['A', 'B', 'C']}
    .datasets=${[{ label: 'Series', data: [1, 2, 3] }]}></lr-chart>`);
  const runtime = (el: LyraChart) => (el as unknown as { chart?: import('chart.js').Chart }).chart;
  await waitUntil(() => !!runtime(line));
  await waitUntil(() => !!runtime(radar));
  const lineBorderWidth = (runtime(line)!.getDatasetMeta(0).dataset as import('chart.js').LineElement).options.borderWidth;
  const radarBorderWidth = (runtime(radar)!.getDatasetMeta(0).dataset as import('chart.js').LineElement).options.borderWidth;
  expect(radarBorderWidth).to.equal(lineBorderWidth);
});

it("stretches [part='base'] to fill a grid/flex-stretched host instead of shrink-wrapping to its own content", async () => {
  const el = (await fixture(html`<lr-chart
    without-animation
    .labels=${['A', 'B']}
    .datasets=${[{ label: 'Series', data: [1, 2] }]}
  ></lr-chart>`)) as LyraChart;
  // Simulates the effect of a CSS Grid/flex row's default align-items: stretch growing the host
  // taller than its own content -- :host's block-size stays auto, so only [part='base'] filling it
  // (not shrink-wrapping) keeps the chart from leaving dead space below.
  el.style.blockSize = '500px';
  await el.updateComplete;

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).blockSize).to.equal('500px');
});

it('preserves five full data series through the bounded raw configuration snapshot', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const datasets = Array.from({ length: 5 }, (_, index) => ({
    label: `Series ${index}`, data: Array.from({ length: 10_000 }, (_, point) => point),
  }));
  el.config = { data: { datasets }, options: { responsive: false } };
  const retained = el.config!.data!.datasets!;
  expect(retained.length).to.equal(5);
  for (const dataset of retained) {
    expect(dataset.data!.length).to.equal(10_000);
    expect(dataset.data![9_999]).to.equal(9_999);
  }
  expect((el.config!.options as { responsive: boolean }).responsive).to.equal(false);
  expect(datasets[4]!.data.length).to.equal(10_000);
});
