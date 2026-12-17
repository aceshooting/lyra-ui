import { renderedChartTextBox as renderedBox } from '../../../../test/chart-rendered-box.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart } from '../../lr-chart.js';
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

describe('bounded chart fallback paths', () => {
  it('requests annotation support during initial connection when annotations are already present', async () => {
    const mod = await import('chart.js');
    const el = document.createElement('lr-chart') as LyraChart;
    el.annotations = [{ value: 1 }];
    let requests = 0;
    (el as any).loadLibrary = () => Promise.resolve(mod);
    (el as any).loadAnnotationFeature = () => {
      requests += 1;
      return Promise.resolve({ kind: 'feature-unavailable', mod });
    };
    document.body.append(el);
    try {
      await waitUntil(() => requests === 1);
      await waitUntil(() => (el as any).chart != null);
      expect(requests).to.equal(1);
    } finally {
      el.remove();
    }
  });

  it('retains a usable core module when each optional feature alone is unavailable', async () => {
    const mod = await import('chart.js');
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await waitUntil(() => (el as any).chart != null);
    (el as any).loading = false;

    el.zoomable = true;
    (el as any).chartJsModule = undefined;
    (el as any).loadZoomFeature = () =>
      Promise.resolve({ kind: 'feature-unavailable', mod });
    (el as any).requestZoomFeature();
    await waitUntil(() => (el as any).zoomFeatureState === 'unavailable');
    expect((el as any).chartJsModule).to.equal(mod);

    el.dataLabels = true;
    (el as any).chartJsModule = undefined;
    (el as any).loadDataLabelsFeature = () =>
      Promise.resolve({ kind: 'feature-unavailable', mod });
    (el as any).requestDataLabelsFeature();
    await waitUntil(() => (el as any).dataLabelsFeatureState === 'unavailable');
    expect((el as any).chartJsModule).to.equal(mod);

    el.annotations = [{ value: 1 }];
    (el as any).chartJsModule = undefined;
    (el as any).loadAnnotationFeature = () =>
      Promise.resolve({ kind: 'feature-unavailable', mod });
    (el as any).requestAnnotationFeature();
    await waitUntil(() => (el as any).chartJsModule === mod);
    expect((el as any).canvas.annotationPlugin).to.equal(undefined);
  });

  it('discards stale data-label and annotation feature results after demand is removed', async () => {
    const mod = await import('chart.js');
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await waitUntil(() => (el as any).chart != null);

    let resolveDataLabels!: (value: unknown) => void;
    el.dataLabels = true;
    (el as any).loadDataLabelsFeature = () =>
      new Promise((resolve) => {
        resolveDataLabels = resolve;
      });
    (el as any).requestDataLabelsFeature();
    el.dataLabels = false;
    resolveDataLabels({ kind: 'available', mod, plugin: { id: 'late-labels' } });
    await aTimeout(0);
    expect((el as any).canvas.dataLabelsPlugin).to.equal(undefined);

    let resolveAnnotation!: (value: unknown) => void;
    el.annotations = [{ value: 1 }];
    (el as any).loadAnnotationFeature = () =>
      new Promise((resolve) => {
        resolveAnnotation = resolve;
      });
    (el as any).requestAnnotationFeature();
    el.annotations = [];
    resolveAnnotation({ kind: 'available', mod, plugin: { id: 'late-annotation' } });
    await aTimeout(0);
    expect((el as any).canvas.annotationPlugin).to.equal(undefined);
  });

  it('samples every per-point series field and handles an empty forced-color fill', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const style = {
      borderColors: ['rgb(1, 2, 3)'],
      fillColors: [],
      authoredFillColors: [false],
      borderRadius: 0,
      borderWidth: 1,
      gridBorderWidth: 1,
      lineBorderWidth: 2,
      pointRadius: 4,
      forcedColors: true,
    };
    const dataset = (el as any).paint.seriesToDataset(
      {
        label: 'sampled',
        data: [1, 2],
        fill: true,
        segmentColors: ['red', 'blue'],
        pointColors: ['green', 'yellow'],
        pointRadius: [2, 3],
      },
      0,
      [],
      'line',
      style,
      [1],
    );
    expect(dataset.data).to.deep.equal([2]);
    expect(dataset.backgroundColor).to.equal(undefined);
    expect(dataset.pointRadius).to.deep.equal([3]);
    expect(dataset.pointBackgroundColor).to.have.length(1);
    expect(dataset.segment.borderColor({ p0DataIndex: 0 })).to.be.a('string');

    const colored = (el as any).paint.seriesToDataset(
      { label: 'colors', data: [1, 2], color: ['red', 'blue'] },
      0,
      ['black'],
      'bar',
      { ...style, forcedColors: false, fillColors: ['black'] },
      [1],
    );
    expect(colored.backgroundColor).to.have.length(1);
  });

  it('samples an over-wide series dimension and preserves source indexes', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['row'];
    el.datasets = Array.from({ length: 1_001 }, (_, index) => ({
      label: `series-${index}`,
      data: [index],
    }));
    const config = (el as any).buildConfig();
    const sources = (el as any).model.visualSeries as number[];
    expect(sources).to.have.length(1_000);
    expect(sources[0]).to.equal(0);
    expect(sources.at(-1)).to.equal(1_000);
    expect(config.data.datasets).to.have.length(1_000);
  });

  it('uses slice activation and the physical-bottom legend fallback', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'polarArea';
    el.labels = ['A'];
    el.datasets = [{ label: 'share', data: [1] }];
    let detail: unknown;
    el.addEventListener('lr-datum-activate', (event) => {
      detail = (event as CustomEvent).detail;
    });
    (el as any).interaction.activateDatum({ datasetIndex: 0, index: 0, label: 'A', value: 1 });
    expect(detail).to.deep.include({ kind: 'slice' });

    el.legendPosition = 'bottom';
    expect((el as any).legendGridPlacement()).to.equal('bottom');
  });

  it('keeps the loading branch when Lit update completion rejects', async () => {
    const tagName = 'lr-chart-rejecting-update-coverage';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends LyraChart {
          override get updateComplete(): Promise<boolean> {
            return Promise.reject(new Error('update failed'));
          }
        },
      );
    }
    const el = document.createElement(tagName) as LyraChart;
    (el as any).loadLibrary = () => import('chart.js');
    document.body.append(el);
    try {
      // wait-reason: asserting the chart stays in the loading state (no chart is constructed) while the peer import is gated
      await aTimeout(20);
      expect((el as any).loading).to.be.true;
      expect((el as any).chart).to.equal(undefined);
    } finally {
      el.remove();
    }
  });

  it('handles absent runtime metadata and falls back to source dataset indexes', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    expect((el as any).model.applyDatasetVisibility()).to.be.false;

    (el as any).chart = {
      data: {},
      getDatasetMeta: () => undefined,
      setDatasetVisibility: () => undefined,
    };
    expect((el as any).model.applyDatasetVisibility()).to.be.false;

    let visibility: [number, boolean] | undefined;
    el.datasets = [{ label: 'A', data: [1] }];
    el.hiddenDatasets = [0];
    (el as any).chart = {
      data: { datasets: [{}] },
      setDatasetVisibility: (index: number, visible: boolean) => {
        visibility = [index, visible];
      },
    };
    (el as any).model.visualSeries = undefined;
    expect((el as any).model.applyDatasetVisibility()).to.be.true;
    expect(visibility).to.deep.equal([0, false]);
  });

  it('appends an absent generated series value through an explicit labels-only config', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.datasets = [{ label: 'empty' }];
    el.config = { data: { labels: ['A'] } };
    el.appendData('B', [], 0);
    expect(el.datasets[0]!.data).to.deep.equal([null, null]);
    expect(el.config.data!.labels).to.deep.equal(['A', 'B']);
  });

  it('applies a positive stream bound to generated series behind an explicit labels-only config', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.datasets = [{ label: 'bounded', data: [1, 2] }];
    el.config = { data: { labels: ['A', 'B'] } };
    el.appendData('C', [3], 2);

    expect(el.labels).to.deep.equal([]);
    expect(el.datasets[0]!.data).to.deep.equal([2, 3]);
    expect(el.config.data!.labels).to.deep.equal(['B', 'C']);
  });

  it('exports blank x/y cells for a missing point without optional point columns', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'scatter';
    el.labels = ['A', 'B'];
    el.datasets = [{
      label: 'points',
      points: [{ x: 1, y: 2 }, null as unknown as { x: number; y: number }],
    }];
    expect(el.exportData('csv').split('\r\n')).to.deep.equal([
      'label,points x,points y',
      'A,1,2',
      'B,,',
    ]);
  });

  it('contains watcher and warning fallbacks when their optional runtime state is absent', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const descriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: undefined });
    try {
      expect(() => {
        (el as any).reducedMotionWatch.arm();
        (el as any).reducedMotionWatch.disarm();
      }).to.not.throw();
    } finally {
      if (descriptor) Object.defineProperty(window, 'matchMedia', descriptor);
      else Reflect.deleteProperty(window, 'matchMedia');
    }

    (el as any).loading = false;
    (el as any).loadFailed = true;
    expect((el as any).featureWarningMessages()).to.deep.equal([]);
  });

  it('updates a drawn chart when an ancestor changes its motion preference', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div><lr-chart></lr-chart></div>`);
    const el = parent.querySelector('lr-chart') as LyraChart;
    el.datasets = [{ label: 'x', data: [1, 2] }];
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    parent.setAttribute('data-lr-motion', 'reduce');
    await waitUntil(() => (el as any).chart?.options.animation === false);
    parent.removeAttribute('data-lr-motion');
    await waitUntil(() => (el as any).chart?.options.animation !== false);
  });

  it('resolves empty-palette series fallbacks and both forced-color array index modes', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    (el as any).paint.forcedColorPattern = (index: number, color: string) => `${index}:${color}`;
    const baseStyle = {
      borderColors: [],
      fillColors: [],
      authoredFillColors: [],
      borderRadius: 0,
      borderWidth: 1,
      gridBorderWidth: 1,
      lineBorderWidth: 2,
      pointRadius: 3,
      forcedColors: false,
    };

    const scalar = (el as any).paint.seriesToDataset(
      { label: 'scalar', data: [1], color: 'red' },
      0,
      [],
      'bar',
      baseStyle,
    );
    expect(scalar.backgroundColor).to.have.length(1);

    const array = (el as any).paint.seriesToDataset(
      { label: 'array', data: [1], color: ['red'] },
      0,
      [],
      'bar',
      baseStyle,
    );
    expect(array.backgroundColor).to.have.length(1);

    const decorated = (el as any).paint.seriesToDataset(
      {
        label: 'decorated',
        data: [1],
        segmentColors: ['red'],
        pointColors: ['blue'],
      },
      0,
      [],
      'line',
      baseStyle,
    );
    expect(decorated.segment.borderColor({ p0DataIndex: 0 })).to.be.a('string');
    expect(decorated.pointBackgroundColor).to.have.length(1);

    const slice = (el as any).paint.seriesToDataset(
      { label: 'slice', data: [1, 2] },
      2,
      [],
      'pie',
      { ...baseStyle, borderColors: ['black'], fillColors: ['white'] },
    );
    expect(slice.backgroundColor).to.deep.equal(['white', 'white']);
    expect(slice.borderColor).to.deep.equal(['black', 'black']);

    const forced = (el as any).paint.seriesToDataset(
      { label: 'forced', data: [1, 2], color: ['red', 'blue'] },
      3,
      [],
      'bar',
      { ...baseStyle, forcedColors: true },
    );
    expect(forced.backgroundColor).to.deep.equal(['3:transparent', '3:transparent']);
  });

  it('measures a detached relative CSS length through its light-DOM probe', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.style.setProperty('--coverage-size', '1rem');
    expect((el as any).paint.styleNumber('--coverage-size', '--missing-size', 7)).to.be.greaterThan(0);
    expect(el.children).to.have.length(0);
  });

  it('rejects non-array and primitive annotation inputs', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    (el as any).annotations = { value: 1 };
    expect((el as any).paint.normalizedAnnotations()).to.deep.equal([]);
    (el as any).annotations = [42];
    expect((el as any).paint.normalizedAnnotations()).to.deep.equal([]);
  });

  it('uses axis aliases in both data-label callbacks and the formatter-first visual path', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stackTotals = true;
    el.stacked = true;
    el.datasets = [{ label: 'secondary', axis: 'y2', data: [2] }];
    const options = (el as any).canvas.datalabelsOptions({ tick: 'black' }, 'bar');
    expect(options.display({ datasetIndex: 0, dataIndex: 0 })).to.be.true;
    expect(options.formatter(2, { datasetIndex: 0, dataIndex: 0 })).to.equal('2');

    el.formatter = ({ value, surface }) => `${surface}:${value}`;
    expect((el as any).text.formatDataLabel(4)).to.equal('visual:4');
  });

  it('applies value bounds to a secondary vertical scale', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.min = 1;
    el.max = 9;
    el.datasets = [{ label: 'secondary', axis: 'y2', data: [2] }];
    const y2 = (el as any).buildConfig().options.scales.y2;
    expect(y2.min).to.equal(1);
    expect(y2.max).to.equal(9);
  });

  it('uses unsampled source indexes for current-peer hit-testing and keyboard datums', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" without-animation
      .labels=${['A']} .datasets=${[{ label: 'series', data: [5] }]}
    ></lr-chart>`);
    await waitUntil(() => !!el.chart, 'Chart.js initialized');
    const peer = el.chart!;
    const host = el as unknown as {
      model: {
        visualSeries: readonly number[] | undefined;
        visualRows: readonly number[] | undefined;
      };
      interaction: {
        handlePointClick(event: unknown, chart: unknown): void;
        chartDatums(): unknown[];
      };
    };
    host.model.visualSeries = undefined;
    host.model.visualRows = undefined;
    const details: unknown[] = [];
    el.addEventListener('lr-datum-activate', (event) => details.push(event.detail));
    const original = peer.getElementsAtEventForMode;
    peer.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 0 }];
    try {
      host.interaction.handlePointClick({}, peer);
      expect(details).to.deep.equal([{ datasetIndex: 0, index: 0, label: 'A', value: 5, kind: 'bar' }]);
      expect(host.interaction.chartDatums()).to.deep.equal([
        { datasetIndex: 0, index: 0, label: 'A', value: 5 },
      ]);

      host.interaction.handlePointClick({}, { getElementsAtEventForMode: peer.getElementsAtEventForMode });
      expect(details.length, 'a superseded peer cannot activate a datum').to.equal(1);
      el.remove();
      host.interaction.handlePointClick({}, peer);
      expect(details.length, 'a disconnected chart cannot activate a datum').to.equal(1);
    } finally {
      peer.getElementsAtEventForMode = original;
    }
  });

  it('covers remaining direct formatting and legend fallbacks', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = { data: { datasets: [{ data: [Number.NaN, 2] }] } };
    expect((el as any).interaction.datumAnnouncement(
      { datasetIndex: 9, index: 0, label: 'A', value: 1 },
      0,
      1,
    )).to.contain('Series');

    expect((el as any).canvas.legendValue(
      { datasetIndex: 0 },
      {},
    )).to.equal(2);

    el.valueFormatter = (value, context) => `${context}:${value}`;
    expect((el as any).canvas.tooltipLabel({ parsed: { x: 8 }, dataset: {} })).to.equal('tooltip:8');
    expect((el as any).text.formatExportValue(3)).to.equal('table:3');
    const legendText = document.createElement('span');
    render((el as any).surface.legendTextContent('point', 4, 1), legendText);
    expect(legendText.textContent).to.equal('point: legend:4');

    el.legendPosition = 'bottom';
    expect((el as any).legendPositionForLayout()).to.equal('bottom');
    el.legendPosition = 'auto';
    (el as any).autoLegendPosition = 'bottom';
    expect((el as any).legendGridPlacement()).to.equal('bottom');
    (el as any).autoLegendPosition = 'right';
    expect((el as any).legendGridPlacement()).to.equal('inline-end');
  });

  it('retains caller plugins without optional data labels and repairs malformed config plugins', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const plugin = { id: 'caller-plugin' };
    el.plugins = [plugin];
    expect((el as any).buildConfig().plugins).to.deep.equal([plugin]);

    el.config = { plugins: 'not-an-array' as unknown as never[] };
    expect((el as any).buildConfig().plugins).to.deep.equal([plugin]);

    const configured = { id: 'configured-plugin' };
    el.config = { plugins: [configured] };
    expect((el as any).buildConfig().plugins).to.deep.equal([configured, plugin]);
  });

  it('announces an explicit zoom discard and rejects an out-of-range legend toggle', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    let zoomed: unknown;
    el.addEventListener('lr-zoom', (event) => {
      zoomed = (event as CustomEvent).detail.zoomed;
    });
    (el as any).zoomed = true;
    (el as any).discardChart(true);
    expect(zoomed).to.be.false;

    el.datasets = [{ label: 'A', data: [1] }];
    (el as any).chart = { data: { datasets: [{}] } };
    expect(() => (el as any).toggleDataset(1)).to.not.throw();
  });
});

