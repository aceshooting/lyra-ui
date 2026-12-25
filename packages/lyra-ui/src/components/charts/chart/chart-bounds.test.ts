import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart, type LyraChartAnnotation, type LyraChartSeries } from '../../lr-chart.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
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

describe('bounded chart surface regressions', () => {
  it('drops malformed simplified dataset entries while retaining valid rendered series', async () => {
    const datasets = [
      null,
      undefined,
      42,
      { label: 'Empty series' },
      { label: 'Revenue', data: [7] },
    ] as unknown as readonly LyraChartSeries[];
    const el = (await fixture(html`<lr-chart
      with-data-table
      .labels=${['North']}
      .datasets=${datasets}
    ></lr-chart>`)) as LyraChart;

    await waitUntil(() => (el as any).chart != null, 'valid sibling series never rendered', {
      timeout: 5000,
    });

    expect(el.datasets.map((series) => series.label)).to.deep.equal(['Empty series', 'Revenue']);
    expect(el.shadowRoot!.querySelector('canvas')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="data-table"]')!.textContent).to.contain('Revenue');
    await expect(el).to.be.accessible();
  });

  it('takes bounded, clone-owned readonly snapshots for annotations/hiddenDatasets, matching lr-box-plot/lr-lite-chart', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const annotations: LyraChartAnnotation[] = [{ axis: 'y', value: 1, label: 'Target' }];
    const hiddenDatasets = [0];
    el.annotations = annotations;
    el.hiddenDatasets = hiddenDatasets;

    expect(el.annotations).to.not.equal(annotations);
    expect(Object.isFrozen(el.annotations)).to.be.true;
    expect(() => (el.annotations as unknown as LyraChartAnnotation[]).push({})).to.throw();

    expect(el.hiddenDatasets).to.not.equal(hiddenDatasets);
    expect(Object.isFrozen(el.hiddenDatasets)).to.be.true;
    expect(() => (el.hiddenDatasets as unknown as number[]).push(1)).to.throw();
  });

  it('normalizes hidden indexes from its owned snapshot without revisiting caller data', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const source = [0, 1, 1, -1, Number.NaN, '2'] as unknown as number[];
    el.hiddenDatasets = source;
    source[0] = 9;
    expect((el as any).canonicalHiddenDatasets()).to.deep.equal([0, 1, 1, -1]);
    expect((el as any).canonicalHiddenDatasets()).to.equal((el as any).canonicalHiddenDatasets());
  });

  it('projects descriptor-safe Chart.js inputs once while retaining valid siblings and opaque plugins', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const hostileSeries = {};
    Object.defineProperty(hostileSeries, 'data', {
      enumerable: true,
      get: () => {
        throw new Error('series getter must stay untouched');
      },
    });
    const validSeries = { label: 'Retained', data: [7] };
    el.datasets = [hostileSeries, validSeries] as unknown as readonly LyraChartSeries[];
    expect(() => (el as any).buildConfig()).not.to.throw();
    expect((el as any).buildConfig().data.datasets).to.have.length(1);
    expect((el as any).buildConfig().data.datasets[0].data).to.deep.equal([7]);

    const plugin = { id: 'opaque-chart-plugin' };
    const hostileConfig = {};
    Object.defineProperty(hostileConfig, 'type', {
      enumerable: true,
      get: () => {
        throw new Error('config getter must stay untouched');
      },
    });
    Object.defineProperty(hostileConfig, 'data', {
      enumerable: true,
      value: { labels: ['Source'], datasets: [validSeries] },
    });
    Object.defineProperty(hostileConfig, 'plugins', { enumerable: true, value: [plugin] });
    el.config = hostileConfig as unknown as typeof el.config;
    const config = (el as any).buildConfig();
    expect(config.data.labels).to.deep.equal(['Source']);
    expect(config.plugins).to.include(plugin);
  });

  it('replaces an admitted opaque config leaf without reflecting an enumerable throwing getter during the generated config merge', () => {
    class OpaqueTooltipConfiguration {}
    const opaqueTooltip = new OpaqueTooltipConfiguration();
    Object.defineProperty(opaqueTooltip, 'privateValue', {
      enumerable: true,
      get: () => {
        throw new Error('opaque configuration leaf must not be reflected during merge');
      },
    });
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = {
      options: {
        plugins: { tooltip: opaqueTooltip },
      },
    } as unknown as LyraChart['config'];

    expect(() => (el as unknown as { buildConfig(): unknown }).buildConfig()).not.to.throw();
    const config = (el as unknown as {
      buildConfig(): { options: { plugins: { tooltip: unknown } } };
    }).buildConfig();
    expect(config.options.plugins.tooltip).to.equal(opaqueTooltip);
  });

  it('drops a label array revoked during descriptor admission instead of reclassifying it while building', () => {
    let revoke: () => void;
    const revocable = Proxy.revocable(['North'], {
      getOwnPropertyDescriptor(target, property) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, property);
        if (property === 'length') revoke();
        return descriptor;
      },
    });
    revoke = revocable.revoke;
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = revocable.proxy as unknown as string[];

    expect(() => (el as unknown as { buildConfig(): unknown }).buildConfig()).not.to.throw();
    const config = (el as unknown as {
      buildConfig(): { data: { labels: unknown[] } };
    }).buildConfig();
    expect(config.data.labels).to.deep.equal([]);
  });

  it('drops opaque config.data dataset rows while retaining safe rows and their opaque Chart.js leaves', () => {
    class OpaqueDataset {}
    class OpaqueColor {}
    const opaqueRow = new OpaqueDataset();
    Object.defineProperties(opaqueRow, {
      label: {
        enumerable: true,
        get: () => {
          throw new Error('opaque config dataset labels must not be read');
        },
      },
      data: {
        enumerable: true,
        get: () => {
          throw new Error('opaque config dataset data must not be read');
        },
      },
    });
    const opaqueColor = new OpaqueColor();
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = {
      data: {
        labels: ['North'],
        datasets: [
          opaqueRow,
          { label: 'Retained', data: [7], noTooltip: true, backgroundColor: opaqueColor },
        ],
      },
    } as unknown as LyraChart['config'];

    let description = '';
    expect(() => {
      description = (el as unknown as { surface: { chartDescription(): string } }).surface.chartDescription();
    }).not.to.throw();
    const config = (el as unknown as {
      buildConfig(): { data: { datasets: Array<Record<string, unknown>> } };
    }).buildConfig();
    expect(config.data.datasets).to.have.length(1);
    expect(config.data.datasets[0]!['label']).to.equal('Retained');
    expect(config.data.datasets[0]!['backgroundColor']).to.equal(opaqueColor);
    expect(description).to.contain('Retained');
  });

  it('preserves opaque config datum identity for Chart.js while later summaries use its admitted snapshot', () => {
    class OpaqueDatum {
      y = 3;
    }
    const datum = new OpaqueDatum();
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = {
      data: { labels: ['North'], datasets: [{ label: 'Retained', data: [datum] }] },
    } as unknown as LyraChart['config'];
    Object.defineProperty(datum, 'y', {
      enumerable: true,
      get: () => {
        throw new Error('opaque Chart.js datum must not be re-read after admission');
      },
    });

    const config = (el as unknown as {
      buildConfig(): { data: { datasets: Array<{ data: unknown[] }> } };
    }).buildConfig();
    expect(config.data.datasets[0]!.data[0] === datum).to.be.true;
    expect((el as unknown as { surface: { chartDescription(): string } }).surface.chartDescription()).to.contain('3');
  });

  it('captures a partial opaque config datum through each descriptor only once', () => {
    class OpaqueDatum {}
    let yReads = 0;
    const datum = new Proxy(new OpaqueDatum(), {
      getOwnPropertyDescriptor(target, property) {
        if (property === 'y') {
          yReads += 1;
          if (yReads > 1) {
            throw new Error('partial config datum must not be reflected twice');
          }
          return {
            configurable: true,
            enumerable: true,
            value: 3,
            writable: true,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, property);
      },
    });
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = {
      data: { labels: ['North'], datasets: [{ label: 'Retained', data: [datum] }] },
    } as unknown as LyraChart['config'];

    expect(yReads).to.equal(1);
    expect((el as unknown as { surface: { chartDescription(): string } }).surface.chartDescription()).to.contain('3');
  });

  it('keeps an admitted opaque datum snapshot when appendData clones a config dataset', () => {
    class OpaqueDatum {
      y = 3;
    }
    const datum = new OpaqueDatum();
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = {
      data: { labels: ['North'], datasets: [{ label: 'Retained', data: [datum] }] },
    } as unknown as LyraChart['config'];
    Object.defineProperty(datum, 'y', {
      enumerable: true,
      get: () => {
        throw new Error('admitted config datum must not be re-read while appending');
      },
    });

    expect(() => el.appendData('Later', [4])).not.to.throw();
    const config = (el as unknown as {
      buildConfig(): { data: { datasets: Array<{ data: unknown[] }> } };
    }).buildConfig();
    expect(config.data.datasets[0]!.data[0] === datum).to.be.true;
    expect((el as unknown as { surface: { chartDescription(): string } }).surface.chartDescription()).to.contain('3');
  });

  it('keeps keyboard and legend reads on an admitted snapshot instead of a shallow Chart.js clone', () => {
    class OpaqueDatum {
      y = 3;
    }
    const datum = new OpaqueDatum();
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = {
      data: { labels: ['North'], datasets: [{ label: 'Retained', data: [datum] }] },
    } as unknown as LyraChart['config'];
    Object.defineProperty(datum, 'y', {
      enumerable: true,
      get: () => {
        throw new Error('runtime dataset clone must not re-read an admitted datum');
      },
    });
    const runtimeClone = { data: { labels: ['North'], datasets: [{ data: [datum] }] } };
    (el as unknown as { chart: unknown }).chart = runtimeClone;

    const datums = (el as unknown as { interaction: { chartDatums(): Array<{ value: unknown }> } }).interaction.chartDatums();
    expect(datums).to.have.length(1);
    expect((el as unknown as { text: { datumDisplayValue(value: unknown): string } }).text.datumDisplayValue(
      datums[0]!.value,
    )).to.equal('3');
    expect((el as unknown as {
      canvas: { legendValue(item: unknown, chart: unknown): unknown; };
    }).canvas.legendValue({ datasetIndex: 0 }, runtimeClone)).to.equal(3);
  });

  it('fails closed for out-of-range Chart.js callback indexes', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['North'];
    el.datasets = [{ label: 'Retained', data: [3] }];
    el.dataLabels = true;

    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    const filter = config.options.plugins.tooltip.filter as (item: unknown) => boolean;
    const dataLabels = (el as unknown as {
      canvas: {
        datalabelsOptions(theme: { tick: string }, type: 'bar'): {
          display(context: unknown): boolean;
          formatter(value: unknown, context: unknown): string;
        };
      };
    }).canvas.datalabelsOptions({ tick: 'black' }, 'bar');
    let activations = 0;
    el.addEventListener('lr-datum-activate', () => {
      activations += 1;
    });

    expect(filter({ datasetIndex: 999 })).to.equal(false);
    expect(dataLabels.display({ datasetIndex: 0, dataIndex: 999 })).to.equal(false);
    expect(dataLabels.formatter(3, { datasetIndex: 999, dataIndex: 0 })).to.equal('');
    expect((el as unknown as {
      canvas: { legendValue(item: unknown, chart: unknown): unknown; };
    }).canvas.legendValue({ datasetIndex: 0, index: 999 }, {})).to.equal(undefined);
    let hit = { datasetIndex: 999, index: 0 };
    (el as unknown as {
      interaction: { handlePointClick(event: unknown, chart: unknown): void; };
    }).interaction.handlePointClick({}, {
      getElementsAtEventForMode: () => [hit],
    });
    hit = { datasetIndex: 0, index: 999 };
    (el as unknown as {
      interaction: { handlePointClick(event: unknown, chart: unknown): void; };
    }).interaction.handlePointClick({}, {
      getElementsAtEventForMode: () => [hit],
    });
    expect(activations).to.equal(0);
  });

  it('keeps sampled keyboard and legend row indexes aligned with canonical source rows', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = Array.from({ length: 1_001 }, (_, index) => `Category ${index}`);
    el.datasets = [{
      label: 'Retained',
      data: Array.from({ length: 1_001 }, (_, index) => index + 1_000),
    }];
    (el as unknown as { buildConfig(): unknown }).buildConfig();

    const datums = (el as unknown as {
      interaction: { chartDatums(): Array<{ index: number; label: string | undefined; value: unknown }>; };
    }).interaction.chartDatums();
    expect(datums).to.have.length(1_000);
    const middleDatum = datums.find((datum) => datum.index === 501);
    expect(middleDatum?.label).to.equal('Category 501');
    expect(middleDatum?.value).to.equal(1_501);
    const lastDatum = datums.find((datum) => datum.index === 1_000);
    expect(lastDatum?.label).to.equal('Category 1000');
    expect(lastDatum?.value).to.equal(2_000);
    expect((el as unknown as {
      canvas: { legendValue(item: unknown, chart: unknown): unknown; };
    }).canvas.legendValue({ datasetIndex: 0, index: 999 }, {})).to.equal(2_000);
    expect((el as unknown as {
      canvas: { legendValue(item: unknown, chart: unknown): unknown; };
    }).canvas.legendValue({ datasetIndex: 0 }, {})).to.equal(datums.reduce((sum, datum) => sum + Number(datum.value), 0));
  });

  it('fails closed on hostile Chart.js runtime and callback records', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['North'];
    el.datasets = [{ label: 'Retained', data: [3] }];
    const runtime = {};
    Object.defineProperty(runtime, 'data', {
      get: () => {
        throw new Error('runtime chart data must be read through a descriptor');
      },
    });
    (el as unknown as { chart: unknown }).chart = runtime;

    expect(() => (el as unknown as { model: { applyDatasetVisibility(): void } }).model.applyDatasetVisibility()).not.to.throw();
    expect(() => (el as unknown as { interaction: { chartDatums(): unknown } }).interaction.chartDatums()).not.to.throw();
    (el as unknown as { chart: unknown }).chart = undefined;

    const metadata = {};
    Object.defineProperty(metadata, 'hidden', {
      set: () => {
        throw new Error('runtime metadata writes must not interrupt a redraw');
      },
    });
    const visibilityChart = {
      data: { datasets: [{}] },
      getDatasetMeta: () => metadata,
      setDatasetVisibility: () => {
        throw new Error('runtime visibility writes must not interrupt a redraw');
      },
    };
    (el as unknown as { chart: unknown }).chart = visibilityChart;
    expect(() => (el as unknown as { model: { applyDatasetVisibility(): void } }).model.applyDatasetVisibility()).not.to.throw();
    el.hiddenDatasets = [0];
    expect(() => (el as unknown as { model: { applyDatasetVisibility(): void } }).model.applyDatasetVisibility()).not.to.throw();
    (el as unknown as { chart: unknown }).chart = undefined;

    const hit = {};
    Object.defineProperty(hit, 'datasetIndex', {
      get: () => {
        throw new Error('point hit indexes must be read through descriptors');
      },
    });
    const clickedChart = {
      getElementsAtEventForMode: () => [hit],
    };
    expect(() =>
      (el as unknown as {
        interaction: { handlePointClick(event: unknown, chart: unknown): void; };
      }).interaction.handlePointClick({}, clickedChart),
    ).not.to.throw();

    const labels = (el as unknown as {
      canvas: { legendLabels(chart: unknown): unknown[]; };
    }).canvas.legendLabels(runtime);
    expect(labels).to.have.length(1);

    const legendItem = {};
    Object.defineProperties(legendItem, {
      datasetIndex: {
        get: () => {
          throw new Error('legend dataset indexes must be read through descriptors');
        },
      },
      index: {
        get: () => {
          throw new Error('legend item indexes must be read through descriptors');
        },
      },
    });
    let legendValue: unknown;
    expect(() => {
      legendValue = (el as unknown as {
        canvas: { legendValue(item: unknown, chart: unknown): unknown; };
      }).canvas.legendValue(legendItem, { data: { datasets: [{ data: [3] }] } });
    }).not.to.throw();
    expect(legendValue).to.equal(undefined);

    const tooltipContext = {};
    Object.defineProperties(tooltipContext, {
      parsed: {
        get: () => {
          throw new Error('tooltip parsed values must be read through descriptors');
        },
      },
      raw: {
        get: () => {
          throw new Error('tooltip raw values must be read through descriptors');
        },
      },
      dataset: {
        get: () => {
          throw new Error('tooltip datasets must be read through descriptors');
        },
      },
    });
    expect(() =>
      (el as unknown as { canvas: { tooltipLabel(context: unknown): unknown } }).canvas.tooltipLabel(tooltipContext),
    ).not.to.throw();

    const filter = (el as unknown as { buildConfig(): any }).buildConfig()
      .options.plugins.tooltip.filter as (item: unknown) => boolean;
    const tooltipItem = {};
    Object.defineProperty(tooltipItem, 'datasetIndex', {
      get: () => {
        throw new Error('tooltip dataset indexes must be read through descriptors');
      },
    });
    expect(() => filter(tooltipItem)).not.to.throw();
    expect(filter(tooltipItem)).to.equal(false);

    el.dataLabels = true;
    const dataLabels = (el as unknown as {
      canvas: {
        datalabelsOptions(theme: { tick: string }, type: 'bar'): {
          display(context: unknown): boolean;
          formatter(value: unknown, context: unknown): string;
        };
      };
    }).canvas.datalabelsOptions({ tick: 'black' }, 'bar');
    const dataLabelsContext = {};
    Object.defineProperties(dataLabelsContext, {
      datasetIndex: {
        get: () => {
          throw new Error('data-label dataset indexes must be read through descriptors');
        },
      },
      dataIndex: {
        get: () => {
          throw new Error('data-label row indexes must be read through descriptors');
        },
      },
    });
    expect(dataLabels.display(dataLabelsContext)).to.equal(false);
    expect(dataLabels.formatter(3, dataLabelsContext)).to.equal('');
  });

  it('retains an admitted opaque config plugin without re-reading an id revoked after admission', () => {
    let revoke: () => void;
    const revocable = Proxy.revocable({ id: 'retained-plugin' }, {
      getOwnPropertyDescriptor(target, property) {
        const descriptor = Reflect.getOwnPropertyDescriptor(target, property);
        if (property === 'id') revoke();
        return descriptor;
      },
    });
    revoke = revocable.revoke;
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = { plugins: [revocable.proxy] } as unknown as LyraChart['config'];

    const config = (el as unknown as {
      buildConfig(): { plugins: readonly unknown[] };
    }).buildConfig();
    expect(config.plugins.length).to.equal(1);
    expect(config.plugins[0] === revocable.proxy).to.be.true;
  });

  it('does not allow caller-visible series markers to forge canonical descriptor provenance', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.datasets = [{ label: 'Admitted', data: [1] }];
    const symbols = Object.getOwnPropertySymbols(el.datasets[0]!);
    const forged: Record<PropertyKey, unknown> = { label: 'Forged' };
    for (const symbol of symbols) {
      Object.defineProperty(forged, symbol, Object.getOwnPropertyDescriptor(el.datasets[0]!, symbol)!);
    }
    Object.defineProperty(forged, 'data', {
      enumerable: true,
      get: () => {
        throw new Error('forged series data must be projected rather than trusted');
      },
    });

    expect(symbols).to.deep.equal([]);
    el.datasets = [forged] as unknown as readonly LyraChartSeries[];
    const config = (el as unknown as {
      buildConfig(): { data: { datasets: unknown[] } };
    }).buildConfig();
    expect(config.data.datasets).to.deep.equal([]);
  });

  it('projects Chart.js callback labels through descriptors rather than a peer getter', () => {
    const dataset = { data: [3] };
    Object.defineProperty(dataset, 'label', {
      enumerable: true,
      get: () => {
        throw new Error('Chart.js callback labels must not be read through a getter');
      },
    });
    const el = document.createElement('lr-chart') as LyraChart;
    el.valueFormatter = (value, surface) => `${surface}:${value}`;
    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    const tooltip = config.options.plugins.tooltip.callbacks.label as (context: unknown) => unknown;
    const legend = config.options.plugins.legend.labels.generateLabels as (chart: unknown) => unknown[];

    expect(() => tooltip({ parsed: { y: 3 }, dataset })).not.to.throw();
    expect(tooltip({ parsed: { y: 3 }, dataset })).to.equal('tooltip:3');
    expect(() => legend({ data: { datasets: [dataset] } })).not.to.throw();
  });

  it('projects a structured legend position through own data descriptors', () => {
    const position = {};
    Object.defineProperty(position, 'x', {
      enumerable: true,
      get: () => {
        throw new Error('legend position getters must not be read');
      },
    });
    const el = document.createElement('lr-chart') as LyraChart;
    el.legendPosition = position as LyraChart['legendPosition'];

    expect(() => (el as unknown as { buildConfig(): unknown }).buildConfig()).not.to.throw();
    const config = (el as unknown as {
      buildConfig(): { options: { plugins: { legend: { position: unknown } } } };
    }).buildConfig();
    expect(config.options.plugins.legend.position).to.equal('top');
  });

  it('keeps public data identities while all later chart reads use canonical descriptors', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const data = [3];
    const points = [{ x: 1, y: 3 }];
    const labels = new Array<string>(1);
    Object.defineProperty(labels, '0', {
      enumerable: true,
      get: () => {
        throw new Error('labels must not be re-read');
      },
    });
    const annotations = [{}];
    Object.defineProperty(annotations[0]!, 'value', {
      enumerable: true,
      get: () => {
        throw new Error('annotation must not be re-read');
      },
    });
    const hidden = new Array<number>(1);
    Object.defineProperty(hidden, '0', {
      enumerable: true,
      get: () => {
        throw new Error('hidden index must not be re-read');
      },
    });
    el.labels = labels;
    el.datasets = [{ label: 'Safe', data }, { label: 'Point', points }];
    el.annotations = annotations as unknown as readonly LyraChartAnnotation[];
    // The accessor-backed index cannot be copied, so the boundary reports the dropped entry.
    expectDevWarning(collectionTruncationWarningKey('lr-chart', 'hiddenDatasets'));
    el.hiddenDatasets = hidden;

    Object.defineProperty(data, '0', {
      enumerable: true,
      get: () => {
        throw new Error('data must not be re-read after admission');
      },
    });
    Object.defineProperty(points, '0', {
      enumerable: true,
      get: () => {
        throw new Error('points must not be re-read after admission');
      },
    });

    expect(el.datasets[0]!.data).to.equal(data);
    expect(el.datasets[1]!.points).to.equal(points);
    expect(() => (el as any).surface.chartDescription()).not.to.throw();
    expect(() => (el as any).paint.normalizedAnnotations()).not.to.throw();
    expect(() => (el as any).model.effectiveHiddenDatasetIndexes()).not.to.throw();
    let normalized = (el as any).buildConfig();
    expect(normalized.data.labels).to.deep.equal(['']);
    expect(normalized.data.datasets[0].data).to.deep.equal([3]);
    expect(normalized.data.datasets[1].data).to.deep.equal([{ x: 1, y: 3 }]);
    expect(() => el.appendData('Later', [4])).not.to.throw();
    normalized = (el as any).buildConfig();
    expect(normalized.data.datasets[0].data).to.deep.equal([3, 4]);
    expect(normalized.data.datasets[1].data).to.deep.equal([{ x: 1, y: 3 }]);

    const context = document.createElement('canvas').getContext('2d')!;
    const gradient = context.createLinearGradient(0, 0, 1, 1);
    const callback = (): string => 'opaque callback identity';
    const options: Record<string, unknown> = {
      plugins: { tooltip: { backgroundColor: gradient, callbacks: { label: callback } } },
    };
    options['self'] = options;
    el.config = { options } as never;
    const config = (el as any).buildConfig();
    expect(config.options.plugins.tooltip.backgroundColor).to.equal(gradient);
    expect(config.options.plugins.tooltip.callbacks.label).to.equal(callback);
    expect(config.options.self).to.equal(undefined);

    const configLabels = new Array<string>(1);
    Object.defineProperty(configLabels, '0', {
      enumerable: true,
      get: () => {
        throw new Error('config labels must not be re-read');
      },
    });
    const configDataset = { data: [1] };
    Object.defineProperties(configDataset, {
      label: {
        enumerable: true,
        get: () => {
          throw new Error('config dataset label must not be re-read');
        },
      },
      noTooltip: {
        enumerable: true,
        get: () => {
          throw new Error('config noTooltip must not be re-read');
        },
      },
    });
    el.config = {
      data: { labels: configLabels, datasets: [configDataset] },
    } as never;
    let tooltipVisible = false;
    expect(() => {
      const projected = (el as any).buildConfig();
      (el as any).surface.chartDescription();
      tooltipVisible = projected.options.plugins.tooltip.filter({ datasetIndex: 0 });
    }).not.to.throw();
    expect(tooltipVisible).to.be.true;
  });

  it('normalizes invalid closed-set and nested numeric writes before building peer config', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    (el as unknown as { grid: string }).grid = 'diagonal';
    (el as unknown as { legendPosition: string }).legendPosition = 'sideways';
    el.datasets = [{
      label: 'points',
      points: [{ x: Number.NaN, y: 2 }, { x: 1, y: 2, r: Number.POSITIVE_INFINITY }],
      width: Number.POSITIVE_INFINITY,
      pointRadius: [Number.NaN, -1, 3],
    }];

    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    expect(config.options.scales.x.grid.display).to.be.true;
    expect(config.options.scales.y.grid.display).to.be.true;
    expect(config.options.plugins.legend.position).to.equal('top');
    expect(config.data.datasets[0].data).to.deep.equal([null, { x: 1, y: 2 }]);
    expect(config.data.datasets[0].pointRadius.every((value: number) => Number.isFinite(value) && value >= 0)).to.be.true;
    expect(Number.isFinite(config.data.datasets[0].borderWidth)).to.be.true;
  });

  it('bounds both simplified and raw visual data while retaining raw export fidelity', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = Array.from({ length: 2_000 }, (_, index) => `L${index}`);
    el.datasets = [{ label: 'series', data: el.labels.map((_, index) => index) }];
    // The plot width can lower the bound further.
    expect((el as unknown as { buildConfig(): any }).buildConfig().data.labels.length).to.be.within(100, 1_000);

    const rawLabels = Array.from({ length: 1_500 }, (_, index) => `R${index}`);
    el.config = { data: { labels: rawLabels, datasets: [{ label: 'raw', data: rawLabels }] } };
    const raw = (el as unknown as { buildConfig(): any }).buildConfig().data;
    expect(raw.labels.length).to.be.at.most(1000);
    expect(raw.labels[0]).to.equal('R0');
    expect(raw.labels.at(-1)).to.equal('R1499');
    expect(el.exportData('csv')).to.contain('R1499');
  });

  it('exposes renderChart and emits the normalized datum event before the point event', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    let renders = 0;
    (el as unknown as { drawIfVisible(): void }).drawIfVisible = () => { renders += 1; };
    const order: string[] = [];
    let detail: unknown;
    el.addEventListener('lr-datum-activate', (event) => {
      order.push('datum');
      detail = (event as CustomEvent).detail;
    });
    el.addEventListener('lr-point-activate', () => order.push('point'));

    el.renderChart();
    (el as unknown as { interaction: { activateDatum(value: unknown): void } }).interaction.activateDatum({
      datasetIndex: 0,
      index: 1,
      label: 'B',
      value: 2,
    });

    expect(renders).to.equal(1);
    expect(order).to.deep.equal(['datum', 'point']);
    expect(detail).to.deep.equal({ datasetIndex: 0, index: 1, label: 'B', value: 2, kind: 'bar' });
  });

  it('responds to live reduced-motion changes and releases the query listener', async () => {
    // Let earlier tests' removed charts finish their deferred release of the shared watcher.
    await Promise.resolve();
    const originalMatchMedia = window.matchMedia;
    let listener: ((event: MediaQueryListEvent) => void) | undefined;
    let removals = 0;
    let reduced = false;
    window.matchMedia = ((query: string) => ({
      get matches() { return reduced; },
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener(_type: string, callback: EventListenerOrEventListenerObject) {
        if (query === '(prefers-reduced-motion: reduce)') {
          listener = callback as (event: MediaQueryListEvent) => void;
        }
      },
      removeEventListener() {
        if (query === '(prefers-reduced-motion: reduce)') removals += 1;
      },
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    const el = document.createElement('lr-chart') as LyraChart;
    try {
      let draws = 0;
      (el as unknown as { drawIfVisible(): void }).drawIfVisible = () => { draws += 1; };
      document.body.append(el);
      const before = draws;
      reduced = true;
      listener?.({ matches: true, media: '(prefers-reduced-motion: reduce)' } as MediaQueryListEvent);
      expect(draws).to.equal(before + 1);
      el.remove();
      // A genuine disconnect releases a microtask later; a same-task move keeps the listener.
      await Promise.resolve();
      expect(removals).to.be.greaterThan(0);
    } finally {
      el.remove();
      window.matchMedia = originalMatchMedia;
    }
  });

  it('ignores a stale reduced-motion change event that arrives after disconnect', () => {
    const originalMatchMedia = window.matchMedia;
    let listener: ((event: MediaQueryListEvent) => void) | undefined;
    let reduced = false;
    window.matchMedia = ((query: string) => ({
      get matches() { return reduced; },
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener(_type: string, callback: EventListenerOrEventListenerObject) {
        if (query === '(prefers-reduced-motion: reduce)') {
          listener = callback as (event: MediaQueryListEvent) => void;
        }
      },
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    const el = document.createElement('lr-chart') as LyraChart;
    try {
      let draws = 0;
      (el as unknown as { drawIfVisible(): void }).drawIfVisible = () => { draws += 1; };
      document.body.append(el);
      expect(listener, 'the watcher must have registered a change listener while connected').to.be.a(
        'function',
      );
      el.remove();
      const before = draws;
      reduced = true;
      listener?.({ matches: true, media: '(prefers-reduced-motion: reduce)' } as MediaQueryListEvent);
      expect(draws, 'a stale listener firing after disconnect must not trigger a redraw').to.equal(
        before,
      );
    } finally {
      el.remove();
      window.matchMedia = originalMatchMedia;
    }
  });

  it('ignores a stale visibility callback after reconnecting with a new observer', async () => {
    const OriginalObserver = window.IntersectionObserver;
    const callbacks: IntersectionObserverCallback[] = [];
    class TestObserver {
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
      constructor(callback: IntersectionObserverCallback) { callbacks.push(callback); }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] { return []; }
    }
    window.IntersectionObserver = TestObserver as unknown as typeof IntersectionObserver;
    const el = document.createElement('lr-chart') as LyraChart;
    try {
      document.body.append(el);
      el.remove();
      // A genuine disconnect, not a same-task move (which keeps the first observer).
      await Promise.resolve();
      document.body.append(el);
      (el as unknown as { visible: boolean }).visible = true;
      callbacks[0]?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect((el as unknown as { visible: boolean }).visible).to.be.true;
      callbacks[1]?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect((el as unknown as { visible: boolean }).visible).to.be.false;
    } finally {
      el.remove();
      window.IntersectionObserver = OriginalObserver;
    }
  });
});

testLegendVisibilityEvents('chart', async (controlledHidden = false) => {
  const element = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  element.labels = ['A'];
  element.datasets = [{ label: 'Revenue', data: [1] }];
  element.hiddenDatasets = controlledHidden ? [0] : undefined;
  await element.updateComplete;
  return element;
});