describe('bidi isolation of formatted labels', () => {
  const LRE = '\u202a';
  const RLE = '\u202b';
  const PDF = '\u202c';
  const BIDI_CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
  const rate = (value: number) => `${value} MiB/s`;



  interface RuntimeScale {
    position: string;
    ticks: { label: unknown }[];
    _pointLabels?: unknown[];
  }
  const runtime = (el: LyraChart) =>
    (el as unknown as { chart: { scales: Record<string, RuntimeScale>; tooltip: unknown } }).chart;

  it('embeds number-first ticks and titles in their own LTR order on an RTL canvas without moving the axis', async () => {
    const el = (await fixture(html`<lr-chart
      dir="rtl"
      type="line"
      x-label="Time"
      y-label="Rate (MiB/s)"
      .labels=${['9:00 AM', '10:00 AM', '11:00 AM']}
      .datasets=${[{ label: 'Throughput', data: [1, 2, 3] }]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    await waitUntil(() => runtime(el) != null, 'chart.js never initialized');
    const { scales } = runtime(el);
    expect(scales['y']!.position, 'the value axis stays at the logical start').to.equal('right');
    const valueTicks = scales['y']!.ticks.map((tick) => tick.label);
    expect(valueTicks.length).to.be.greaterThan(1);
    for (const label of valueTicks) {
      expect(label).to.be.a('string');
      expect((label as string).startsWith(LRE) && (label as string).endsWith(PDF), String(label)).to.equal(true);
      expect((label as string).slice(1, -1)).to.match(/^\d[\d.]* MiB\/s$/);
    }
    expect(scales['x']!.ticks.map((tick) => tick.label), 'chronological category order').to.deep.equal([
      `${LRE}9:00 AM${PDF}`,
      `${LRE}10:00 AM${PDF}`,
      `${LRE}11:00 AM${PDF}`,
    ]);
    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    expect(config.options.scales.y.title.text).to.equal(`${LRE}Rate (MiB/s)${PDF}`);
    expect(config.options.scales.x.title.text).to.equal(`${LRE}Time${PDF}`);
  });

  it('leaves an Arabic-script formatted tick in its own RTL direction on an RTL canvas', async () => {
    const unit = 'كيلوبايت';
    const el = (await fixture(html`<lr-chart
      dir="rtl"
      type="bar"
      .labels=${['أ', 'ب']}
      .datasets=${[{ label: 'حجم', data: [10, 20] }]}
      .formatter=${({ value }: { value: number }) => `${value} ${unit}`}
    ></lr-chart>`)) as LyraChart;
    await waitUntil(() => runtime(el) != null, 'chart.js never initialized');
    const labels = runtime(el).scales['y']!.ticks.map((tick) => tick.label as string);
    expect(labels.length).to.be.greaterThan(1);
    for (const label of labels) {
      expect(BIDI_CONTROLS.test(label), label).to.equal(false);
      expect(label.endsWith(unit)).to.equal(true);
    }
  });

  it('keeps LTR tick, title and point-label strings exactly as formatted', async () => {
    const el = (await fixture(html`<lr-chart
      type="line"
      y-label="Rate (MiB/s)"
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[{ label: 'Throughput', data: [1, 2] }]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    await waitUntil(() => runtime(el) != null, 'chart.js never initialized');
    const { scales } = runtime(el);
    expect(scales['y']!.position).to.equal('left');
    for (const tick of [...scales['y']!.ticks, ...scales['x']!.ticks]) {
      expect(BIDI_CONTROLS.test(String(tick.label)), String(tick.label)).to.equal(false);
    }
    expect(scales['x']!.ticks.map((tick) => tick.label)).to.deep.equal(['9:00 AM', '10:00 AM']);
    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    expect(config.options.scales.y.title.text).to.equal('Rate (MiB/s)');
  });

  it('isolates radar point labels on an RTL canvas', async () => {
    const el = (await fixture(html`<lr-chart
      dir="rtl"
      type="radar"
      .labels=${['9:00 AM', '10:00 AM', '11:00 AM']}
      .datasets=${[{ label: 'Throughput', data: [1, 2, 3] }]}
    ></lr-chart>`)) as LyraChart;
    await waitUntil(() => runtime(el) != null, 'chart.js never initialized');
    expect(runtime(el).scales['r']!._pointLabels).to.deep.equal([
      `${LRE}9:00 AM${PDF}`,
      `${LRE}10:00 AM${PDF}`,
      `${LRE}11:00 AM${PDF}`,
    ]);
  });

  it('isolates the drawn tooltip lines on an RTL canvas', async () => {
    const el = (await fixture(html`<lr-chart
      dir="rtl"
      type="bar"
      without-animation
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[{ label: 'Up', data: [1.5, 2.5] }]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    await waitUntil(() => runtime(el) != null, 'chart.js never initialized');
    const chart = runtime(el) as unknown as {
      tooltip: {
        setActiveElements(active: { datasetIndex: number; index: number }[], position: { x: number; y: number }): void;
        title: string[];
        body: { lines: string[] }[];
      };
      draw(): void;
    };
    chart.tooltip.setActiveElements([{ datasetIndex: 0, index: 0 }], { x: 10, y: 10 });
    chart.draw();
    await waitUntil(() => chart.tooltip.title[0]?.startsWith(LRE), 'the tooltip title was never isolated');
    expect(chart.tooltip.title).to.deep.equal([`${LRE}9:00 AM${PDF}`]);
    expect(chart.tooltip.body[0]!.lines).to.deep.equal([`${LRE}Up: 1.5 MiB/s${PDF}`]);
  });

  /** Drives the chart's own tooltip to the first datum and returns the drawn lines. */
  async function drawnTooltip(el: LyraChart): Promise<{ title: string[]; lines: string[] }> {
    await waitUntil(() => runtime(el) != null, 'chart.js never initialized');
    const chart = runtime(el) as unknown as {
      tooltip: {
        setActiveElements(active: { datasetIndex: number; index: number }[], position: { x: number; y: number }): void;
        title: string[];
        body: { lines: string[] }[];
      };
      draw(): void;
    };
    chart.tooltip.setActiveElements([{ datasetIndex: 0, index: 0 }], { x: 10, y: 10 });
    chart.draw();
    await waitUntil(() => chart.tooltip.body.length > 0, 'the tooltip never built its body');
    // One more draw proves the whole-line isolation is idempotent across redraws of one update.
    chart.draw();
    return { title: chart.tooltip.title, lines: chart.tooltip.body[0]!.lines };
  }

  /** Paints `text` as one line of an HTML paragraph in `direction`: the same bidi algorithm the
   *  canvas runs over a drawn string, but with Range rects to read the painted order from. */
  function paintedLine(text: string, direction: 'ltr' | 'rtl'): HTMLElement {
    const line = document.createElement('div');
    line.dir = direction;
    line.style.cssText = 'font: 16px sans-serif; white-space: pre; inline-size: max-content;';
    line.textContent = text;
    document.body.append(line);
    return line;
  }

  it('embeds a number-first tooltip value after an Arabic-script series label on an RTL canvas', async () => {
    const el = (await fixture(html`<lr-chart
      dir="rtl"
      type="bar"
      without-animation
      .labels=${['أ', 'ب']}
      .datasets=${[{ label: 'حجم', data: [1.5, 2.5] }]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    const { title, lines } = await drawnTooltip(el);
    expect(title, 'an Arabic title already reads RTL').to.deep.equal(['أ']);
    // The line reads RTL from its label, so it is not embedded as a whole; the value is.
    expect(lines).to.deep.equal([`حجم: ${LRE}1.5 MiB/s${PDF}`]);
    const drawn = paintedLine(lines[0]!, 'rtl');
    const bare = paintedLine('حجم: 1.5 MiB/s', 'rtl');
    try {
      expect(renderedBox(drawn, '1.5').left, 'number before unit').to.be.below(renderedBox(drawn, 'MiB/s').left);
      expect(renderedBox(drawn, 'حجم').left, 'the label stays at the RTL start').to.be.above(
        renderedBox(drawn, 'MiB/s').left,
      );
      expect(renderedBox(bare, '1.5').left, 'the unembedded line paints unit-first').to.be.above(
        renderedBox(bare, 'MiB/s').left,
      );
    } finally {
      drawn.remove();
      bare.remove();
    }
  });

  it('embeds a number-first tooltip value after an Arabic-script series label on an LTR canvas too', async () => {
    const el = (await fixture(html`<lr-chart
      type="bar"
      without-animation
      .labels=${['Mon', 'Tue']}
      .datasets=${[{ label: 'حجم', data: [1.5, 2.5] }]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    const { lines } = await drawnTooltip(el);
    // The RTL line needs a separate embedding for the value.
    expect(lines).to.deep.equal([`${RLE}حجم: ${LRE}1.5 MiB/s${PDF}${PDF}`]);
    const drawn = paintedLine(lines[0]!, 'ltr');
    try {
      expect(renderedBox(drawn, '1.5').left, 'number before unit').to.be.below(renderedBox(drawn, 'MiB/s').left);
    } finally {
      drawn.remove();
    }
  });

  it('keeps an LTR tooltip line exactly as formatted', async () => {
    const el = (await fixture(html`<lr-chart
      type="bar"
      without-animation
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[{ label: 'Up', data: [1.5, 2.5] }]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    const { title, lines } = await drawnTooltip(el);
    expect(title).to.deep.equal(['9:00 AM']);
    expect(lines).to.deep.equal(['Up: 1.5 MiB/s']);
  });

  it('embeds the value of a formatted canvas legend line against the legend direction', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.dir = 'rtl';
    el.datasets = [{ label: 'حجم', data: [1.5] }];
    el.formatter = ({ value }) => rate(value);
    const legendText = (chart: unknown) =>
      ((el as unknown as { canvas: { legendLabels(chart: unknown): { text: string }[] } }).canvas.legendLabels(chart))[0]!.text;
    // The canvas legend draws each line in its own canvas direction with no whole-line embedding.
    expect(legendText({})).to.equal(`حجم: ${LRE}1.5 MiB/s${PDF}`);
    // A caller-configured legend `textDirection` is the direction the line is drawn in.
    expect(legendText({ legend: { options: { textDirection: 'ltr' } } })).to.equal('حجم: 1.5 MiB/s');
  });

  it('isolates annotation labels on an RTL canvas and leaves LTR ones untouched', async () => {
    const annotations = [{ axis: 'y' as const, value: 2, label: 'Target 2 MiB/s' }];
    const rtl = (await fixture(html`<lr-chart dir="rtl" .annotations=${annotations}></lr-chart>`)) as LyraChart;
    const ltr = (await fixture(html`<lr-chart .annotations=${annotations}></lr-chart>`)) as LyraChart;
    const content = (el: LyraChart) =>
      ((el as unknown as { paint: { annotationOptions(): Record<string, { label?: { content: unknown } }> } })
        .paint.annotationOptions()['lr-annotation-0']!.label!.content);
    expect(content(rtl)).to.equal(`${LRE}Target 2 MiB/s${PDF}`);
    expect(content(ltr)).to.equal('Target 2 MiB/s');
  });

  it('isolates stack-total and point data labels on an RTL canvas', async () => {
    const el = (await fixture(html`<lr-chart
      dir="rtl"
      type="bar"
      data-labels
      .labels=${['9:00 AM']}
      .datasets=${[{ label: 'Up', data: [1.5] }]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    const formatter = config.options.plugins.datalabels.formatter as (value: unknown, context: unknown) => string;
    expect(formatter(1.5, { datasetIndex: 0, dataIndex: 0 })).to.equal(`${LRE}1.5 MiB/s${PDF}`);
  });

  it('isolates the formatted legend value and table cells in the DOM under dir="rtl"', async () => {
    const el = (await fixture(html`<lr-chart
      dir="rtl"
      type="bar"
      legend-display="value"
      with-data-table
      style="inline-size: 480px"
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[
        { label: 'Up', data: [1.5, 2.5] },
        { label: 'Down', data: [3.5, 4.5] },
      ]}
      .formatter=${({ value }: { value: number }) => rate(value)}
    ></lr-chart>`)) as LyraChart;
    await waitUntil(() => runtime(el) != null, 'chart.js never initialized');
    await el.updateComplete;
    const legendItems = [...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')];
    expect(legendItems.map((item) => item.textContent?.trim())).to.deep.equal(['Up: 4 MiB/s', 'Down: 8 MiB/s']);
    for (const item of legendItems) {
      const text = item.textContent?.trim() ?? '';
      const value = text.slice(text.indexOf(': ') + 2, text.indexOf(' MiB/s'));
      expect(renderedBox(item, value).left, `legend "${text}"`).to.be.below(renderedBox(item, 'MiB/s').left);
      expect(BIDI_CONTROLS.test(item.textContent ?? ''), 'legend accessible text').to.equal(false);
    }
    const cells = [...el.shadowRoot!.querySelectorAll('table td')];
    expect(cells.map((cell) => cell.textContent?.trim())).to.deep.equal([
      '1.5 MiB/s', '3.5 MiB/s', '2.5 MiB/s', '4.5 MiB/s',
    ]);
    for (const cell of cells) {
      const text = cell.textContent?.trim() ?? '';
      expect(renderedBox(cell, text.slice(0, 3)).left, `cell "${text}"`).to.be.below(
        renderedBox(cell, 'MiB/s').left,
      );
    }
    for (const header of el.shadowRoot!.querySelectorAll('table tbody th')) {
      const text = header.textContent?.trim() ?? '';
      expect(renderedBox(header, text.slice(0, text.indexOf(':'))).left, `row header "${text}"`).to.be.below(
        renderedBox(header, 'AM').left,
      );
    }
    expect(BIDI_CONTROLS.test(el.exportData('csv')), 'CSV export').to.equal(false);
  });
});
