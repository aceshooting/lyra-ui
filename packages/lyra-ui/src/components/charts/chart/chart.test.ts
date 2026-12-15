import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedChartTextBox as renderedBox } from '../../../../test/chart-rendered-box.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout, nextFrame, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { render } from 'lit';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import {
  seriesPalette,
  LyraChart,
  type LyraChartAnnotation,
  type LyraChartSeries,
  type LyraSpatialChartSource,
} from '../../lr-chart.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import {
  loadChartAndZoom,
  loadChartJsWithDataLabelsResult,
  loadChartJsWithZoomResult,
} from './chart-feature-loader.js';
import { loadChartJs } from './chart-core-loader.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import {
  bidiStyles,
  canvasSentence,
  canvasTextDirection,
  firstStrongDirection,
  isolateCanvasLabel,
  isolateCanvasText,
  isolatedMessage,
  isolateHtml,
  isolateScaleTickLabels,
  isolateTooltipLines,
} from './chart-bidi.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE, type AnnouncementSinkController } from '../../../internal/announcer.js';
import type { LyraSkeleton } from '../../overlays/skeleton/skeleton.class.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { resolveLyraLocale } from '../../../localization.js';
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

function announcementSink(
  doc: Document = document,
  politeness: 'polite' | 'assertive' = 'polite',
): HTMLElement | null {
  return doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
}

function announcementTexts(
  doc: Document = document,
  politeness: 'polite' | 'assertive' = 'polite',
): string[] {
  const sink = announcementSink(doc, politeness);
  return sink ? Array.from(sink.children).map((child) => child.textContent ?? '') : [];
}

function mediaQueryList(media: string, matches: boolean): MediaQueryList {
  return {
    matches,
    media,
    onchange: null,
    addEventListener(): void {},
    removeEventListener(): void {},
    addListener(): void {},
    removeListener(): void {},
    dispatchEvent: () => true,
  };
}

it('shows a loading skeleton and aria-busy while chart.js loads, then swaps to the canvas', async () => {
  const container = await fixture(html`<div></div>`);
  const el = document.createElement('lr-chart') as LyraChart;
  el.strings = { loading: 'Diagramm wird geladen' };
  // The first render is the loading branch, and the peer replaces it only after that update and
  // its lazy skeleton registration settle. The first update itself can wait a task for the token
  // layer, so neither awaiting updateComplete nor a fixed number of microtask turns lands on it
  // reliably: resume straight after the first update instead.
  const firstRender = new Promise<void>((resolve) => {
    let seen = false;
    el.addController({ hostUpdated: () => { if (!seen) { seen = true; queueMicrotask(resolve); } } });
  });
  container.append(el);
  await firstRender;
  expect(el.hasUpdated).to.equal(true);
  const skeleton = el.shadowRoot!.querySelector('lr-skeleton') as LyraSkeleton | null;
  expect(skeleton !== null, 'the loading render must contain a skeleton').to.equal(true);

  expect(el.getAttribute('aria-busy')).to.equal('true');
  expect(skeleton!.announce).to.be.false;
  expect(skeleton!.hasAttribute('role')).to.be.false;
  expect(
    el.shadowRoot!.querySelectorAll(
      '[role="status"], [role="alert"], [aria-live]:not([aria-live="off"])',
    ).length,
  ).to.equal(0);
  const loadingLabel = el.shadowRoot!.querySelector('.sr-only') as HTMLElement | null;
  expect(loadingLabel !== null, 'the parent must retain a non-live loading label').to.be.true;
  expect(loadingLabel!.textContent).to.equal('Diagramm wird geladen');
  expect(loadingLabel!.hasAttribute('role')).to.be.false;
  expect(loadingLabel!.hasAttribute('aria-live')).to.be.false;
  expect((el.shadowRoot!.querySelector('canvas')) == null).to.equal(true);

  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized', { timeout: 5000 });

  expect(el.getAttribute('aria-busy')).to.equal('false');
  expect((el.shadowRoot!.querySelector('lr-skeleton')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('canvas')) != null).to.equal(true);
});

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
      description = (el as unknown as { chartDescription(): string }).chartDescription();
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
    expect((el as unknown as { chartDescription(): string }).chartDescription()).to.contain('3');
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
    expect((el as unknown as { chartDescription(): string }).chartDescription()).to.contain('3');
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
    expect((el as unknown as { chartDescription(): string }).chartDescription()).to.contain('3');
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

    const datums = (el as unknown as { chartDatums(): Array<{ value: unknown }> }).chartDatums();
    expect(datums).to.have.length(1);
    expect((el as unknown as { datumDisplayValue(value: unknown): string }).datumDisplayValue(
      datums[0]!.value,
    )).to.equal('3');
    expect((el as unknown as {
      legendValue(item: unknown, chart: unknown): unknown;
    }).legendValue({ datasetIndex: 0 }, runtimeClone)).to.equal(3);
  });

  it('fails closed for out-of-range Chart.js callback indexes', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['North'];
    el.datasets = [{ label: 'Retained', data: [3] }];
    el.dataLabels = true;

    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    const filter = config.options.plugins.tooltip.filter as (item: unknown) => boolean;
    const dataLabels = (el as unknown as {
      datalabelsOptions(theme: { tick: string }, type: 'bar'): {
        display(context: unknown): boolean;
        formatter(value: unknown, context: unknown): string;
      };
    }).datalabelsOptions({ tick: 'black' }, 'bar');
    let activations = 0;
    el.addEventListener('lr-datum-activate', () => {
      activations += 1;
    });

    expect(filter({ datasetIndex: 999 })).to.equal(false);
    expect(dataLabels.display({ datasetIndex: 0, dataIndex: 999 })).to.equal(false);
    expect(dataLabels.formatter(3, { datasetIndex: 999, dataIndex: 0 })).to.equal('');
    expect((el as unknown as {
      legendValue(item: unknown, chart: unknown): unknown;
    }).legendValue({ datasetIndex: 0, index: 999 }, {})).to.equal(undefined);
    let hit = { datasetIndex: 999, index: 0 };
    (el as unknown as {
      handlePointClick(event: unknown, chart: unknown): void;
    }).handlePointClick({}, {
      getElementsAtEventForMode: () => [hit],
    });
    hit = { datasetIndex: 0, index: 999 };
    (el as unknown as {
      handlePointClick(event: unknown, chart: unknown): void;
    }).handlePointClick({}, {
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
      chartDatums(): Array<{ index: number; label: string | undefined; value: unknown }>;
    }).chartDatums();
    expect(datums).to.have.length(1_000);
    const middleDatum = datums.find((datum) => datum.index === 501);
    expect(middleDatum?.label).to.equal('Category 501');
    expect(middleDatum?.value).to.equal(1_501);
    const lastDatum = datums.find((datum) => datum.index === 1_000);
    expect(lastDatum?.label).to.equal('Category 1000');
    expect(lastDatum?.value).to.equal(2_000);
    expect((el as unknown as {
      legendValue(item: unknown, chart: unknown): unknown;
    }).legendValue({ datasetIndex: 0, index: 999 }, {})).to.equal(2_000);
    expect((el as unknown as {
      legendValue(item: unknown, chart: unknown): unknown;
    }).legendValue({ datasetIndex: 0 }, {})).to.equal(datums.reduce((sum, datum) => sum + Number(datum.value), 0));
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

    expect(() => (el as unknown as { applyDatasetVisibility(): void }).applyDatasetVisibility()).not.to.throw();
    expect(() => (el as unknown as { chartDatums(): unknown }).chartDatums()).not.to.throw();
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
    expect(() => (el as unknown as { applyDatasetVisibility(): void }).applyDatasetVisibility()).not.to.throw();
    el.hiddenDatasets = [0];
    expect(() => (el as unknown as { applyDatasetVisibility(): void }).applyDatasetVisibility()).not.to.throw();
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
        handlePointClick(event: unknown, chart: unknown): void;
      }).handlePointClick({}, clickedChart),
    ).not.to.throw();

    const labels = (el as unknown as {
      legendLabels(chart: unknown): unknown[];
    }).legendLabels(runtime);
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
        legendValue(item: unknown, chart: unknown): unknown;
      }).legendValue(legendItem, { data: { datasets: [{ data: [3] }] } });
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
      (el as unknown as { tooltipLabel(context: unknown): unknown }).tooltipLabel(tooltipContext),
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
      datalabelsOptions(theme: { tick: string }, type: 'bar'): {
        display(context: unknown): boolean;
        formatter(value: unknown, context: unknown): string;
      };
    }).datalabelsOptions({ tick: 'black' }, 'bar');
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
    expect(() => (el as any).chartDescription()).not.to.throw();
    expect(() => (el as any).normalizedAnnotations()).not.to.throw();
    expect(() => (el as any).effectiveHiddenDatasetIndexes()).not.to.throw();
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
      (el as any).chartDescription();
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
    expect((el as unknown as { buildConfig(): any }).buildConfig().data.labels).to.have.length(1_000);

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
    (el as unknown as { activateDatum(value: unknown): void }).activateDatum({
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

it('announces keyboard datum changes through one light-DOM sink and keeps the shadow copy inert', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.labels = ['North', 'South'];
  el.datasets = [{ label: 'Revenue', data: [10, 20] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');

  expect(announcementTexts(), 'mounting a chart must not announce its initial datum').to.deep.equal(
    [],
  );

  const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
  await focusByKeyboard(canvas);
  await el.updateComplete;
  const sink = announcementSink();
  expect(sink !== null, 'a datum announcement must acquire a light-DOM sink').to.be.true;
  expect(sink!.getRootNode() === document, 'the live region must be in document light DOM').to.be.true;
  expect(announcementTexts()).to.have.length(1);
  expect(announcementTexts()[0]).to.contain('Revenue');
  expect(announcementTexts()[0]).to.contain('North');

  const mirror = el.shadowRoot!.querySelector('.sr-only[aria-hidden="true"]') as HTMLElement;
  expect(mirror !== null, 'the inspectable shadow copy must remain rendered').to.be.true;
  expect(mirror.hasAttribute('aria-live'), 'the mirror must not be a second live region').to.be
    .false;
  expect(mirror.hasAttribute('role')).to.be.false;
  expect(mirror.textContent).to.contain('Revenue');
});

it('releases and reacquires its announcement sink when adopted into another document', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const foreignDocument = frame.contentDocument!;
  const el = document.createElement('lr-chart') as LyraChart;
  el.labels = ['North'];
  el.datasets = [{ label: 'Revenue', data: [10] }];
  document.body.appendChild(el);

  try {
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');
    (el as any).announcements.announcePolite('Before adoption');
    const originalSink = announcementSink();
    expect(originalSink !== null).to.be.true;

    foreignDocument.adoptNode(el);
    expect(originalSink!.isConnected, 'adoption must release the old document sink').to.be.false;
    foreignDocument.body.appendChild(el);
    await el.updateComplete;

    expect(announcementTexts(foreignDocument), 'reconnect must not re-announce stale state').to.deep
      .equal([]);

    (el as any).announcements.announcePolite('After adoption');
    const adoptedSink = announcementSink(foreignDocument);
    expect(adoptedSink?.ownerDocument === foreignDocument).to.be.true;
    expect(announcementTexts(foreignDocument)).to.have.length(1);
    expect(announcementTexts(), 'nothing may be announced into the old document').to.deep.equal([]);

    el.remove();
    expect(adoptedSink!.isConnected, 'disconnect must release the adopted document sink').to.be
      .false;
  } finally {
    el.remove();
    frame.remove();
  }
});

it('rebinds observers, animation frames, media state, styles, and DOM factories to its adopted document', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const foreignDocument = frame.contentDocument!;
  const foreignWindow = frame.contentWindow!;
  const el = document.createElement('lr-chart') as LyraChart;
  el.labels = ['North'];
  el.datasets = [{ label: 'Revenue', data: [10] }];
  document.body.appendChild(el);
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');

  const OriginalResizeObserver = foreignWindow.ResizeObserver;
  const OriginalIntersectionObserver = foreignWindow.IntersectionObserver;
  const originalRequestAnimationFrame = foreignWindow.requestAnimationFrame;
  const originalCancelAnimationFrame = foreignWindow.cancelAnimationFrame;
  const originalMatchMedia = foreignWindow.matchMedia;
  const originalGetComputedStyle = foreignWindow.getComputedStyle;
  const originalCreateElement = foreignDocument.createElement;
  let resizeCallback: ResizeObserverCallback | undefined;
  let resizeObservers = 0;
  let intersectionObservers = 0;
  let nextFrame = 40;
  const requestedFrames: number[] = [];
  const canceledFrames: number[] = [];
  const mediaQueries: string[] = [];
  let styleReads = 0;
  const createdNames: string[] = [];

  class RealmResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      resizeObservers += 1;
      resizeCallback = callback;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  class RealmIntersectionObserver {
    readonly root = null;
    readonly rootMargin = '0px';
    readonly thresholds = [0];
    constructor(_callback: IntersectionObserverCallback) {
      intersectionObservers += 1;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }

  (foreignWindow as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    RealmResizeObserver as unknown as typeof ResizeObserver;
  (foreignWindow as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
    RealmIntersectionObserver as unknown as typeof IntersectionObserver;
  foreignWindow.requestAnimationFrame = ((_callback: FrameRequestCallback) => {
    const id = nextFrame++;
    requestedFrames.push(id);
    return id;
  }) as typeof requestAnimationFrame;
  foreignWindow.cancelAnimationFrame = ((id: number) => {
    canceledFrames.push(id);
  }) as typeof cancelAnimationFrame;
  foreignWindow.matchMedia = ((query: string) => {
    mediaQueries.push(query);
    return {
      matches: query === '(forced-colors: active)',
      media: query,
      onchange: null,
      addListener(): void {},
      removeListener(): void {},
      addEventListener(): void {},
      removeEventListener(): void {},
      dispatchEvent(): boolean { return true; },
    };
  }) as typeof matchMedia;
  foreignWindow.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    styleReads += 1;
    return originalGetComputedStyle.call(foreignWindow, element, pseudo);
  }) as typeof getComputedStyle;
  foreignDocument.createElement = ((name: string, options?: ElementCreationOptions) => {
    createdNames.push(name);
    return originalCreateElement.call(foreignDocument, name, options);
  }) as typeof foreignDocument.createElement;

  try {
    foreignDocument.adoptNode(el);
    foreignDocument.body.appendChild(el);
    await el.updateComplete;

    expect(resizeObservers).to.equal(1);
    expect(intersectionObservers).to.equal(1);
    expect(resizeCallback !== undefined).to.be.true;

    const internals = el as unknown as {
      chartStyleOptions(palette: string[]): unknown;
      forcedColorPattern(index: number, background: string): unknown;
    };
    internals.chartStyleOptions(['CanvasText']);
    internals.forcedColorPattern(1, 'Canvas');
    expect(styleReads).to.be.greaterThan(0);
    expect(mediaQueries).to.include('(forced-colors: active)');
    expect(mediaQueries).to.include('(prefers-reduced-motion: reduce)');
    expect(createdNames).to.include('canvas');

    resizeCallback!([
      { contentRect: { width: 321 } } as unknown as ResizeObserverEntry,
    ], {} as ResizeObserver);
    expect(requestedFrames).to.have.length(1);
    const pendingFrame = requestedFrames[0]!;
    el.remove();
    await Promise.resolve();
    expect(canceledFrames).to.include(pendingFrame);
  } finally {
    el.remove();
    (foreignWindow as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
      OriginalResizeObserver;
    (foreignWindow as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
      OriginalIntersectionObserver;
    foreignWindow.requestAnimationFrame = originalRequestAnimationFrame;
    foreignWindow.cancelAnimationFrame = originalCancelAnimationFrame;
    foreignWindow.matchMedia = originalMatchMedia;
    foreignWindow.getComputedStyle = originalGetComputedStyle;
    foreignDocument.createElement = originalCreateElement;
    frame.remove();
  }
});

it('renders a canvas and builds a Chart.js instance once chart.js loads', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['Jan', 'Feb', 'Mar'];
  el.datasets = [{ label: 'Revenue', data: [1, 2, 3] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const canvas = el.shadowRoot!.querySelector('canvas');
  expect((canvas) != null).to.equal(true);
});

it('normalizes an invalid HTML `type` attribute before it can reach Chart.js', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.setAttribute('type', 'unregistered-controller');

  expect(el.type).to.equal('bar');
  expect((el as any).buildConfig().type).to.equal('bar');
});

it('falls back to bar when an untyped runtime write assigns an invalid chart type', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  (el as unknown as { type: string }).type = 'unregistered-controller';

  expect((el as any).buildConfig().type).to.equal('bar');
});

it('appends streamed category data, caps numeric series, and preserves point series', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const points = [{ x: 1, y: 10 }];
  el.labels = ['A', 'B'];
  el.datasets = [
    { label: 'Revenue', data: [1, 2] },
    { label: 'Pending' },
    { label: 'Scatter', points },
  ];

  el.appendData('C', [3], 2.9);

  expect(el.labels).to.deep.equal(['B', 'C']);
  expect(el.datasets[0]!.data).to.deep.equal([2, 3]);
  expect(el.datasets[1]!.data).to.deep.equal([null, null]);
  expect(el.datasets[2]!.points).to.equal(points);

  el.appendData('D', [4, 5], Number.POSITIVE_INFINITY);
  expect(el.labels).to.deep.equal(['B', 'C', 'D']);
  expect(el.datasets[0]!.data).to.deep.equal([2, 3, 4]);
  expect(el.datasets[1]!.data).to.deep.equal([null, null, 5]);
});

it('exports mixed data and point series as spreadsheet-safe CSV', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.labels = ['Q1', '=FORMULA()', 'Q3'];
  el.datasets = [
    { label: 'Revenue, net', data: [12, null] },
    { label: 'Forecast', points: [{ x: 0, y: 20 }, { x: 1, y: 30 }, { x: 2, y: 40 }] },
  ];

  expect(el.exportData('csv')).to.equal([
    'label,"Revenue, net",Forecast x,Forecast y',
    'Q1,12,0,20',
    "'=FORMULA(),,1,30",
    'Q3,,2,40',
  ].join('\r\n'));
});

it('exports PNG data when a chart exists and an empty string before initialization', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  expect(el.exportData('png')).to.equal('');
  (el as any).chart = { toBase64Image: () => 'data:image/png;base64,chart' };
  expect(el.exportData('png')).to.equal('data:image/png;base64,chart');
});

it('updates in place (same Chart instance) when only data changes', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const instance = (el as any).chart;
  el.datasets = [{ label: 'x', data: [3, 4] }];
  await el.updateComplete;
  // Compare a stable primitive projection (Chart.js instances expose a numeric `.id`), never
  // the live instance itself -- an equality failure here would otherwise hand chai's
  // AssertionError the live Chart.js object (it owns a real canvas/context), and
  // structuredClone()-ing that to report the failure throws DataCloneError, hanging the file
  // until the watchdog fires instead of failing cleanly.
  expect((el as any).chart?.id).to.equal(instance.id);
});

it('preserves a legend-toggled hidden dataset across an in-place datasets-only update', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [
    { label: 'x', data: [1, 2] },
    { label: 'y', data: [3, 4] },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  (el.shadowRoot!.querySelectorAll('[part~="legend-item"]')[1] as HTMLElement).click();
  await el.updateComplete;
  expect(el.hiddenDatasets).to.deep.equal([1]);

  el.datasets = [
    { label: 'x', data: [5, 6] },
    { label: 'y', data: [7, 8] },
  ];
  await el.updateComplete;

  expect(chart.isDatasetVisible(0)).to.be.true;
  expect(chart.isDatasetVisible(1)).to.be.false;
  expect(
    [...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')]
      .map((item) => item.getAttribute('aria-pressed')),
  ).to.deep.equal(['true', 'false']);
});

it('renders a persistent non-color legend state after hiding a dataset', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');

  let legendItem = el.shadowRoot!.querySelector<HTMLElement>('[part~="legend-item"]')!;
  expect(legendItem.getAttribute('aria-pressed')).to.equal('true');
  expect(legendItem.part.contains('legend-item-hidden')).to.be.false;
  expect(getComputedStyle(legendItem).textDecorationLine).to.equal('none');

  legendItem.click();
  await el.updateComplete;
  legendItem = el.shadowRoot!.querySelector<HTMLElement>('[part~="legend-item"]')!;
  expect(legendItem.getAttribute('aria-pressed')).to.equal('false');
  expect(legendItem.part.contains('legend-item-hidden')).to.be.true;
  expect(getComputedStyle(legendItem).textDecorationLine).to.contain('line-through');
});

it('exposes a cancellable controlled legend proposal before committing an observable snapshot', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  const button = el.shadowRoot!.querySelector('[part~="legend-item"]') as HTMLElement;
  const originalUpdate = chart.update.bind(chart);
  let updateCalls = 0;
  chart.update = (...args: unknown[]) => {
    updateCalls++;
    return originalUpdate(...args);
  };

  const proposed: unknown[] = [];
  const committed: unknown[] = [];
  const veto = (event: Event) => {
    proposed.push((event as CustomEvent).detail);
    expect(el.hiddenDatasets).to.equal(undefined);
    event.preventDefault();
  };
  el.addEventListener('lr-legend-visibility-change-request', veto);
  el.addEventListener('lr-legend-visibility-change', (event) =>
    committed.push((event as CustomEvent).detail),
  );

  try {
    button.click();
    await el.updateComplete;
    expect(proposed).to.deep.equal([{ datasetIndex: 0, visible: false, hiddenDatasets: [0] }]);
    expect(committed).to.deep.equal([]);
    expect(el.hiddenDatasets).to.equal(undefined);
    expect(chart.isDatasetVisible(0)).to.be.true;
    expect(updateCalls).to.equal(0);

    el.removeEventListener('lr-legend-visibility-change-request', veto);
    button.click();
    await el.updateComplete;
    expect(committed).to.deep.equal([{ datasetIndex: 0, visible: false, hiddenDatasets: [0] }]);
    expect(el.hiddenDatasets).to.deep.equal([0]);
    expect(chart.isDatasetVisible(0)).to.be.false;

    // Host-controlled writes reconcile the chart but are notifications-free, including the
    // explicit reset back to the configured visibility defaults.
    const eventCount = proposed.length + committed.length;
    el.hiddenDatasets = undefined;
    await el.updateComplete;
    expect(proposed.length + committed.length).to.equal(eventCount);
    expect(chart.isDatasetVisible(0)).to.be.true;
  } finally {
    chart.update = originalUpdate;
  }
});

it('detaches and freezes both legend visibility event snapshots', () => {
  type LegendDetail = {
    readonly datasetIndex: number;
    readonly visible: boolean;
    readonly hiddenDatasets: readonly number[];
  };
  type LegendEmitter = {
    emit(
      name: 'lr-legend-visibility-change-request' | 'lr-legend-visibility-change',
      detail: LegendDetail,
      options?: { readonly cancelable?: boolean },
    ): CustomEvent<LegendDetail>;
  };

  const el = document.createElement('lr-chart') as LyraChart;
  const emitter = el as unknown as LegendEmitter;
  const hiddenDatasets = [1];
  const detail = { datasetIndex: 1, visible: false, hiddenDatasets };
  const proposed = emitter.emit('lr-legend-visibility-change-request', detail, {
    cancelable: true,
  });
  const committed = emitter.emit('lr-legend-visibility-change', detail);

  hiddenDatasets.push(2);
  for (const event of [proposed, committed]) {
    expect(event.detail === detail).to.equal(false);
    expect(event.detail.hiddenDatasets === hiddenDatasets).to.equal(false);
    expect(event.detail.hiddenDatasets).to.deep.equal([1]);
    expect(Object.isFrozen(event.detail)).to.equal(true);
    expect(Object.isFrozen(event.detail.hiddenDatasets)).to.equal(true);
  }
  expect(proposed.detail === committed.detail).to.equal(false);
  expect(proposed.detail.hiddenDatasets === committed.detail.hiddenDatasets).to.equal(false);
});

testLegendVisibilityEvents('chart', async (controlledHidden = false) => {
  const element = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  element.labels = ['A'];
  element.datasets = [{ label: 'Revenue', data: [1] }];
  element.hiddenDatasets = controlledHidden ? [0] : undefined;
  await element.updateComplete;
  return element;
});

it('does not preserve configured hidden state as a legend override when replacement data makes it visible', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.config = {
    data: {
      labels: ['A'],
      datasets: [{ label: 'Series', data: [1], hidden: true }],
    },
  } as never;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  expect(chart.isDatasetVisible(0)).to.be.false;

  el.config = {
    data: {
      labels: ['A'],
      datasets: [{ label: 'Series', data: [2], hidden: false }],
    },
  } as never;
  await el.updateComplete;

  expect(chart.isDatasetVisible(0)).to.be.true;
  expect(
    el.shadowRoot!.querySelector('[part~="legend-item"]')!.getAttribute('aria-pressed'),
  ).to.equal('true');
});

it('preserves an explicit legend show override for a configured-hidden dataset', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.config = {
    data: {
      labels: ['A'],
      datasets: [{ label: 'Series', data: [1], hidden: true }],
    },
  } as never;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  (el.shadowRoot!.querySelector('[part~="legend-item"]') as HTMLElement).click();
  await el.updateComplete;
  expect(el.hiddenDatasets).to.deep.equal([]);

  el.config = {
    data: {
      labels: ['A'],
      datasets: [{ label: 'Series', data: [2], hidden: true }],
    },
  } as never;
  await el.updateComplete;

  expect(chart.isDatasetVisible(0)).to.be.true;
  expect(
    el.shadowRoot!.querySelector('[part~="legend-item"]')!.getAttribute('aria-pressed'),
  ).to.equal('true');
});

it('repaints after restoring a legend-toggled hidden dataset, not just updating metadata', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [
    { label: 'x', data: [1, 2] },
    { label: 'y', data: [3, 4] },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  (el.shadowRoot!.querySelectorAll('[part~="legend-item"]')[1] as HTMLElement).click();
  await el.updateComplete;

  // A controlled snapshot applies the same hidden state to replacement data before the explicit
  // no-animation repaint, rather than relying on private Chart.js metadata.
  let updateCallCount = 0;
  let visibilityAppliedAtUpdateCount = -1;
  const originalUpdate = chart.update.bind(chart);
  const originalSetDatasetVisibility = chart.setDatasetVisibility.bind(chart);
  chart.update = (...args: unknown[]) => {
    updateCallCount++;
    return originalUpdate(...args);
  };
  chart.setDatasetVisibility = (datasetIndex: number, visible: boolean) => {
    if (datasetIndex === 1 && visible === false) {
      visibilityAppliedAtUpdateCount = updateCallCount;
    }
    return originalSetDatasetVisibility(datasetIndex, visible);
  };

  el.datasets = [
    { label: 'x', data: [5, 6] },
    { label: 'y', data: [7, 8] },
  ];
  await el.updateComplete;

  expect(visibilityAppliedAtUpdateCount).to.be.greaterThan(-1);
  expect(updateCallCount).to.be.greaterThan(visibilityAppliedAtUpdateCount);
});

it('keeps a newly-added series visible instead of inheriting a stale hidden default', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;

  // Adding a series is the exact regression this covers: mapping the "preserve prior visibility"
  // snapshot over the *new* (longer) dataset list, instead of the chart's own prior dataset count,
  // read isDatasetVisible() for the not-yet-existing series' index, got back its unset default, and
  // then enforced that default via setDatasetVisibility(i, false) -- permanently hiding it.
  el.datasets = [
    { label: 'x', data: [1, 2] },
    { label: 'y', data: [3, 4] },
  ];
  await el.updateComplete;

  expect(chart.isDatasetVisible(0)).to.be.true;
  expect(chart.isDatasetVisible(1)).to.be.true;
});

it('renders a newly-added series as pressed in the DOM legend on its first update', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Existing', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;

  el.datasets = [
    { label: 'Existing', data: [2] },
    { label: 'Appended', data: [3] },
  ];
  await el.updateComplete;

  const legendItems = [
    ...el.shadowRoot!.querySelectorAll('[part~="legend-item"]'),
  ];
  expect(chart.isDatasetVisible(1)).to.be.true;
  expect(legendItems.map((item) => item.getAttribute('aria-pressed'))).to.deep.equal([
    'true',
    'true',
  ]);
});

it('uses effective dataset visibility in the DOM legend before the first canvas draw', async () => {
  const el = document.createElement('lr-chart');
  const peer = await loadChartJs();
  let finishLoad!: () => void;
  const load = new Promise<typeof peer>(resolve => { finishLoad = () => resolve(peer); });
  Object.assign(el, { loadLibrary: () => load });
  el.config = {
    data: {
      labels: ['A'],
      datasets: [{ label: 'Configured hidden', data: [1], hidden: true }],
    },
  } as never;
  // The peer can resolve while the host is offscreen. Its accessible legend becomes available
  // before the intersection observer permits a Chart.js instance to draw.
  const wrapper = await fixture(html`<div hidden></div>`);
  wrapper.append(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('lr-skeleton').length).to.equal(1);
  finishLoad();
  const legend = () => el.shadowRoot!.querySelector('[part~="legend-item"]');
  await waitUntil(() => legend() !== null);
  expect(el.chart).to.equal(undefined);
  expect(legend()!.getAttribute('aria-pressed')).to.equal('false');
});

it('uses a newly-added effective dataset hidden flag before the in-place draw', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Existing', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;

  el.config = {
    data: {
      labels: ['A'],
      datasets: [
        { label: 'Existing', data: [2] },
        { label: 'Appended hidden', data: [3], hidden: true },
      ],
    },
  } as never;
  await el.updateComplete;

  const legendItems = [
    ...el.shadowRoot!.querySelectorAll('[part~="legend-item"]'),
  ];
  expect(chart.isDatasetVisible(1)).to.be.false;
  expect(legendItems.map((item) => item.getAttribute('aria-pressed'))).to.deep.equal([
    'true',
    'false',
  ]);
});

it('does not restore visibility for a dataset index removed by a shrinking update', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [
    { label: 'x', data: [1, 2] },
    { label: 'y', data: [3, 4] },
    { label: 'z', data: [5, 6] },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  (el.shadowRoot!.querySelectorAll('[part~="legend-item"]')[2] as HTMLElement).click();
  await el.updateComplete;

  // Removing a series is the mirror-image regression of the "growing" case above: the prior-visibility
  // snapshot is taken against the chart's own PRIOR dataset count, which can be larger than the new,
  // shrunk dataset list -- restoring visibility for an index the shrunk list no longer has would call
  // setDatasetVisibility() for an out-of-range index, which Chart.js fabricates metadata for instead of
  // throwing, rather than silently being a no-op.
  const originalSetDatasetVisibility = chart.setDatasetVisibility.bind(chart);
  const calledIndexes: number[] = [];
  chart.setDatasetVisibility = (datasetIndex: number, visible: boolean) => {
    calledIndexes.push(datasetIndex);
    return originalSetDatasetVisibility(datasetIndex, visible);
  };

  el.datasets = [{ label: 'x', data: [9, 9] }]; // shrink from 3 datasets down to 1
  await el.updateComplete;

  expect(calledIndexes).to.not.include(2);
  expect(calledIndexes).to.not.include(1);
  expect(chart.isDatasetVisible(0)).to.be.true;
});

it('rebuilds (new Chart instance) when type changes', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const instance = (el as any).chart;
  el.type = 'bar';
  await el.updateComplete;
  await waitUntil(() => (el as any).chart !== instance);
});

it('derives legend state from effective data when a type change will rebuild the chart', async () => {
  const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const oldChart = (el as any).chart;

  (el.shadowRoot!.querySelector('[part~="legend-item"]') as HTMLElement).click();
  await el.updateComplete;
  expect(oldChart.isDatasetVisible(0)).to.be.false;

  el.type = 'bar';
  await el.updateComplete;
  const rebuiltChart = (el as any).chart;

  expect(rebuiltChart).to.not.equal(oldChart);
  expect(rebuiltChart.isDatasetVisible(0)).to.be.false;
  expect(
    el.shadowRoot!.querySelector('[part~="legend-item"]')!.getAttribute('aria-pressed'),
  ).to.equal('false');
});

it('resynchronizes the legend after a plugin change rebuilds the live chart', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const oldChart = (el as any).chart;

  (el.shadowRoot!.querySelector('[part~="legend-item"]') as HTMLElement).click();
  await el.updateComplete;
  expect(oldChart.isDatasetVisible(0)).to.be.false;

  // Turn on the feature without scheduling its normal property update, then invoke the same
  // late-plugin seam used by the loader. This isolates the rebuild's own obligation to request
  // a DOM legend refresh.
  const originalRequestUpdate = el.requestUpdate;
  (el as any).requestUpdate = () => {};
  el.dataLabels = true;
  (el as any).requestUpdate = originalRequestUpdate;
  const originalUpdateChartArea = (el as any).updateChartArea;
  (el as any).updateChartArea = () => {};
  try {
    (el as any).applyDataLabelsPlugin({ id: 'legend-rebuild-probe' });
    await el.updateComplete;

    const rebuiltChart = (el as any).chart;
    expect(rebuiltChart).to.not.equal(oldChart);
    expect(rebuiltChart.isDatasetVisible(0)).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part~="legend-item"]')!.getAttribute('aria-pressed'),
    ).to.equal('false');
  } finally {
    (el as any).updateChartArea = originalUpdateChartArea;
  }
});

it('exposes an interactive application role with a dataset-label-derived aria-label', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  expect(canvas.getAttribute('role')).to.equal('application');
  expect(canvas.getAttribute('aria-label')).to.contain('Revenue');
});

it('forwards a host aria-label to the canvas and keeps the chart role on that semantic element only', async () => {
  const el = (await fixture(html`
    <lr-chart aria-label="Quarterly revenue" label="Ignored chart label"></lr-chart>
  `)) as LyraChart;
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const canvas = el.shadowRoot!.querySelector('canvas')!;
  expect(canvas.getAttribute('aria-label')).to.equal('Quarterly revenue');
  expect(canvas.getAttribute('role')).to.equal('application');
  expect(el.getAttribute('role')).to.equal(null);
  expect(el.shadowRoot!.querySelectorAll('[role]')).to.have.length(2);
  expect(el.shadowRoot!.querySelectorAll('[part="legend"][role="group"]')).to.have.length(1);

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(canvas.getAttribute('aria-label')).to.equal('');

  el.removeAttribute('aria-label');
  el.label = '';
  await el.updateComplete;
  expect(canvas.getAttribute('aria-label')).to.equal('');
});

it('formats generated summary values with the effective locale', async () => {
  const el = (await fixture(html`<lr-chart locale="de-DE"></lr-chart>`)) as LyraChart;
  el.datasets = [{ label: 'Revenue', data: [1234.5, 2345.75] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const description = el.shadowRoot!.querySelector('[part="description"]')!;
  expect(description.textContent).to.contain('1.234,5');
  expect(description.textContent).to.contain('2.345,75');
});

it('localizes the chart-type name in the generated summary instead of the raw Chart.js identifier', async () => {
  const el = (await fixture(html`<lr-chart type="polarArea"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const description = el.shadowRoot!.querySelector('[part="description"]')!;
  expect(description.textContent).to.contain('Polar area chart');
  expect(description.textContent).to.not.contain('polarArea');
});

it('joins per-series summary sentences with the localizable chartSummarySeparator message', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.strings = { chartSummarySeparator: ' | ' };
  el.labels = ['A'];
  el.datasets = [
    { label: 'Revenue', data: [1] },
    { label: 'Cost', data: [2] },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const description = el.shadowRoot!.querySelector('[part="description"]')!;
  expect(description.textContent).to.contain('trend | Cost:');
});

it('exposes a customizable accessible description and a data-table alternative', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.label = 'Revenue history';
  el.description = 'Revenue rises from January through March.';
  el.withDataTable = true;
  el.labels = ['Jan', 'Feb', 'Mar'];
  el.datasets = [{ label: 'Revenue', data: [1, 2, 3] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const canvas = el.shadowRoot!.querySelector('canvas')!;
  const description = el.shadowRoot!.querySelector('[part="description"]') as HTMLElement;
  const table = el.shadowRoot!.querySelector('[part="data-table"] table') as HTMLTableElement;
  expect(canvas.getAttribute('aria-label')).to.equal('Revenue history');
  expect(canvas.getAttribute('aria-describedby')?.split(/\s+/)).to.include(description.id);
  expect(description.textContent).to.equal('Revenue rises from January through March.');
  expect(table.querySelectorAll('tbody tr')).to.have.length(3);
  expect(table.querySelector('tbody tr td')!.textContent).to.equal('1');
  expect(table.classList.contains('sr-only')).to.be.false;
});

it('exposes part="canvas" on the canvas element, matching the documented @csspart surface', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  expect(canvas.getAttribute('part')).to.equal('canvas');
});

it('is accessible', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  await expect(el).to.be.accessible();
});

it('can shrink to a 320px allocation with long chart content', async () => {
  const wrapper = await fixture(html`
    <div style="display: flex; inline-size: 320px;">
      <lr-chart></lr-chart>
    </div>
  `);
  const el = wrapper.querySelector('lr-chart') as LyraChart;
  el.labels = ['A category label that is intentionally very long', 'Another translated category label'];
  el.datasets = [{ label: 'A deliberately long translated revenue series label', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  expect(getComputedStyle(el).minInlineSize).to.equal('0px');
  expect(el.getBoundingClientRect().width).to.be.at.most(320);
});

it('deep-merges the raw `config` passthrough over the generated options, keeping ungiven generated fields', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  el.config = { options: { animation: false as never } };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  // config.options wins over the generated value for keys it sets...
  expect(config.options.animation).to.equal(false);
  // ...while generated option keys `config.options` doesn't touch survive.
  expect(config.options.responsive).to.equal(true);
  expect(config.options.maintainAspectRatio).to.equal(false);
});

it('redraws when a config callback is replaced even though its surrounding data is unchanged', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'x', data: [1] }];
  const first = () => 'first';
  const second = () => 'second';
  el.config = { options: { plugins: { tooltip: { callbacks: { label: first } } } } } as never;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const instance = (el as any).chart;
  expect((el as any).buildConfig().options.plugins.tooltip.callbacks.label).to.equal(first);

  el.config = { options: { plugins: { tooltip: { callbacks: { label: second } } } } } as never;
  await el.updateComplete;
  // See the primitive-projection note above -- never assert live Chart.js instance identity.
  expect((el as any).chart?.id).to.equal(instance.id);
  expect((el as any).buildConfig().options.plugins.tooltip.callbacks.label).to.equal(second);
});

it('omits active config cycles while retaining opaque scalar option values', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const options: Record<string, unknown> = { count: 1n };
  options['self'] = options;
  el.config = { options } as never;

  let config: any;
  expect(() => {
    config = (el as any).buildConfig();
  }).to.not.throw();
  expect(config.options.self).to.equal(undefined);
  expect(config.options.count).to.equal(1n);
});

it('deep-merges the same reused override object independently at each config position', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.type = 'bar';
  el.labels = ['A'];
  el.datasets = [{ label: 'x', data: [1] }];
  // The exact same object reference set at two different config positions -- x and y scales get
  // different Chart.js-generated base configs (categorical vs. linear), so each merge must produce
  // its own independent result rather than the second position reusing the first's cached result.
  const sharedOverride = { grid: { color: 'red' } };
  el.config = { options: { scales: { x: sharedOverride, y: sharedOverride } } } as never;

  const config = (el as any).buildConfig();
  expect(config.options.scales.x).to.not.equal(config.options.scales.y);
  expect(config.options.scales.x.grid.color).to.equal('red');
  expect(config.options.scales.y.grid.color).to.equal('red');
});

it('rebuilds when `config.type` overrides the effective type even though the `type` prop is unchanged', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const instance = (el as any).chart;
  expect(instance.config.type).to.equal('line');

  // `type` prop stays 'line', but `config.type` overrides the effective
  // Chart.js type — draw() must rebuild rather than mutate-in-place, since
  // the previously built chart is a 'line' chart and the new effective type
  // is 'bar'.
  el.config = { type: 'bar' as never };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart !== instance);
  expect((el as any).chart.config.type).to.equal('bar');
});

it('updates in place when neither `type` nor the effective `config.type` changes', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  el.config = { type: 'line' as never };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const instance = (el as any).chart;
  el.datasets = [{ label: 'x', data: [5, 6] }];
  await el.updateComplete;
  // Compare a stable primitive projection (Chart.js instances expose a numeric `.id`), never
  // the live instance itself -- an equality failure here would otherwise hand chai's
  // AssertionError the live Chart.js object (it owns a real canvas/context), and
  // structuredClone()-ing that to report the failure throws DataCloneError, hanging the file
  // until the watchdog fires instead of failing cleanly.
  expect((el as any).chart?.id).to.equal(instance.id);
});

it('renders independent hover and pressed theme hooks for each chart control surface', async () => {
  const el = (await fixture(html`
    <lr-chart
      type="bar"
      zoomable
      with-data-table
      style="
        --lr-chart-legend-item-hover-bg: rgb(1, 2, 3);
        --lr-chart-legend-item-active-bg: rgb(4, 5, 6);
        --lr-chart-data-table-button-hover-bg: rgb(7, 8, 9);
        --lr-chart-data-table-button-active-bg: rgb(10, 11, 12);
        --lr-chart-reset-zoom-button-hover-bg: rgb(13, 14, 15);
        --lr-chart-reset-zoom-button-active-bg: rgb(16, 17, 18);
      "
    ></lr-chart>
  `)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');
  (el as any).zoomed = true;
  await el.updateComplete;

  const controls = [
    {
      element: el.shadowRoot!.querySelector<HTMLElement>('[part~="legend-item"]')!,
      hover: 'rgb(1, 2, 3)',
      active: 'rgb(4, 5, 6)',
    },
    {
      element: el.shadowRoot!.querySelector<HTMLElement>('[part="data-table"] tbody button')!,
      hover: 'rgb(7, 8, 9)',
      active: 'rgb(10, 11, 12)',
    },
    {
      element: el.shadowRoot!.querySelector<HTMLElement>('[part="reset-zoom-button"]')!,
      hover: 'rgb(13, 14, 15)',
      active: 'rgb(16, 17, 18)',
    },
  ];

  try {
    for (const control of controls) {
      const rect = control.element.getBoundingClientRect();
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => getComputedStyle(control.element).backgroundColor === control.hover, 'hover color did not settle');
      expect(getComputedStyle(control.element).backgroundColor).to.equal(control.hover);
      expect(
        controls
          .filter((candidate) => candidate !== control)
          .map((candidate) => getComputedStyle(candidate.element).backgroundColor),
      ).to.not.include(control.hover);

      await sendMouse({ type: 'down', button: 'left' });
      await aTimeout(0);
      await waitUntil(() => getComputedStyle(control.element).backgroundColor === control.active, 'control.element background color never reached control.active');
      await sendMouse({ type: 'up', button: 'left' });
    }
  } finally {
    await resetMouse();
  }
});

it('keeps the canvas hover outline on the chart grid-color fallback by default', async () => {
  const el = (await fixture(html`
    <lr-chart
      style="--lr-chart-grid-color: rgb(4, 5, 6);"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-chart>
  `)) as LyraChart;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');
  const canvas = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!;

  try {
    await hoverUntilMatched(canvas, 'the chart canvas never entered its hover state');
    await waitUntil(
      () => getComputedStyle(canvas).outlineColor === 'rgb(4, 5, 6)',
      'the default canvas hover outline did not use the chart grid-color fallback',
    );
  } finally {
    await resetMouse();
  }
});

// Grid lines are decorative and default to the subtle border tier; the canvas hover outline is the
// hover state of a focusable widget, so with --lr-chart-grid-color unset it must not follow them.
it('draws default grid lines in the subtle border tier while the hover outline stays control-grade', async () => {
  const el = (await fixture(html`
    <lr-chart data-lr-theme-scope
      style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9);"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-chart>
  `)) as LyraChart;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');
  const config = (el as any).buildConfig();
  expect(config.options.scales.x.grid.color).to.equal('rgb(1, 2, 3)');
  expect(config.options.scales.y.grid.color).to.equal('rgb(1, 2, 3)');
  const canvas = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!;

  try {
    await hoverUntilMatched(canvas, 'the chart canvas never entered its hover state');
    await waitUntil(
      () => getComputedStyle(canvas).outlineColor === 'rgb(7, 8, 9)',
      'the default canvas hover outline followed the subtle grid tier instead of --lr-color-border',
    );
  } finally {
    await resetMouse();
  }
});

it('routes [part="canvas"]:hover’s rendered outline through scoped width and color tokens', async () => {
  const el = (await fixture(html`
    <lr-chart
      style="--lr-chart-canvas-hover-outline-width: 7px; --lr-chart-canvas-hover-outline-color: rgb(1, 2, 3); --lr-chart-grid-color: rgb(4, 5, 6);"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-chart>
  `)) as LyraChart;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');
  const canvas = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!;

  try {
    await hoverUntilMatched(canvas, 'the chart canvas never entered its hover state');
    await waitUntil(
      () => {
        const computed = getComputedStyle(canvas);
        return computed.outlineWidth === '7px' && computed.outlineColor === 'rgb(1, 2, 3)';
      },
      'the rendered canvas hover outline never picked up the scoped tokens',
    );
    const hovered = getComputedStyle(canvas).outlineColor;
    await sendMouse({ type: 'down', button: 'left' });
    await waitUntil(
      () => canvas.matches(':active') && getComputedStyle(canvas).outlineColor !== hovered,
      'the canvas never painted a distinct pressed outline',
    );
  } finally {
    await resetMouse();
  }
});

it('actually inherits the surrounding font on a rendered reset-zoom-button, not just in the stylesheet source', async () => {
  const el = (await fixture(
    html`<lr-chart data-lr-theme-scope zoomable style="--lr-theme-font-family-body: 'Custom Zoom Font', monospace;"></lr-chart>`,
  )) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  (el as any).zoomed = true;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('[part="reset-zoom-button"]') as HTMLElement;
  expect(getComputedStyle(button).fontFamily).to.contain('Custom Zoom Font');
});

it('lets `config.data` override generated data while the Chart instance picks up the override', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  el.config = { data: { labels: ['Override'] as never } };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.data.labels).to.deep.equal(['Override']);
  expect((el as any).chart.data.labels).to.deep.equal(['Override']);
});

it('deep-merges a nested `config.options` key without clobbering the rest of the generated sibling object', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.yLabel = 'Revenue';
  el.datasets = [{ label: 'x', data: [1, 2] }];
  // Only sets `scales.y.min` — the rest of the generated `y` axis config
  // (`beginAtZero`, `title`) must survive, and the generated `x`/`plugins`
  // config must be untouched.
  el.config = { options: { scales: { y: { min: 0 as never } } } };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.y.min).to.equal(0);
  expect(config.options.scales.y.beginAtZero).to.equal(true);
  expect(config.options.scales.y.title.display).to.equal(true);
  expect(config.options.scales.y.title.text).to.equal('Revenue');
  expect(config.options.scales.x.type).to.equal('category');
});

it('drops the zero baseline from a plain HTML `without-zero-baseline` attribute, not just a property binding', async () => {
  const el = (await fixture(
    html`<lr-chart without-zero-baseline type="bar" .labels=${['A', 'B']} .datasets=${[{ label: 'x', data: [1, 2] }]}></lr-chart>`,
  )) as LyraChart;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  expect(el.withoutZeroBaseline).to.be.true;
  const config = (el as any).buildConfig();
  expect(config.options.scales.y.beginAtZero).to.equal(false);
});

it('still keeps the zero baseline with no attribute set', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  expect(el.withoutZeroBaseline).to.be.false;
});

it('gives a scatter chart a linear (not categorical) x scale', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'scatter';
  el.datasets = [{ label: 'x', points: [{ x: 10, y: 20 }, { x: 15, y: 10 }, { x: 20, y: 30 }] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.x.type).to.equal('linear');
});

it('gives a bubble chart a linear (not categorical) x scale, matching its numeric {x,y,r} points', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bubble';
  el.datasets = [{ label: 'x', points: [{ x: 10, y: 20 }, { x: 15, y: 10 }, { x: 20, y: 30 }] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.x.type).to.equal('linear');
});

it('omits the scales block for a pie chart (no cartesian or radial axis applies)', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'pie';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales).to.deep.equal({});
});

it('omits the scales block for a doughnut chart (no cartesian or radial axis applies)', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'doughnut';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales).to.deep.equal({});
});

it('builds a radial `r` scale (not cartesian x/y) for a radar chart', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'radar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.r).to.exist;
  expect(config.options.scales.x).to.not.exist;
  expect(config.options.scales.y).to.not.exist;
});

it('builds a radial `r` scale (not cartesian x/y) for a polarArea chart', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'polarArea';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.r).to.exist;
  expect(config.options.scales.x).to.not.exist;
  expect(config.options.scales.y).to.not.exist;
});

it('draws the radial `r` scale tick labels above (after) the dataset for radar/polarArea, not under it', async () => {
  // Chart.js draws every `_layers` entry whose z <= 0 BEFORE `_drawDatasets()`, and every entry
  // with z > 0 AFTER it (chart.js core.controller.js `draw()`); a scale's tick labels default to
  // `ticks.z || 0`, i.e. z <= 0, so a radial scale's ring labels are painted UNDER a polarArea
  // wedge or radar fill by default -- exactly the clipped-digit regression this guards.
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'Series', data: [10, 20] }];

  for (const type of ['radar', 'polarArea'] as const) {
    el.type = type;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const ticksZ = (el as any).buildConfig().options.scales.r.ticks.z;
    expect(ticksZ, `${type} radial ticks.z`).to.be.a('number').that.is.greaterThan(0);
  }
});

it('still builds the cartesian x/y scales block for a line chart', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.x).to.exist;
  expect(config.options.scales.y).to.exist;
  expect(config.options.scales.r).to.not.exist;
});

it('adds a right-side y2 scale when a dataset uses `axis: "y2"`, labelled by `y2Label`', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.y2Label = 'Secondary';
  el.datasets = [
    { label: 'primary', data: [1, 2] },
    { label: 'secondary', data: [10, 20], axis: 'y2' },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.y2).to.exist;
  expect(config.options.scales.y.position).to.equal('left');
  expect(config.options.scales.y2.position).to.equal('right');
  expect(config.options.scales.y2.grid.drawOnChartArea).to.equal(false);
  expect(config.options.scales.y2.title.display).to.equal(true);
  expect(config.options.scales.y2.title.text).to.equal('Secondary');
  expect(config.data.datasets[1].yAxisID).to.equal('y2');
  expect(config.data.datasets[0].yAxisID).to.equal('y');
});

it('places primary and secondary y axes at logical start/end in RTL', async () => {
  const wrapper = await fixture(html`<div dir="rtl"><lr-chart></lr-chart></div>`);
  const el = wrapper.querySelector('lr-chart') as LyraChart;
  el.datasets = [
    { label: 'primary', data: [1, 2] },
    { label: 'secondary', data: [10, 20], axis: 'y2' },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect(config.options.scales.y.position).to.equal('right');
  expect(config.options.scales.y2.position).to.equal('left');
});

it('redraws the live Chart.js instance (swapping the y2 axis side) after a live `dir` flip on an ancestor, with no other property changing', async () => {
  // Stubbed to a no-op for the duration of this test: `<lr-chart>`'s own `ResizeObserver` callback
  // (wired in `connectedCallback()`) calls `this.draw()` unconditionally on any observed size
  // change, with no gate at all -- and empirically, setting `dir` on the ancestor can itself
  // perturb layout enough to refire it in a real browser. Without this stub, the assertions below
  // pass regardless of whether `updated()`'s own direction-comparison fix exists, which is exactly
  // how this test shipped green with zero source changes the first time (a confounded, non-
  // discriminating "trust me" test caught in review). Stubbing the observer forces `draw()` to be
  // reachable ONLY through `updated()`'s `contextChanged` gate, so a regression there can no longer
  // hide behind resize-driven noise.
  const OriginalResizeObserver = window.ResizeObserver;
  class NoopResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    NoopResizeObserver as unknown as typeof ResizeObserver;
  try {
    const wrapper = await fixture(html`<div dir="ltr"><lr-chart></lr-chart></div>`);
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.datasets = [
      { label: 'primary', data: [1, 2] },
      { label: 'secondary', data: [10, 20], axis: 'y2' },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    expect((el as any).chart.options.scales.y.position).to.equal('left');
    expect((el as any).chart.options.scales.y2.position).to.equal('right');

    // `dir` is a plain host/ancestor attribute, not a Lit `@property` -- `LyraElement`'s inherited-
    // context observer turns this into a `requestUpdate()`, but nothing else about the chart changed,
    // so `updated()`'s own `contentChanged`/`contextChanged` gate must independently notice the
    // direction flip and still call `draw()`, or the live Chart.js instance keeps the stale LTR axis
    // positions forever. With the `ResizeObserver` stubbed above, this redraw can only come from
    // that gate.
    wrapper.setAttribute('dir', 'rtl');
    await aTimeout(0);
    await el.updateComplete;

    expect((el as any).chart.options.scales.y.position).to.equal('right');
    expect((el as any).chart.options.scales.y2.position).to.equal('left');
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
      OriginalResizeObserver;
  }
});

it('omits the y2 scale entirely when no dataset uses `axis: "y2"`', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'primary', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.y2).to.not.exist;
});

it('registers the zoom plugin from a bare module with no `default` export, mirroring `loadDataLabelsPlugin`', async () => {
  // A direct `.default` read would ignore a valid named module shape. A bare (non-ESM-interop)
  // module shape with no `.default` at all would silently resolve
  // `zoomPlugin` to `undefined`, leaving `zoomable` inert instead of registering
  // it. `loadDataLabelsPlugin()` already handles this correctly via
  // `mod.default ?? mod`; `loadChartAndZoom()` must do the same.
  const fakeChart = await import('chart.js');
  const bareZoomPlugin = { id: 'bare-zoom-plugin' };
  const result = await loadChartAndZoom(
    () => Promise.resolve(fakeChart),
    () => Promise.resolve(bareZoomPlugin),
    true,
  );
  expect(result?.zoomPlugin).to.equal(bareZoomPlugin);
});

it('configures the zoom plugin only when `zoomable` is true', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  expect((el as any).buildConfig().options.plugins.zoom).to.equal(undefined);

  el.zoomable = true;
  await el.updateComplete;
  const config = (el as any).buildConfig();
  expect(config.options.plugins.zoom.zoom.wheel.enabled).to.equal(true);
  expect(config.options.plugins.zoom.zoom.drag.enabled).to.equal(true);
});

it('keeps the core chart usable and renders a localized warning when an optional zoom peer is unavailable', async () => {
  const mod = await import('chart.js');
  const el = document.createElement('lr-chart') as LyraChart;
  el.zoomable = true;
  el.zoomAxis = 'xy';
  el.zoomLimits = { y: { min: 0, max: 100 } };
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  el.strings = { chartZoomUnavailable: 'Zoom add-on unavailable; chart remains usable.' };
  (el as any).loadLibrary = () => Promise.resolve(mod);
  (el as any).loadZoomFeature = () => Promise.resolve({ kind: 'feature-unavailable', mod });
  const wrapper = await fixture(html`<div></div>`);
  wrapper.append(el);
  await waitUntil(() => (el as any).chart != null, 'core chart never initialized');
  await waitUntil(
    () => el.shadowRoot?.querySelector('[part="feature-warning"]') != null,
    'optional feature warning never rendered',
  );

  // Boolean projection, not `.to.exist` on the live instance -- see the primitive-projection
  // note above.
  expect((el as any).chart != null).to.be.true;
  expect(el.shadowRoot!.querySelector('[part="feature-warning"]')!.textContent).to.contain(
    'Zoom add-on unavailable',
  );
  expect((el as any).buildConfig().options.plugins.zoom).to.equal(undefined);
});

it('keeps the core chart usable and announces localized data-label and stack-total warnings when their peer is unavailable', async () => {
  const mod = await import('chart.js');
  const el = document.createElement('lr-chart') as LyraChart;
  el.type = 'bar';
  el.stacked = true;
  el.dataLabels = true;
  el.stackTotals = true;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  el.strings = {
    chartDataLabelsUnavailable: 'Data labels add-on unavailable; chart remains usable.',
    chartStackTotalsUnavailable: 'Stack totals add-on unavailable; chart remains usable.',
  };
  (el as any).loadLibrary = () => Promise.resolve(mod);
  (el as any).loadDataLabelsFeature = () => Promise.resolve({ kind: 'feature-unavailable', mod });
  const wrapper = await fixture(html`<div></div>`);
  wrapper.append(el);
  await waitUntil(() => (el as any).chart != null, 'core chart never initialized');
  await waitUntil(
    () => el.shadowRoot?.querySelectorAll('[part="feature-warning"]').length === 2,
    'optional data-label warnings never rendered',
  );

  const warningTexts = [...el.shadowRoot!.querySelectorAll('[part="feature-warning"]')].map(
    (warning) => warning.textContent?.trim(),
  );
  expect(warningTexts).to.deep.equal([
    'Data labels add-on unavailable; chart remains usable.',
    'Stack totals add-on unavailable; chart remains usable.',
  ]);
  expect((el as any).chart != null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('canvas')).to.have.length(1);
  expect(announcementTexts(document, 'assertive')).to.deep.equal(warningTexts);
});

it('matches its own documented (attribute: false) contract for annotations -- a JSON attribute string is not a live write path', async () => {
  const el = (await fixture(
    html`<lr-chart annotations='[{"value":1,"label":"SLO"}]'></lr-chart>`
  )) as LyraChart;
  expect(el.annotations).to.deep.equal([]);
});

it('keeps the core chart usable and announces a localized warning when the annotation peer is unavailable', async () => {
  const mod = await import('chart.js');
  const el = document.createElement('lr-chart') as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [1] }];
  el.annotations = [{ value: 1, label: 'SLO' }];
  (el as unknown as { strings: Record<string, string> }).strings = {
    chartAnnotationsUnavailable: 'Annotations add-on unavailable; chart remains usable.',
  };
  (el as any).loadLibrary = () => Promise.resolve(mod);
  (el as any).loadAnnotationFeature = () =>
    Promise.resolve({ kind: 'feature-unavailable', mod });
  const wrapper = await fixture(html`<div></div>`);
  wrapper.append(el);
  await waitUntil(() => (el as any).chart != null, 'core chart never initialized');
  await waitUntil(
    () => el.shadowRoot?.querySelector('[part="feature-warning"]') != null,
    'optional annotation warning never rendered'
  );

  const warning = el.shadowRoot!.querySelector('[part="feature-warning"]')!.textContent!.trim();
  expect(warning).to.equal('Annotations add-on unavailable; chart remains usable.');
  expect((el as any).chart != null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('canvas')).to.have.length(1);
  expect(announcementTexts(document, 'assertive')).to.include(warning);
});

it('renders the reset-zoom-button part and emits `lr-zoom` once `onZoomComplete` fires, then again on `resetZoom()`', async () => {
  const el = (await fixture(html`<lr-chart zoomable></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  expect((el.shadowRoot!.querySelector('[part="reset-zoom-button"]')) == null).to.be.true;

  const onZoomComplete = (el as any).buildConfig().options.plugins.zoom.zoom.onZoomComplete;
  let event: CustomEvent | undefined;
  el.addEventListener('lr-zoom', (e) => (event = e as CustomEvent), { once: true });
  onZoomComplete();
  await el.updateComplete;
  expect(event!.detail).to.deep.equal({ zoomed: true });
  expect(el.shadowRoot!.querySelector('[part="reset-zoom-button"]')).to.exist;

  let resetEvent: CustomEvent | undefined;
  el.addEventListener('lr-zoom', (e) => (resetEvent = e as CustomEvent), { once: true });
  el.resetZoom();
  await el.updateComplete;
  expect(resetEvent!.detail).to.deep.equal({ zoomed: false });
  expect((el.shadowRoot!.querySelector('[part="reset-zoom-button"]')) == null).to.be.true;
});

it('keeps the user-set zoom range across data and locale updates while zoomed', async () => {
  const el = (await fixture(html`<lr-chart zoomable></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B', 'C', 'D', 'E', 'F'];
  el.datasets = [{ label: 'x', data: [1, 2, 3, 4, 5, 6] }];
  await el.updateComplete;
  await waitUntil(
    () => typeof (el as any).chart?.zoomScale === 'function',
    'zoom plugin never attached',
    { timeout: 4000 }
  );
  const chart = (el as any).chart;
  chart.zoomScale('x', { min: 1, max: 3 }, 'none');
  (el as any).buildConfig().options.plugins.zoom.zoom.onZoomComplete();
  await el.updateComplete;

  el.datasets = [{ label: 'x', data: [6, 5, 4, 3, 2, 1] }];
  await el.updateComplete;
  // wait-reason: asserting the zoomed range is NOT reset by the dataset swap (no event to await)
  await new Promise((resolve) => setTimeout(resolve, 50));

  const scale = (el as any).chart.scales.x;
  expect([scale.min, scale.max]).to.deep.equal([1, 3]);
  expect(el.shadowRoot!.querySelector('[part="reset-zoom-button"]')).to.exist;

  el.setAttribute('locale', 'en-US');
  await el.updateComplete;
  // wait-reason: asserting the zoomed range is NOT reset by the locale change (no event to await)
  await new Promise((resolve) => setTimeout(resolve, 50));
  const localizedScale = (el as any).chart.scales.x;
  expect([localizedScale.min, localizedScale.max]).to.deep.equal([1, 3]);
  el.resetZoom();
  await el.updateComplete;
  expect([(el as any).chart.scales.x.min, (el as any).chart.scales.x.max]).to.deep.equal([0, 5]);
});

it('resets the zoomed flag (and hides the reset-zoom-button) when a type change rebuilds the Chart.js instance while zoomed', async () => {
  const el = (await fixture(html`<lr-chart zoomable></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const instance = (el as any).chart;

  const onZoomComplete = (el as any).buildConfig().options.plugins.zoom.zoom.onZoomComplete;
  onZoomComplete();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="reset-zoom-button"]')).to.exist;

  el.type = 'bar';
  await el.updateComplete;
  await waitUntil(() => (el as any).chart !== instance);
  expect((el as any).zoomed).to.equal(false);
  expect((el.shadowRoot!.querySelector('[part="reset-zoom-button"]')) == null).to.be.true;
});

it('disables Chart.js animation when the user prefers reduced motion', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const originalMatchMedia = window.matchMedia;
  window.matchMedia = (query: string) =>
    mediaQueryList(query, query === '(prefers-reduced-motion: reduce)');
  try {
    expect((el as any).buildConfig().options.animation).to.equal(false);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it('updates an existing chart when its inherited motion preference changes', async () => {
  const original = window.matchMedia;
  window.matchMedia = query => mediaQueryList(query, false);
  try {
    const scope = await fixture<HTMLElement>(html`<section><lr-chart></lr-chart></section>`);
    const chart = scope.querySelector<LyraChart>('lr-chart')!;
    chart.type = 'line';
    chart.labels = ['A', 'B'];
    chart.datasets = [{ label: 'x', data: [1, 2] }];
    await chart.updateComplete;
    await waitUntil(() => (chart as any).chart != null);
    scope.setAttribute('data-lr-motion', 'reduce');
    await waitUntil(() => (chart as any).chart.options.animation === false);
    expect((chart as any).buildConfig().options.animation).to.equal(false);
    chart.setAttribute('data-lr-motion', 'system');
    await waitUntil(() => (chart as any).chart.options.animation !== false);
    expect((chart as any).buildConfig().options.animation).to.equal(undefined);
  } finally {
    window.matchMedia = original;
  }
});

it('leaves Chart.js animation at its own default when the user has no reduced-motion preference', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const originalMatchMedia = window.matchMedia;
  window.matchMedia = (query: string) => mediaQueryList(query, false);
  try {
    expect((el as any).buildConfig().options.animation).to.equal(undefined);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it('does not let a `__proto__` key in the raw `config` passthrough pollute Object.prototype', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  const malicious = JSON.parse('{"options": {"__proto__": {"polluted": true}}}') as Partial<
    LyraChart['config']
  >;
  el.config = malicious as never;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(({} as any).polluted).to.equal(undefined);
  expect((config.options as any).polluted).to.equal(undefined);
});

it('uses `height` as a private fallback without overwriting the public --lr-chart-height hook', async () => {
  const el = (await fixture(html`<lr-chart height="500px"></lr-chart>`)) as LyraChart;
  await el.updateComplete;
  expect(el.style.getPropertyValue('--lr-chart-height').trim()).to.equal('');
  expect(el.style.getPropertyValue('--_lr-chart-height').trim()).to.equal('500px');
  expect(getComputedStyle(el).height).to.equal('500px');

  el.style.setProperty('--lr-chart-height', '420px');
  el.height = '640px';
  await el.updateComplete;
  expect(el.style.getPropertyValue('--lr-chart-height').trim()).to.equal('420px');
  expect(el.style.getPropertyValue('--_lr-chart-height').trim()).to.equal('640px');
  expect(getComputedStyle(el).height).to.equal('420px');

  el.height = '12rem;position:fixed';
  await el.updateComplete;
  expect(el.style.getPropertyValue('--lr-chart-height').trim()).to.equal('420px');
  expect(el.style.getPropertyValue('--_lr-chart-height').trim()).to.equal('');
  expect(getComputedStyle(el).height).to.equal('420px');

  el.style.removeProperty('--lr-chart-height');
  expect(getComputedStyle(el).height).to.equal('280px');
});

it('renders the reset-zoom-button focus-visible outline from the focus-ring tokens', async () => {
  const el = (await fixture(html`
    <lr-chart data-lr-theme-scope
      zoomable
      style="--lr-focus-ring-width: 6px; --lr-focus-ring-color: rgb(4, 5, 6); --lr-focus-ring-offset: 3px;"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-chart>
  `)) as LyraChart;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');
  (el as any).zoomed = true;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reset-zoom-button"]')!;

  await sendKeys({ press: 'Tab' });
  button.focus();
  await waitUntil(() => {
    const computed = getComputedStyle(button);
    return (
      computed.outlineWidth === '6px' &&
      computed.outlineColor === 'rgb(4, 5, 6)' &&
      computed.outlineOffset === '3px'
    );
  }, 'the rendered reset-zoom focus ring never picked up the focus tokens');
});

it('resolves grid/tick/legend/tooltip colors from custom --lr-chart-* values set on the host', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.xLabel = 'X';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  el.style.setProperty('--lr-chart-grid-color', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-chart-tick-color', 'rgb(4, 5, 6)');
  el.style.setProperty('--lr-chart-legend-color', 'rgb(7, 8, 9)');
  el.style.setProperty('--lr-chart-tooltip-bg', 'rgb(10, 11, 12)');
  el.style.setProperty('--lr-chart-tooltip-color', 'rgb(13, 14, 15)');
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect(config.options.scales.x.grid.color).to.equal('rgb(1, 2, 3)');
  expect(config.options.scales.y.grid.color).to.equal('rgb(1, 2, 3)');
  expect(config.options.scales.x.ticks.color).to.equal('rgb(4, 5, 6)');
  expect(config.options.scales.y.ticks.color).to.equal('rgb(4, 5, 6)');
  expect(config.options.scales.x.title.color).to.equal('rgb(4, 5, 6)');
  expect(config.options.plugins.legend.labels.color).to.equal('rgb(7, 8, 9)');
  expect(config.options.plugins.tooltip.backgroundColor).to.equal('rgb(10, 11, 12)');
  expect(config.options.plugins.tooltip.titleColor).to.equal('rgb(13, 14, 15)');
  expect(config.options.plugins.tooltip.bodyColor).to.equal('rgb(13, 14, 15)');
});

it('resolves an axis tick-label font size from --lr-chart-tick-font-size, defaulting to Chart.js\'s own 12px built-in size (not a design token) so an unset token renders byte-identically to before the token existed', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const defaulted = (el as any).buildConfig();
  expect(defaulted.options.scales.x.ticks.font.size).to.equal(12);
  expect(defaulted.options.scales.y.ticks.font.size).to.equal(12);

  el.style.setProperty('--lr-chart-tick-font-size', '20px');
  await el.updateComplete;
  const overridden = (el as any).buildConfig();
  expect(overridden.options.scales.x.ticks.font.size).to.equal(20);
  expect(overridden.options.scales.y.ticks.font.size).to.equal(20);
});

it('leaves the r-scale pointLabels (radar/polarArea spoke labels) font UNSET by default -- Chart.js\'s own RadialLinearScale default for pointLabels is 10px, distinct from its 12px global tick default, so this must not adopt the adjacent ticks font size until the consumer explicitly sets --lr-chart-tick-font-size, at which point both follow it together', async () => {
  for (const type of ['radar', 'polarArea'] as const) {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = type;
    el.labels = ['A', 'B', 'C'];
    el.datasets = [{ label: 'x', data: [1, 2, 3] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const defaulted = (el as any).buildConfig();
    expect(defaulted.options.scales.r.pointLabels.font).to.equal(undefined);
    expect(defaulted.options.scales.r.ticks.font.size).to.equal(12);

    el.style.setProperty('--lr-chart-tick-font-size', '20px');
    await el.updateComplete;
    const overridden = (el as any).buildConfig();
    expect(overridden.options.scales.r.pointLabels.font.size).to.equal(20);
    expect(overridden.options.scales.r.pointLabels.font.size).to.equal(
      overridden.options.scales.r.ticks.font.size
    );
  }
});

it('defaults a color-less series to the themed categorical palette, keyed by index', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['Q1', 'Q2'];
  el.datasets = [
    { label: 'a', data: [1, 2] },
    { label: 'b', data: [3, 4] },
  ];
  el.style.setProperty('--lr-color-chart-1', 'rgb(1, 1, 1)');
  el.style.setProperty('--lr-color-chart-2', 'rgb(2, 2, 2)');
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  // Neither series set a color, so each takes its palette slot rather than Chart.js's
  // own near-black default (invisible on the dark theme). This is the charts-bar/charts-line
  // dark-mode regression the visual baselines caught.
  expect(config.data.datasets[0].backgroundColor).to.equal('rgb(1, 1, 1)');
  expect(config.data.datasets[0].borderColor).to.equal('rgb(1, 1, 1)');
  expect(config.data.datasets[1].backgroundColor).to.equal('rgb(2, 2, 2)');
  expect(config.data.datasets[1].borderColor).to.equal('rgb(2, 2, 2)');
});

it('lets an explicit series color override the default palette', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['Q1', 'Q2'];
  el.datasets = [{ label: 'a', data: [1, 2], color: 'rgb(9, 9, 9)' }];
  el.style.setProperty('--lr-color-chart-1', 'rgb(1, 1, 1)');
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect(config.data.datasets[0].borderColor).to.equal('rgb(9, 9, 9)');
});

it('defaults pie slices to distinct palette colors across the data', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'pie';
  el.labels = ['A', 'B', 'C'];
  el.datasets = [{ label: 'slices', data: [1, 2, 3] }];
  el.style.setProperty('--lr-color-chart-1', 'rgb(1, 1, 1)');
  el.style.setProperty('--lr-color-chart-2', 'rgb(2, 2, 2)');
  el.style.setProperty('--lr-color-chart-3', 'rgb(3, 3, 3)');
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect(config.data.datasets[0].backgroundColor).to.deep.equal([
    'rgb(1, 1, 1)',
    'rgb(2, 2, 2)',
    'rgb(3, 3, 3)',
  ]);
});

it('configures a fixed or auto-responsive legend position', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.legendPosition = 'left';
  expect((el as any).buildConfig().options.plugins.legend.position).to.equal('left');

  el.legendPosition = 'auto';
  (el as any).autoLegendPosition = 'bottom';
  expect((el as any).buildConfig().options.plugins.legend.position).to.equal('bottom');
});

it('accepts a per-scale legend position object and falls back to "top" for an invalid one', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.legendPosition = { x: 0.2, y: 40 };
  expect((el as any).buildConfig().options.plugins.legend.position).to.deep.equal({ x: 0.2, y: 40 });

  el.legendPosition = { x: 'not-a-number' } as unknown as typeof el.legendPosition;
  expect((el as any).buildConfig().options.plugins.legend.position).to.equal('top');

  el.legendPosition = 'not-a-real-position' as unknown as typeof el.legendPosition;
  expect((el as any).buildConfig().options.plugins.legend.position).to.equal('top');
});

it('applies one valueFormatter to numeric ticks, tooltips, and legend values', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'Revenue', data: [10, 20] }];
  el.valueFormatter = (value, context) => `${context}:${value}`;

  const config = (el as any).buildConfig();
  expect(config.options.scales.y.ticks.callback(10)).to.equal('tick:10');
  expect(config.options.plugins.tooltip.callbacks.label({ parsed: { y: 20 }, dataset: { label: 'Revenue' } })).to.equal(
    'Revenue: tooltip:20',
  );
  const labels = config.options.plugins.legend.labels.generateLabels({
    data: { datasets: [{ label: 'Revenue', data: [10, 20] }] },
  });
  expect(labels[0].text).to.equal('Revenue: legend:30');
});

it('shows the raw value and locale share in value-percentage legends when valueFormatter is unset', async () => {
  const el = (await fixture(html`<lr-chart
    type="doughnut"
    locale="en-US"
    legend-mode="datum"
    legend-display="value-percentage"
    .labels=${['Subscriptions', 'Services']}
    .datasets=${[{ label: 'Current', data: [1, 3] }]}
  ></lr-chart>`)) as LyraChart;

  await waitUntil(
    () => el.shadowRoot?.querySelectorAll('[part~="legend-item"]').length === 2,
    'value-percentage legend entries never rendered',
  );
  await el.updateComplete;

  expect(el.valueFormatter).to.be.undefined;
  expect(
    [...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')].map((item) => item.textContent?.trim()),
  ).to.deep.equal(['Subscriptions: 1 (25%)', 'Services: 3 (75%)']);
});

it('does not run category-axis tick labels through valueFormatter', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['Jan', 'Feb', 'Mar'];
  el.datasets = [{ label: 'Revenue', data: [10, 20, 30] }];
  el.valueFormatter = (value, context) => `${context}:${value}`;

  const config = (el as any).buildConfig();
  // The x scale is categorical (type: 'category') and must render the real label text, not
  // valueFormatter run against the tick index.
  expect(config.options.scales.x.ticks.callback).to.be.undefined;
  // The y scale is the numeric axis and must still run through valueFormatter.
  expect(config.options.scales.y.ticks.callback(10)).to.equal('tick:10');
});

it('positions the center slot from chart-area geometry', async () => {
  const el = (await fixture(html`
    <lr-doughnut-chart><span slot="center">Total</span></lr-doughnut-chart>
  `)) as LyraChart;
  (el as any).resolvedChartArea = { left: 20, top: 10, right: 180, bottom: 170, width: 160, height: 160 };
  await el.requestUpdate();
  const center = el.shadowRoot!.querySelector('[part="center"]') as HTMLElement;
  expect(center.style.left).to.equal('100px');
  expect(center.style.top).to.equal('90px');
  expect(el.chartArea?.width).to.equal(160);
});

for (const direction of ['ltr', 'rtl']) {
  it(`keeps offscreen center content inside a resized allocation in ${direction}`, async () => {
    const scroller = await fixture<HTMLElement>(html`
      <div dir=${direction} style="width:600px;height:180px;overflow:auto">
        <lr-doughnut-chart aria-label="Category totals" style="--lr-chart-height:120px"
          .labels=${['One', 'Two']} .datasets=${[{ data: [1, 2] }]}>
          <span slot="center">Total 12345</span>
        </lr-doughnut-chart>
        <div style="height:800px"></div>
      </div>
    `);
    const chart = scroller.querySelector('lr-doughnut-chart') as LyraChart;
    await waitUntil(() => Boolean(chart.chartArea), 'the initial chart layout must complete');
    let offscreen = false;
    const observer = new IntersectionObserver(([entry]) => {
      offscreen = Boolean(entry && !entry.isIntersecting);
    });
    observer.observe(chart);
    try {
      scroller.scrollTop = 500;
      await waitUntil(() => offscreen, 'the chart must leave the visible scroll area');
    } finally {
      observer.disconnect();
    }
    scroller.style.width = '240px';
    await waitUntil(() => (chart.chart?.chartArea?.width ?? Infinity) < 300,
      'the peer must finish its responsive layout');
    await waitUntil(() => chart.chartArea?.width === chart.chart?.chartArea?.width,
      'public geometry must follow the completed offscreen layout');
    await chart.updateComplete;
    expect(scroller.scrollWidth).to.be.at.most(scroller.clientWidth + 1);
    const center = chart.shadowRoot!.querySelector<HTMLElement>('[part="center"]')!;
    const plot = chart.shadowRoot!.querySelector<HTMLElement>('[part="plot"]')!;
    const centerBox = center.getBoundingClientRect();
    const plotBox = plot.getBoundingClientRect();
    expect(centerBox.left).to.be.at.least(plotBox.left);
    expect(centerBox.right).to.be.at.most(plotBox.right);
  });
}

it('degrades a .chartArea=${x} Lit binding to a silent no-op instead of throwing', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  const before = el.chartArea;
  expect(() => {
    (el as unknown as { chartArea: unknown }).chartArea = { left: 1, top: 2, right: 3, bottom: 4, width: 2, height: 2 };
  }).not.to.throw();
  expect(el.chartArea).to.equal(before);
});

it('refreshTheme() forces a redraw that re-reads the --lr-chart-* tokens after an out-of-band computed-style change', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  // Out-of-band: mutates the computed style directly, without touching any
  // reactive property, so Lit's own `updated()` has nothing to redraw on —
  // exactly the case a consumer's theme-toggle handler hits.
  el.style.setProperty('--lr-chart-tooltip-bg', 'rgb(9, 9, 9)');
  expect((el as any).chart.options.plugins.tooltip.backgroundColor).to.not.equal('rgb(9, 9, 9)');

  el.refreshTheme();
  expect((el as any).chart.options.plugins.tooltip.backgroundColor).to.equal('rgb(9, 9, 9)');
});

it('auto-redraws when a data-theme attribute mutates, without a manual refreshTheme() call', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  el.style.setProperty('--lr-chart-tooltip-bg', 'rgb(3, 4, 5)');
  // Trigger the ThemeWatcher's MutationObserver (a watched attribute on the host itself).
  el.setAttribute('data-theme', 'dark');
  // The observer coalesces to a microtask; give it a macrotask boundary to run + redraw.
  await aTimeout(0);
  await el.updateComplete;

  expect((el as any).chart.options.plugins.tooltip.backgroundColor).to.equal('rgb(3, 4, 5)');
});

it('coalesces a burst of theme attribute writes into a single redraw', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A'];
  el.datasets = [{ label: 'x', data: [1] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  let refreshes = 0;
  const realRefresh = (el as unknown as { refreshTheme: () => void }).refreshTheme.bind(el);
  (el as unknown as { refreshTheme: () => void }).refreshTheme = () => {
    refreshes++;
    realRefresh();
  };
  el.style.setProperty('--lr-chart-tooltip-bg', 'rgb(4, 5, 6)');
  el.setAttribute('data-theme', 'a');
  el.setAttribute('data-color-scheme', 'b');
  await aTimeout(0);
  // The watcher coalesces the burst to a single refresh (`class` is omitted here since Lit may
  // reflect its own class changes and trigger an unrelated update).
  expect(refreshes).to.equal(1);
});

it('emits `lr-point-activate` with the resolved point detail when the wired onClick handler fires', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [10, 20] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const chart = (el as any).chart;
  // Stub the mode-specific lookup `handlePointClick()` delegates to, rather
  // than synthesizing real canvas hit-testing geometry for a click event.
  const original = chart.getElementsAtEventForMode;
  chart.getElementsAtEventForMode = (_e: unknown, mode: string, options: unknown, useFinalPosition: unknown) => {
    expect(mode).to.equal('nearest');
    expect(options).to.deep.equal({ intersect: true });
    expect(useFinalPosition).to.equal(true);
    return [{ datasetIndex: 0, index: 1 }];
  };
  try {
    const onClick = (el as any).buildConfig().options.onClick;
    let event: CustomEvent | undefined;
    el.addEventListener('lr-point-activate', (e) => (event = e as CustomEvent), { once: true });
    onClick({} as never, [], chart);
    expect(event!.detail).to.deep.equal({ datasetIndex: 0, index: 1, label: 'B', value: 20 });
  } finally {
    chart.getElementsAtEventForMode = original;
  }
});

it('retains a safe scatter point id through pointer and keyboard activation', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.config = {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'Listings',
        data: [{ x: 1, y: 2, id: 'listing-7', label: 'Listing 7' }],
      }],
    },
  };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const chart = (el as any).chart;
  const original = chart.getElementsAtEventForMode;
  chart.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 0 }];
  try {
    const details: unknown[] = [];
    el.addEventListener('lr-point-activate', (event) => {
      details.push((event as CustomEvent).detail);
    });
    (el as any).buildConfig().options.onClick({} as never, [], chart);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(details).to.have.length(2);
    for (const detail of details) {
      expect(detail).to.deep.equal({
        datasetIndex: 0,
        index: 0,
        label: 'Listing 7',
        value: { x: 1, y: 2, id: 'listing-7', label: 'Listing 7' },
      });
    }
  } finally {
    chart.getElementsAtEventForMode = original;
  }
});

it('does not emit `lr-point-activate` when the click misses every point/segment', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [10, 20] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const chart = (el as any).chart;
  const original = chart.getElementsAtEventForMode;
  chart.getElementsAtEventForMode = () => [];
  try {
    const onClick = (el as any).buildConfig().options.onClick;
    let fired = false;
    el.addEventListener('lr-point-activate', () => (fired = true), { once: true });
    onClick({} as never, [], chart);
    expect(fired).to.equal(false);
  } finally {
    chart.getElementsAtEventForMode = original;
  }
});

it('defaults `options.indexAxis` to "x" and flips it with `index-axis="y"`', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  expect((el as any).buildConfig().options.indexAxis).to.equal('x');

  el.setAttribute('index-axis', 'y');
  await el.updateComplete;
  expect((el as any).buildConfig().options.indexAxis).to.equal('y');
});

// 9.0.0 removed the `horizontal` boolean outright: it was exactly `indexAxis === 'y'`, and two
// spellings for one axis flip meant a consumer could set both and get no warning about which won.
it('no longer exposes a `horizontal` alias, and a stray horizontal attribute cannot flip the axis', async () => {
  const el = (await fixture(html`<lr-chart horizontal></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  expect('horizontal' in el).to.equal(false);
  expect((el as any).buildConfig().options.indexAxis).to.equal('x');
});

it('stacks the x/y (and y2) scale entries for a bar chart when `stacked` is true, and leaves them unstacked by default', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  let config = (el as any).buildConfig();
  expect(config.options.scales.x.stacked).to.equal(false);
  expect(config.options.scales.y.stacked).to.equal(false);

  el.stacked = true;
  await el.updateComplete;
  config = (el as any).buildConfig();
  expect(config.options.scales.x.stacked).to.equal(true);
  expect(config.options.scales.y.stacked).to.equal(true);
});

it('also stacks the y2 scale of a dual-axis line chart when `stacked` is true', async () => {
  const el = (await fixture(html`<lr-chart stacked></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [
    { label: 'primary', data: [1, 2] },
    { label: 'secondary', data: [3, 4], axis: 'y2' },
  ];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.y2.stacked).to.equal(true);
});

it('does not stack a scatter chart\'s linear x scale even when `stacked` is true (bar/line types only, per spec)', async () => {
  const el = (await fixture(html`<lr-chart stacked></lr-chart>`)) as LyraChart;
  el.type = 'scatter';
  el.datasets = [{ label: 'x', points: [{ x: 1, y: 2 }] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  expect(config.options.scales.x.stacked).to.equal(false);
});

it('skips redrawing when scrolled off-screen', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  (el as any).visible = false;
  el.labels = ['A', 'B', 'C'];
  await el.updateComplete;
  expect((el as any).chart.data.labels).to.deep.equal(['A', 'B']);
});

it('redraws once when it becomes visible again after being off-screen', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  (el as any).visible = false;
  el.labels = ['A', 'B', 'C'];
  await el.updateComplete;
  (el as any).visible = true;
  (el as any).draw();
  await el.updateComplete;
  expect((el as any).chart.data.labels).to.deep.equal(['A', 'B', 'C']);
});

it('skips redrawing when the content signature is unchanged', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const dataRef = (el as any).chart.data;
  el.requestUpdate();
  await el.updateComplete;
  expect((el as any).chart.data).to.equal(dataRef);
});

it('refreshTheme() always redraws regardless of the signature gate', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const dataRef = (el as any).chart.data;
  el.refreshTheme();
  expect((el as any).chart.data).to.not.equal(dataRef);
});

it('builds scales for the config-overridden effective type, not the attribute type', async () => {
  const el = (await fixture(
    html`<lr-chart type="line" .datasets=${[{ label: 'a', data: [1, 2] }]} .config=${{ type: 'radar' }}></lr-chart>`,
  )) as LyraChart;
  await waitUntil(() => (el as any).chart != null, 'chart did not initialize', { timeout: 5000 });
  const chart = (el as unknown as { chart?: { options: { scales?: Record<string, unknown> } } }).chart;
  expect(chart?.options.scales?.['r']).to.exist;
  expect(chart?.options.scales?.['x']).to.not.exist;
});

it('actually suppresses the tooltip for a noTooltip series via plugin-level filtering', async () => {
  const el = (await fixture(
    html`<lr-chart type="line" .datasets=${[{ label: 'a', data: [1], noTooltip: true }, { label: 'b', data: [2] }]}></lr-chart>`,
  )) as LyraChart;
  await waitUntil(() => (el as any).chart != null, 'chart did not initialize', { timeout: 5000 });
  const chart = (el as unknown as { chart?: { options: { plugins?: { tooltip?: { filter?: (item: { datasetIndex: number }) => boolean } } } } }).chart;
  const filter = chart?.options.plugins?.tooltip?.filter;
  expect(filter?.({ datasetIndex: 0 })).to.be.false;
  expect(filter?.({ datasetIndex: 1 })).to.be.true;
});

it('does not construct a Chart.js instance if disconnected before the lazy chart.js import settles', async () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.datasets = [{ label: 'a', data: [1] }];
  document.body.appendChild(el);
  el.remove();
  // The guard runs in the memoized loader's own continuation; settle it, then one task.
  await loadChartJs();
  await aTimeout(0);
  // Boolean projection, not `.to.be.undefined` on the live instance -- see the
  // primitive-projection note above.
  expect((el as unknown as { chart?: unknown }).chart == null).to.be.true;
});

it('does not leak a Chart instance bound to a detached canvas when zoom turns on and the element disconnects before loadChartJsWithZoom() resolves', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const instanceBeforeZoom = (el as any).chart;

  // Turn zoom on and disconnect in the same synchronous tick — before the
  // dynamic import inside loadChartJsWithZoom() (real, un-mocked) can
  // possibly resolve — matching the `connectedCallback()` disconnect-guard
  // test above.
  el.zoomable = true;
  el.remove();
  await loadChartJsWithZoomResult();
  await aTimeout(0);

  // The chart that existed before disconnect must have been torn down by
  // disconnectedCallback() and never replaced by a new instance bound to the
  // now-detached canvas. `instanceBeforeZoom.canvas` itself is nulled out by
  // Chart.js's own `destroy()` (see chart.js's `Chart#destroy()`), so check
  // `config` (untouched by `destroy()`) instead, just to confirm this really
  // was a real, built Chart instance and not e.g. `undefined` all along.
  // Boolean projection, not `.to.be.undefined` on the live instance -- see the
  // primitive-projection note above.
  expect((el as any).chart == null).to.be.true;
  expect(instanceBeforeZoom.config.type).to.equal('line');
});

it('localizes the data table header and per-row fallback label via this.localize()', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = [];
  el.datasets = [{ label: 'Revenue', data: [1, 2] }];
  el.strings = { chartCategory: 'Catégorie', chartPointLabel: 'Point {n}' };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const headerCells = [...el.shadowRoot!.querySelectorAll('table th')];
  expect(headerCells[0]!.textContent).to.equal('Catégorie');
  const rowHeader = el.shadowRoot!.querySelector('tbody th') as HTMLElement;
  expect(rowHeader.textContent).to.equal('Point 1');
});

it('defaults to English "Category"/"Point N" when no strings override is set', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = [];
  el.datasets = [{ label: 'Revenue', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const headerCells = [...el.shadowRoot!.querySelectorAll('table th')];
  expect(headerCells[0]!.textContent).to.equal('Category');
  const rowHeader = el.shadowRoot!.querySelector('tbody th') as HTMLElement;
  expect(rowHeader.textContent).to.equal('Point 1');
});

it('localizes the "Reset zoom" button text via this.localize()', async () => {
  const el = (await fixture(html`<lr-chart zoomable></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['Jan', 'Feb'];
  el.datasets = [{ label: 'Revenue', data: [1, 2] }];
  el.strings = { resetZoom: 'Réinitialiser le zoom' };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  (el as any).zoomed = true;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('[part="reset-zoom-button"]') as HTMLElement;
  expect(button.textContent!.trim()).to.equal('Réinitialiser le zoom');
});

// A series with no explicit `color` must not fall through to Chart.js's own default fill
// (`rgba(0,0,0,0.1)`), which is a near-transparent black: faint on the light surface and
// effectively invisible on the dark one. Because Chart.js paints to <canvas> it cannot consume a
// CSS `var()`, so the default must also be resolved to a *concrete* color (unlike lite-chart,
// which can hand the SVG a raw `var(--lr-chart-color-N)`).
it('gives an uncolored cartesian series a concrete, themed default color for fill and border', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['Q1', 'Q2', 'Q3'];
  el.datasets = [{ label: 'Revenue', data: [1, 2, 3] }];
  await el.updateComplete;

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(ds.backgroundColor, 'backgroundColor must be set').to.be.a('string').and.not.equal('');
  expect(ds.borderColor, 'borderColor must be set').to.be.a('string').and.not.equal('');
  // Concrete, not an unresolved var() a canvas can't paint, and not Chart.js's transparent-black.
  expect(ds.backgroundColor).to.not.match(/^var\(/);
  expect(ds.backgroundColor).to.not.match(/rgba\(\s*0\s*,\s*0\s*,\s*0/);
});

it('uses a translucent area fill so a lower-valued sibling line remains visible', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.style.setProperty('--lr-color-chart-1', 'rgb(130, 80, 220)');
  el.labels = ['Jan', 'Feb'];
  el.datasets = [
    { label: 'Sessions', data: [8, 10], fill: true },
    { label: 'Errors', data: [1, 2], color: 'rgb(210, 35, 55)' },
  ];
  await el.updateComplete;

  const [area, line] = (el as any).buildConfig().data.datasets;
  expect(area.borderColor).to.equal('rgb(130, 80, 220)');
  expect(area.backgroundColor).to.match(
    /(?:rgba\(130,\s*80,\s*220,\s*0\.28\)|color\(srgb\s+[^/]+\/\s*0\.28\))/,
  );
  expect(line.backgroundColor).to.deep.equal(['rgb(210, 35, 55)']);
});

it('rotates the default palette across uncolored series so they stay distinguishable', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['Jan', 'Feb'];
  el.datasets = [
    { label: 'A', data: [1, 2] },
    { label: 'B', data: [3, 4] },
    { label: 'C', data: [5, 6] },
  ];
  await el.updateComplete;

  const [a, b, c] = (el as any).buildConfig().data.datasets;
  expect(a.borderColor).to.not.equal(b.borderColor);
  expect(b.borderColor).to.not.equal(c.borderColor);
  expect(a.borderColor).to.not.equal(c.borderColor);
});

it('never overrides an explicitly supplied series color with the default palette', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['Q1'];
  el.datasets = [{ label: 'Revenue', data: [1], color: '#123456' }];
  await el.updateComplete;

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(ds.backgroundColor).to.deep.equal(['rgb(18, 52, 86)']);
  expect(ds.borderColor).to.equal('rgb(18, 52, 86)');
});

// pie/doughnut/polarArea color per *slice*, not per dataset: one uncolored series with N points
// must yield an N-length color array so the slices are told apart, not a single flat color.
it('gives an uncolored pie a per-slice default palette so slices are distinguishable', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'pie';
  el.labels = ['A', 'B', 'C'];
  el.datasets = [{ label: 'Share', data: [30, 45, 25] }];
  await el.updateComplete;

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(ds.backgroundColor).to.be.an('array').with.lengthOf(3);
  expect(ds.backgroundColor[0]).to.not.match(/^var\(/);
  expect(ds.backgroundColor[0]).to.not.equal(ds.backgroundColor[1]);
});

it('gives an uncolored polar-area chart a per-slice palette too', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'polarArea';
  el.labels = ['A', 'B', 'C'];
  el.datasets = [{ label: 'Share', data: [30, 45, 25] }];
  await el.updateComplete;

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(ds.backgroundColor).to.be.an('array').with.lengthOf(3);
  expect(ds.backgroundColor[0]).to.not.equal(ds.backgroundColor[1]);
});

it('paints polar-area radial tick backdrops in the live surface color while leaving radar vertex markers unobstructed', async () => {
  const el = (await fixture(html`<lr-chart data-lr-theme-scope style="--lr-color-surface: rgb(20, 22, 26)"></lr-chart>`)) as LyraChart;
  el.datasets = [{ label: 'Model', data: [30, 45, 25] }];

  el.type = 'polarArea';
  await el.updateComplete;
  const polarTicks = (el as any).buildConfig().options.scales.r.ticks;
  expect(polarTicks.showLabelBackdrop).to.equal(true);
  expect(polarTicks.backdropColor).to.equal('rgb(20, 22, 26)');
  expect(polarTicks.backdropPadding).to.equal(2);

  el.type = 'radar';
  await el.updateComplete;
  const radarTicks = (el as any).buildConfig().options.scales.r.ticks;
  expect(radarTicks.showLabelBackdrop).to.equal(false);

  try {
    await setForcedColors('active');
    el.refreshTheme();
    el.type = 'polarArea';
    await el.updateComplete;
    const forcedPolarTicks = (el as any).buildConfig().options.scales.r.ticks;
    expect(forcedPolarTicks.showLabelBackdrop).to.equal(true);
    expect(forcedPolarTicks.backdropColor).to.be.a('string').and.not.equal(forcedPolarTicks.color);

    el.type = 'radar';
    await el.updateComplete;
    expect((el as any).buildConfig().options.scales.r.ticks.showLabelBackdrop).to.equal(false);
  } finally {
    await setForcedColors('none');
  }
});

// Regression coverage for the lifecycle-optional-peer-missing-fails-silently defect class --
// when the optional `chart.js` peer fails to load, <lr-chart> must fail closed into a visible,
// accessible visible error state plus a light-DOM assertive announcement instead of leaving a
// permanently blank canvas with no on-page indication anything is wrong.
it('renders a visible, accessible error state instead of a blank canvas when the chart.js peer fails to load', async () => {
  // Deliberately not using fixture(): loadLibrary must be overridden *before* the element ever
  // connects, since connectedCallback() calls it unconditionally on connect.
  const el = document.createElement('lr-chart') as unknown as LyraChart;
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(null);
  document.body.appendChild(el);
  try {
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') != null, 'error state never rendered', {
      timeout: 2000,
    });
    const errorEl = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(errorEl.hasAttribute('aria-hidden'), 'the visible error must remain discoverable').to.be
      .false;
    expect(errorEl.hasAttribute('role'), 'the shadow mirror must not be a second alert').to.be.false;
    expect(errorEl.textContent!.trim().length).to.be.greaterThan(0);
    expect(announcementTexts(document, 'assertive')).to.deep.equal([
      errorEl.textContent!.trim(),
    ]);
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelectorAll('canvas').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('lr-skeleton').length).to.equal(0);
  } finally {
    el.remove();
  }
});

it('routes the chart.js peer-missing error through a .strings override', async () => {
  const el = document.createElement('lr-chart') as unknown as LyraChart;
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(null);
  (el as unknown as { strings: Record<string, string> }).strings = {
    chartMissingLibrary: 'Bibliothèque de graphiques absente',
  };
  document.body.appendChild(el);
  try {
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') != null, 'error state never rendered', {
      timeout: 2000,
    });
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal(
      'Bibliothèque de graphiques absente',
    );
    expect(announcementTexts(document, 'assertive')).to.deep.equal([
      'Bibliothèque de graphiques absente',
    ]);
  } finally {
    el.remove();
  }
});

// --- deepMerge(): an explicit `undefined` override key keeps the generated base unchanged --------

it('deep-merges an explicit `undefined` override value by keeping the generated base, instead of nulling it out', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  el.config = { options: { scales: { x: undefined as never } } };
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const config = (el as any).buildConfig();
  // An explicit `undefined` at this key must not clobber the generated `x` scale -- it should
  // survive exactly as buildConfig() would have generated it with no override at all.
  expect(config.options.scales.x.type).to.equal('category');
  expect(config.options.scales.x.grid).to.exist;
});

// --- IntersectionObserver callback: isIntersecting fallback -------------------------------------

it('falls back to visible=true when an IntersectionObserver entry lacks isIntersecting (defensive fallback)', async () => {
  const callbacks: IntersectionObserverCallback[] = [];
  const OriginalIO = window.IntersectionObserver;
  class SpyIntersectionObserver extends OriginalIO {
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      super(callback, options);
      callbacks.push(callback);
    }
  }
  (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
    SpyIntersectionObserver;
  try {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'line';
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    (el as any).visible = false;
    const callback = callbacks[callbacks.length - 1];
    // An empty entries array -- entries[0] is undefined, so `entries[0]?.isIntersecting` is
    // undefined too, forcing the `?? true` fallback rather than a real observed boolean.
    if (!callback) throw new Error('Expected the chart visibility observer callback');
    callback([], new OriginalIO(() => {}));
    expect((el as any).visible).to.equal(true);
  } finally {
    (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver = OriginalIO;
  }
});

// --- zoom-plugin dynamic import racing a disconnect (distinct timing from the leak test above) --

it('skips drawing when the element disconnects after zoom starts loading but before loadChartJsWithZoom() resolves', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  el.zoomable = true;
  // Let `updated()` actually run (and kick off `loadChartJsWithZoom().then(...)`) while still
  // connected -- unlike the "does not leak..." test above, which disconnects in the same
  // synchronous tick and never reaches that `.then()` registration at all.
  await el.updateComplete;
  el.remove();
  await loadChartJsWithZoomResult();
  await aTimeout(0);

  // Boolean projection, not `.to.be.undefined` on the live instance -- see the
  // primitive-projection note above.
  expect((el as any).chart == null).to.be.true;
});

// --- seriesToDataset(): array color passthrough, empty-palette fallback, dash ---------------------

it('passes an explicit per-slice color array through unchanged instead of wrapping it', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'pie';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'Share', data: [1, 2], color: ['#111111', '#222222'] }];
  await el.updateComplete;

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(ds.backgroundColor).to.deep.equal(['rgb(17, 17, 17)', 'rgb(34, 34, 34)']);
  expect(ds.borderColor).to.deep.equal(['rgb(17, 17, 17)', 'rgb(34, 34, 34)']);
});

it('seriesToDataset leaves the palette fallback color undefined when given an empty palette', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const ds = (el as any).seriesToDataset({ label: 'A', data: [1] }, 0, [], 'bar');
  expect(ds.backgroundColor).to.equal(undefined);
  expect(ds.borderColor).to.equal(undefined);
});

it('defaults a series with neither data nor points to an empty array instead of throwing', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'pie';
  el.labels = [];
  el.datasets = [{ label: 'Empty' } as never];
  await el.updateComplete;

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(ds.data).to.deep.equal([]);
  expect(ds.backgroundColor).to.deep.equal([]);
});

it('sets a dashed borderDash for a series with dash: true', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [1, 2], dash: true }];
  await el.updateComplete;

  const ds = (el as any).buildConfig().data.datasets[0];
  expect(ds.borderDash).to.deep.equal([4, 4]);
});

it('copies a custom dash pattern and falls back to the default dash for an invalid one', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'line';
  el.labels = ['A', 'B'];
  const pattern = [8, 3, 2, 3];
  el.datasets = [
    { label: 'dash-dot', data: [1, 2], dash: pattern },
    { label: 'solid', data: [1, 2], dash: [] },
    { label: 'negative', data: [1, 2], dash: [4, -1] },
    { label: 'long', data: [1, 2], dash: Array.from({ length: 17 }, () => 1) },
    { label: 'off', data: [1, 2], dash: false },
  ];
  await el.updateComplete;
  pattern[0] = 99;
  expect(el.datasets[0]!.dash, 'admission copies the caller array').to.deep.equal([8, 3, 2, 3]);
  const datasets = (el as any).buildConfig().data.datasets as { borderDash?: number[] }[];
  expect(datasets.map(ds => ds.borderDash)).to.deep.equal([[8, 3, 2, 3], [], [4, 4], [4, 4], undefined]);
});

// --- handlePointClick(): fail-closed dangling index -----------------------------------------------

it('does not emit when a resolved click carries an index with no backing data', async () => {
  const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
  el.type = 'bar';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'x', data: [10, 20] }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const chart = (el as any).chart;
  const original = chart.getElementsAtEventForMode;
  chart.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 99 }];
  try {
    const onClick = (el as any).buildConfig().options.onClick;
    let pointClick = false;
    el.addEventListener('lr-point-activate', () => {
      pointClick = true;
    }, { once: true });
    onClick({} as never, [], chart);
    expect(pointClick).to.equal(false);
  } finally {
    chart.getElementsAtEventForMode = original;
  }
});

// --- localizedChartType(): unrecognized effective type falls back to the raw string --------------

it('falls back to the raw type string when the effective type has no known message-key mapping', () => {
  // Direct unit call, not connected/loaded -- an unregistered Chart.js controller name would throw
  // if it ever reached a real `new Chart()` construction, which isn't what this line is about.
  const el = document.createElement('lr-chart') as LyraChart;
  el.config = { type: 'customController' as never };
  const text = (el as any).localizedChartType();
  expect(text).to.equal('customController');
});

// --- formatValue(): non-numeric raw value is left unformatted -----------------------------------

it('leaves a non-numeric raw value unformatted instead of calling valueFormatter with NaN', async () => {
  const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Revenue', data: [10] }];
  el.valueFormatter = (value, context) => `${context}:${value}`;

  const config = (el as any).buildConfig();
  const result = config.options.scales.y.ticks.callback('not-a-number');
  expect(result).to.equal('not-a-number');
});

// --- legendValue(): no matching dataset, indexed slice value, empty-series fallback --------------

it('legendValue returns undefined for a legend item whose dataset index has no matching dataset', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const value = (el as any).legendValue({ datasetIndex: 5 }, { data: { datasets: [{ label: 'A', data: [1, 2] }] } });
  expect(value).to.equal(undefined);
});

it('legendValue returns the value at a specific integer item.index instead of summing the whole series (per-slice pie/doughnut legend items)', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.config = { data: { datasets: [{ label: 'A', data: [10, 20, 30] }] } };
  const value = (el as any).legendValue(
    { datasetIndex: 0, index: 1 },
    {},
  );
  expect(value).to.equal(20);
});

it('legendValue returns undefined (not zero) for a whole-dataset legend item whose series has no finite values', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const value = (el as any).legendValue({ datasetIndex: 0 }, { data: { datasets: [{ label: 'Empty', data: [] }] } });
  expect(value).to.equal(undefined);
});

it('saturates stack-total and whole-series legend reductions instead of overflowing finite inputs', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.type = 'bar';
  el.labels = ['Q1'];
  el.datasets = [
    { label: 'A', data: [Number.MAX_VALUE] },
    { label: 'B', data: [Number.MAX_VALUE] },
  ];

  expect((el as any).computeStackTotals('y')).to.deep.equal([Number.MAX_VALUE]);
  expect(
    (el as any).legendValue(
      { datasetIndex: 0 },
      { data: { datasets: [{ label: 'A', data: [Number.MAX_VALUE, Number.MAX_VALUE] }] } },
    ),
  ).to.equal(Number.MAX_VALUE);
});

// --- legendLabels(): no datasets array, and a dataset with no explicit label ---------------------

it('legendLabels falls back to an empty items array when chart.data.datasets is undefined, instead of throwing', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const labels = (el as any).legendLabels({ data: {} });
  expect(labels).to.deep.equal([]);
});

it('legendLabels labels a dataset by its 1-based index when it has no explicit label', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.config = { data: { datasets: [{ data: [1, 2] }] } };
  const labels = (el as any).legendLabels({});
  expect(labels[0].text).to.equal('1');
});

// --- tooltipLabel(): non-object parsed value, r/x fallbacks, unchanged-format guard --------------

it('reads the radar/polarArea parsed.r value when .y is absent, and omits the series-label prefix when the dataset has no label', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.valueFormatter = (value, context) => `${context}:${value}`;
  const text = (el as any).tooltipLabel({ parsed: { r: 5 }, dataset: {} });
  expect(text).to.equal('tooltip:5');
});

it('reads a non-object parsed value directly for pie/doughnut-style tooltips', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.valueFormatter = (value, context) => `${context}:${value}`;
  const text = (el as any).tooltipLabel({ parsed: 42, dataset: { label: 'Share' } });
  expect(text).to.equal('Share: tooltip:42');
});

it('returns undefined (letting Chart.js render its own default) when the formatted value is unchanged from the raw value', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  // No valueFormatter set -- formatValue() returns the raw value unchanged.
  const text = (el as any).tooltipLabel({ parsed: { y: 5 }, dataset: { label: 'S' } });
  expect(text).to.equal(undefined);
});

// --- updateAutoLegendPosition(): clientWidth fallback when getBoundingClientRect is zeroed out ---

it('falls back to clientWidth for auto legend sizing when getBoundingClientRect width is zeroed out (e.g. a zero-scale transform)', async () => {
  const wrapper = await fixture(html`
    <div style="display: flex; width: 300px;">
      <lr-chart style="transform: scale(0);"></lr-chart>
    </div>
  `);
  const el = wrapper.querySelector('lr-chart') as LyraChart;
  (el as any).updateAutoLegendPosition();
  expect(el.getBoundingClientRect().width).to.equal(0);
  expect(el.clientWidth).to.be.greaterThan(0);
  expect((el as any).autoLegendPosition).to.equal('bottom');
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

describe('chart robustness regressions', () => {
  it('lets a focused canvas activate the same datum detail as pointer input', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'bar';
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('tabindex')).to.equal('0');
    const details: unknown[] = [];
    el.addEventListener('lr-point-activate', (event) => details.push((event as CustomEvent).detail));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(details).to.deep.equal([{ datasetIndex: 0, index: 1, label: 'B', value: 20 }]);
  });

  it('renders activation controls in the generated data table with the documented datum detail', async () => {
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const activation = el.shadowRoot!.querySelector('[part="data-table"] tbody button') as HTMLButtonElement;
    expect(activation?.textContent?.trim()).to.equal('10');
    let detail: unknown;
    el.addEventListener('lr-point-activate', (event) => (detail = (event as CustomEvent).detail), {
      once: true,
    });
    activation.click();
    expect(detail).to.deep.equal({ datasetIndex: 0, index: 0, label: 'A', value: 10 });
  });

  it('suppresses the generated fallback table when custom data-table content is supplied', async () => {
    const el = (await fixture(html`
      <lr-chart>
        <table slot="data-table"><tbody><tr><td>Custom table</td></tr></tbody></table>
      </lr-chart>
    `)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    await aTimeout(0);

    expect(el.shadowRoot!.querySelectorAll('[part="data-table"] > table')).to.have.length(0);
    expect(el.querySelectorAll('table[slot="data-table"]')).to.have.length(1);
  });

it('caps the generated table at 1,000 endpoint-preserving records and announces the sampling alternative', async () => {
    const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const el = (await fixture(html`<lr-chart
      with-data-table
      .strings=${{ chartDataSampled: 'Sampled records; use a custom table.' }}
    ></lr-chart>`)) as LyraChart;
    el.labels = labels;
    el.datasets = [{ label: 'Revenue', data: labels.map((_, index) => index) }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const rows = [...el.shadowRoot!.querySelectorAll('[part="data-table"] tbody tr')];
    expect(rows.length).to.be.at.most(1000);
    expect(rows.length).to.be.greaterThan(2);
    expect(rows[0]!.querySelector('th')?.textContent).to.equal('C0');
    expect(rows.at(-1)!.querySelector('th')?.textContent).to.equal('C1000');
    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain(
      'Sampled records',
  );
});

it('names the sampled plot, not a generated table, when a custom data table is slotted', async () => {
  const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
  const el = (await fixture(html`<lr-chart
    .strings=${{ chartPlotSampled: 'Sampled plot; the table lists all data.' }}
  ><table slot="data-table"><tbody><tr><td>Custom table</td></tr></tbody></table></lr-chart>`)) as LyraChart;
  el.labels = labels;
  el.datasets = [{ label: 'Revenue', data: labels.map((_, index) => index) }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain('Sampled plot');
});

it('keeps initial sampling silent and announces only a later transition into sampling', async () => {
  // The preceding integration test proves real high-cardinality data reaches the sampling notice.
  // A controllable predicate isolates its mount-versus-transition announcement lifecycle here.
  let sampled = true;
  const el = document.createElement('lr-chart') as LyraChart;
  (el as any).generatedDataIsSampled = () => sampled;
  el.strings = { chartDataSampled: 'Sampled records; use a custom table.' };
  el.labels = ['C0'];
  el.datasets = [{ label: 'Series 0', data: [0] }];
  el.withoutAnimation = true;
  el.withoutLegend = true;
  const mount = await fixture(html`<div></div>`);
  mount.append(el);
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart never became ready', { timeout: 5_000 });

  expect(announcementTexts()).to.deep.equal([]);

  sampled = false;
  el.requestUpdate();
  await el.updateComplete;
  sampled = true;
  el.requestUpdate();
  await el.updateComplete;

  expect(announcementTexts()).to.deep.equal(['Sampled records; use a custom table.']);
});

it('locale-formats generated table values, row ordinals, and summary counts', async () => {
    const el = (await fixture(html`<lr-chart locale="ar-EG" with-data-table></lr-chart>`)) as LyraChart;
    el.labels = [];
    el.datasets = [{ label: 'Revenue', data: [1234.5] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const formatter = new Intl.NumberFormat(resolveLyraLocale(el));
    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect(table.querySelector('tbody th')?.textContent).to.contain(formatter.format(1));
    expect(table.querySelector('tbody td')?.textContent).to.equal(formatter.format(1234.5));
    expect(el.shadowRoot!.querySelector('[part="description"]')?.textContent).to.contain(
      formatter.format(1),
    );
  });

  it('formats generated data-table cells through valueFormatter with table context', async () => {
    const contexts: string[] = [];
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [{ label: 'Revenue', data: [1234.5] }];
    el.valueFormatter = (value, context) => {
      contexts.push(context);
      return `${context}:€${value.toFixed(2)}`;
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect(
      el.shadowRoot!.querySelector('[part="data-table"] tbody td')?.textContent?.trim(),
    ).to.equal('table:€1234.50');
    expect(contexts).to.include('table');
  });

  it('routes the spoken surface (description and keyboard announcement) through valueFormatter', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'Revenue', data: [1234.5] }];
    el.valueFormatter = (value, context) => `${context}:€${value.toFixed(2)}`;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect((el as any).chartDescription()).to.contain('table:€1234.50');

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect((el as any).keyboardDatumAnnouncement).to.contain('table:€1234.50');
  });

  it('adds formatted totals to the accessible table when stacked and stackTotals are enabled', async () => {
    const el = (await fixture(html`
      <lr-chart
        type="bar"
        stacked
        stack-totals
        with-data-table
        .strings=${{ chartTotal: 'Gesamt' }}
      ></lr-chart>
    `)) as LyraChart;
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'Product', data: [10, null] },
      { label: 'Services', data: [20, null] },
    ];
    el.valueFormatter = (value, context) => `${context}:${value}`;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent?.trim())).to.deep.equal([
      'Category',
      'Product',
      'Services',
      'Gesamt',
    ]);
    expect([...table.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim()),
    )).to.deep.equal([
      ['table:10', 'table:20', 'table:30'],
      ['No data', 'No data', 'No data'],
    ]);
  });

  it('renders distinct, labelled accessible totals for primary and secondary-axis stacks', async () => {
    const el = (await fixture(html`
      <lr-chart
        type="line"
        stacked
        stack-totals
        with-data-table
        y-label="Revenue"
        y2-label="Duration"
        .strings=${{ chartAxisTotal: '{axis} sum' }}
      ></lr-chart>
    `)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Product', data: [10] },
      { label: 'Services', data: [20] },
      { label: 'Runtime', data: [5], axis: 'y2' },
      { label: 'Queue', data: [7], axis: 'y2' },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent?.trim())).to.deep.equal([
      'Category',
      'Product',
      'Services',
      'Runtime',
      'Queue',
      'Revenue sum',
      'Duration sum',
    ]);
    expect([...table.querySelectorAll('tbody td')].map((cell) => cell.textContent?.trim())).to.deep.equal([
      '10',
      '20',
      '5',
      '7',
      '30',
      '12',
    ]);
  });

  it('does not add a total column when stackTotals is unset or the chart is not stacked', async () => {
    const el = (await fixture(html`<lr-chart type="bar" with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Product', data: [10] },
      { label: 'Services', data: [20] },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    expect(el.shadowRoot!.querySelectorAll('[part="data-table"] thead th')).to.have.length(3);

    el.stackTotals = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="data-table"] thead th')).to.have.length(3);
  });

  it('lets string overrides replace fixed legend and tooltip punctuation', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.strings = { chartValueLabel: '{label} equals {value}' };
    el.valueFormatter = (value, context) => `${context}-${value}`;
    el.config = { data: { datasets: [{ label: 'Revenue', data: [10, 20] }] } };

    expect(
      (el as any).tooltipLabel({
        parsed: { y: 20 },
        dataset: { label: 'Revenue' },
      }),
    ).to.equal('Revenue equals tooltip-20');
    const labels = (el as any).legendLabels({});
    expect(labels[0].text).to.equal('Revenue equals legend-30');
  });

  it('materializes CSS expressions for every caller-supplied canvas color route', async () => {
    const el = (await fixture(html`
      <lr-chart
        style="
          --series-color: rgb(10, 20, 30);
          --slice-color: rgb(40, 50, 60);
          --point-color: rgb(70, 80, 90);
          --segment-color: rgb(100, 110, 120);
        "
      ></lr-chart>
    `)) as LyraChart;
    el.datasets = [
      {
        label: 'Revenue',
        data: [1, 2],
        color: ['var(--series-color)', 'var(--slice-color)'],
        pointColors: ['var(--point-color)'],
        segmentColors: ['var(--segment-color)'],
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const dataset = (el as any).buildConfig().data.datasets[0];
    expect(dataset.backgroundColor).to.deep.equal(['rgb(10, 20, 30)', 'rgb(40, 50, 60)']);
    expect(dataset.borderColor).to.deep.equal(['rgb(10, 20, 30)', 'rgb(40, 50, 60)']);
    expect(dataset.pointBackgroundColor).to.deep.equal(['rgb(70, 80, 90)']);
    expect(dataset.segment.borderColor({ p0DataIndex: 0 })).to.equal('rgb(100, 110, 120)');
  });

  it('does not confuse a legitimate sentinel-like canvas color with an invalid expression', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1], color: 'rgb(1, 2, 3)' }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect((el as any).buildConfig().data.datasets[0].borderColor).to.equal('rgb(1, 2, 3)');
  });

  it('materializes currentColor and falls back from unresolved canvas variables', async () => {
    const el = (await fixture(html`
      <lr-chart style="color: rgb(21, 31, 41)"></lr-chart>
    `)) as LyraChart;
    el.datasets = [
      { label: 'Current', data: [1], color: 'currentColor' },
      { label: 'Missing', data: [2], color: 'var(--missing-series-color)' },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const datasets = (el as any).buildConfig().data.datasets;
    expect(datasets[0].borderColor).to.equal('rgb(21, 31, 41)');
    expect(datasets[1].borderColor).to.equal(seriesPalette(el)[1]);
  });

  it('materializes color-mix expressions before handing them to canvas', async () => {
    const el = (await fixture(html`
      <lr-chart
        style="
          --mix-start: rgb(255, 0, 0);
          --mix-end: rgb(0, 0, 255);
        "
      ></lr-chart>
    `)) as LyraChart;
    el.datasets = [
      {
        label: 'Mixed',
        data: [1],
        color: 'color-mix(in srgb, var(--mix-start) 50%, var(--mix-end))',
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const color = (el as any).buildConfig().data.datasets[0].borderColor as string;
    expect(color).to.not.match(/(?:color-mix|var)\(/);
    expect(CSS.supports('color', color)).to.be.true;
  });
});

describe('data labels and stack totals', () => {
  it('leaves the datalabels plugin display disabled when data-labels is unset (additive-guarantee)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    const config = (el as any).buildConfig();
    // Keep an unset chart explicitly disabled even if a consumer independently
    // registers chartjs-plugin-datalabels globally.
    expect(config.options.plugins.datalabels.display).to.equal(false);
  });

  it('enables the datalabels plugin display when data-labels is set', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    const config = (el as any).buildConfig();
    expect(config.options.plugins.datalabels.display).to.not.equal(false);
    expect(config.options.plugins.datalabels.textStrokeWidth).to.be.greaterThan(0);
    expect(config.options.plugins.datalabels.textStrokeColor).to.be.a('string');
  });

  it('reflects the data-labels attribute to the dataLabels property', async () => {
    const el = (await fixture(html`<lr-chart data-labels></lr-chart>`)) as LyraChart;
    expect((el as unknown as { dataLabels: boolean }).dataLabels).to.equal(true);
  });

  it('keeps visual stack totals inactive until the chart is actually stacked', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Product', data: [10] },
      { label: 'Services', data: [20] },
    ];
    el.stackTotals = true;

    let datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(false);

    el.stacked = true;
    datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(true);
  });

  it('computes null-aware per-category stack totals', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1', 'Q2', 'Q3'];
    el.datasets = [
      { label: 'A', data: [10, null as unknown as number, 5] },
      { label: 'B', data: [20, 30, null as unknown as number] },
    ];
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    // Per-category totals across datasets on the same axis, skipping nulls:
    // Q1 = 10+20 = 30, Q2 = 0+30 = 30, Q3 = 5+0 = 5.
    const totals = (el as any).computeStackTotals('y');
    expect(totals).to.deep.equal([30, 30, 5]);
  });

  it('returns no total for a category whose every value is null', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'A', data: [10, null as unknown as number] },
      { label: 'B', data: [20, null as unknown as number] },
    ];
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    const totals = (el as any).computeStackTotals('y');
    // Q1 = 30; Q2 all-null -> null (no total drawn), not 0.
    expect(totals[0]).to.equal(30);
    expect(totals[1]).to.equal(null);
  });

  it('builds a chart with the data-labels plugin registered per-instance without disturbing a sibling chart', async () => {
    // A labelled chart and a plain chart on the same page. Per-instance
    // registration means the plugin attaches ONLY to the labelled one; a global
    // registration would attach to (and crash the next update of) the plain one.
    const pair = await fixture<HTMLElement>(html`<div style="display:flex;width:640px;max-width:100%;height:240px">
      <lr-chart data-labels type="bar" style="width:50%;height:240px"></lr-chart>
      <lr-chart type="bar" style="width:50%;height:240px"></lr-chart>
    </div>`);
    const labelled = pair.querySelector<LyraChart>('lr-chart[data-labels]')!;
    labelled.labels = ['Jan', 'Feb'];
    labelled.datasets = [{ label: 'Revenue', data: [10, 20] }];
    const plain = pair.querySelector<LyraChart>('lr-chart:not([data-labels])')!;
    plain.labels = ['Jan', 'Feb'];
    plain.datasets = [{ label: 'Cost', data: [5, 8] }];

    await labelled.updateComplete;
    await plain.updateComplete;
    await waitUntil(() => (labelled as any).chart != null, 'labelled chart never initialized', {
      timeout: 5000,
    });
    await waitUntil(() => (plain as any).chart != null, 'plain chart never initialized', {
      timeout: 5000,
    });
    // The labelled chart's per-instance plugin is present; the plain chart's
    // config carries no plugins array (so the plugin never touches it).
    await waitUntil(() => (labelled as any).dataLabelsPlugin != null, 'plugin never loaded', {
      timeout: 5000,
    });
    expect((labelled as any).buildConfig().plugins).to.be.an('array').with.lengthOf(1);
    expect((plain as any).buildConfig().plugins).to.equal(undefined);

    // The plugin must be attached to the LIVE chart, not merely present in the
    // config: chart.js reads config.plugins only at construction, so a plugin
    // that resolved after the chart was first built has to force a rebuild.
    // isPluginEnabled() reflects what the live instance actually registered.
    await waitUntil(
      () => (labelled as any).chart?.isPluginEnabled?.('datalabels') === true,
      'data-labels plugin never attached to the live chart',
      { timeout: 5000 },
    );
    expect((plain as any).chart.isPluginEnabled('datalabels')).to.equal(false);

    // Force a redraw of the plain chart — a globally-registered datalabels would
    // throw here in its beforeUpdate hook. Per-instance registration keeps it safe.
    plain.datasets = [{ label: 'Cost', data: [6, 9] }];
    await plain.updateComplete;
    // Boolean projection, not `.to.exist` on the live instance -- see the primitive-projection
    // note above.
    expect((plain as any).chart != null).to.be.true;
  });

  it('attaches the data-labels plugin to the live chart when turned on after first render', async () => {
    // Turn-on-after-connect: the chart is built plain, then data-labels flips on.
    // The plugin resolves after construction, so applyDataLabelsPlugin() must
    // rebuild the chart for it to attach (chart.update() can't add a plugin).
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, 'chart never initialized', { timeout: 5000 });
    expect((el as any).chart.isPluginEnabled('datalabels')).to.equal(false);

    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    await el.updateComplete;
    await waitUntil(
      () => (el as any).chart?.isPluginEnabled?.('datalabels') === true,
      'data-labels plugin never attached after turn-on',
      { timeout: 5000 },
    );
  });
});

describe('per-series stack groups and per-axis stacking', () => {
  it('leaves stacking unchanged across x/y/y2 when stackedAxes is left unset (legacy `stacked` alone)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'line';
    el.stacked = true;
    el.labels = ['A'];
    el.datasets = [
      { label: 'primary', data: [1] },
      { label: 'secondary', data: [2], axis: 'y2' },
    ];
    const config = (el as any).buildConfig();
    expect(config.options.scales.x.stacked).to.equal(true);
    expect(config.options.scales.y.stacked).to.equal(true);
    expect(config.options.scales.y2.stacked).to.equal(true);
  });

  it('lets stackedAxes keep a secondary-axis overlay unstacked while the primary axis stays stacked', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'line';
    el.stacked = true;
    el.stackedAxes = { y2: false };
    el.labels = ['A', 'B'];
    el.datasets = [
      { label: 'primary bars', data: [1, 2] },
      { label: 'overlay line', data: [3, 4], axis: 'y2' },
    ];
    const config = (el as any).buildConfig();
    expect(config.options.scales.x.stacked, 'x mirrors the primary y resolution').to.equal(true);
    expect(config.options.scales.y.stacked).to.equal(true);
    expect(config.options.scales.y2.stacked).to.equal(false);
  });

  it('lets stackedAxes turn stacking on for one axis while chart-wide `stacked` stays false', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stackedAxes = { y: true };
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'x', data: [1, 2] }];
    const config = (el as any).buildConfig();
    expect(config.options.scales.x.stacked).to.equal(true);
    expect(config.options.scales.y.stacked).to.equal(true);
  });

  it('carries a series\' `stack` group id onto its Chart.js dataset, omitting the key when unset', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.labels = ['A'];
    el.datasets = [
      { label: 'a', data: [1], stack: 'group-a' },
      { label: 'b', data: [2] },
    ];
    const config = (el as any).buildConfig();
    expect(config.data.datasets[0].stack).to.equal('group-a');
    expect('stack' in config.data.datasets[1]).to.equal(false);
  });

  it('computes independent per-category totals for two stack groups sharing one axis', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'a1', data: [1, 2], stack: 'a' },
      { label: 'a2', data: [10, 20], stack: 'a' },
      { label: 'b1', data: [100, 200], stack: 'b' },
    ];
    expect((el as any).computeStackTotals('y', 'a')).to.deep.equal([11, 22]);
    expect((el as any).computeStackTotals('y', 'b')).to.deep.equal([100, 200]);
  });

  it('keeps an omitted computeStackTotals group argument scoped to ungrouped series, unchanged from before `stack` existed', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'ungrouped-1', data: [5] },
      { label: 'ungrouped-2', data: [7] },
      { label: 'grouped', data: [1000], stack: 'other' },
    ];
    expect((el as any).computeStackTotals('y')).to.deep.equal([12]);
  });

  it('draws a canvas stack total above only the topmost dataset of each stack group', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.stackTotals = true;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'a1', data: [1], stack: 'a' },
      { label: 'a2', data: [2], stack: 'a' },
      { label: 'b1', data: [10], stack: 'b' },
    ];
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 0, dataIndex: 0 })).to.equal(false);
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(true);
    expect(datalabels.display({ datasetIndex: 2, dataIndex: 0 })).to.equal(true);
    expect(datalabels.formatter(3, { datasetIndex: 1, dataIndex: 0 })).to.equal('3');
    expect(datalabels.formatter(10, { datasetIndex: 2, dataIndex: 0 })).to.equal('10');
  });

  it('never draws a stack total for a series on an axis stackedAxes leaves unstacked', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'line';
    el.stacked = true;
    el.stackTotals = true;
    el.stackedAxes = { y2: false };
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'primary', data: [1] },
      { label: 'overlay', data: [99], axis: 'y2' },
    ];
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(false);
  });
});

describe('tooltip title/footer formatters', () => {
  it('adds no tooltip callbacks object at all when nothing opts in (matches pre-feature behavior)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    const tooltipOptions = (el as any).buildConfig().options.plugins.tooltip;
    expect('callbacks' in tooltipOptions).to.equal(false);
  });

  it('leaves the label callback out when only tooltipTitleFormatter is set (no formatter/valueFormatter)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.tooltipTitleFormatter = () => 'Title';
    const callbacks = (el as any).buildConfig().options.plugins.tooltip.callbacks;
    expect(callbacks.label).to.equal(undefined);
    expect(callbacks.title).to.be.a('function');
    expect(callbacks.footer).to.equal(undefined);
  });

  it('runs tooltipTitleFormatter once per tooltip against every hovered item', () => {
    const seenLengths: number[] = [];
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Revenue', data: [10] },
      { label: 'Cost', data: [4] },
    ];
    el.tooltipTitleFormatter = (items) => {
      seenLengths.push(items.length);
      return items.map((item) => item.seriesLabel).join(' & ');
    };
    const config = (el as any).buildConfig();
    const items = [
      { datasetIndex: 0, dataIndex: 0, parsed: { y: 10 }, raw: { y: 10 }, dataset: { label: 'Revenue' } },
      { datasetIndex: 1, dataIndex: 0, parsed: { y: 4 }, raw: { y: 4 }, dataset: { label: 'Cost' } },
    ];
    const title = config.options.plugins.tooltip.callbacks.title(items);
    expect(title).to.equal('Revenue & Cost');
    expect(seenLengths).to.deep.equal([2]);
  });

  it('runs tooltipFooterFormatter against every hovered item, e.g. a category total', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Revenue', data: [10] },
      { label: 'Cost', data: [4] },
    ];
    el.tooltipFooterFormatter = (items) =>
      `Total: ${items.reduce((sum, item) => sum + item.value, 0)}`;
    const config = (el as any).buildConfig();
    const items = [
      { datasetIndex: 0, dataIndex: 0, parsed: { y: 10 }, raw: { y: 10 }, dataset: { label: 'Revenue' } },
      { datasetIndex: 1, dataIndex: 0, parsed: { y: 4 }, raw: { y: 4 }, dataset: { label: 'Cost' } },
    ];
    const footer = config.options.plugins.tooltip.callbacks.footer(items);
    expect(footer).to.equal('Total: 14');
  });

  it('never calls tooltipFooterFormatter when no hovered item resolves a numeric value', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    let calls = 0;
    el.tooltipFooterFormatter = () => {
      calls += 1;
      return 'unreachable';
    };
    const config = (el as any).buildConfig();
    const footer = config.options.plugins.tooltip.callbacks.footer([
      { datasetIndex: 0, dataIndex: 0, parsed: {}, raw: {}, dataset: { label: 'Revenue' } },
    ]);
    expect(calls).to.equal(0);
    expect(footer).to.equal(undefined);
  });
});

describe('effective chart contract', () => {
  it('uses explicit config.data for mutation, export, naming, summary, and the fallback table', async () => {
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Simplified'];
    el.datasets = [{ label: 'Simplified series', data: [1] }];
    el.config = {
      data: {
        labels: ['Configured A'] as never,
        datasets: [{ label: 'Configured series', data: [42] }] as never,
      },
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const description = el.shadowRoot!.querySelector('[part="description"]')!;
    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect(canvas.getAttribute('aria-label')).to.contain('Configured series');
    expect(canvas.getAttribute('aria-label')).to.not.contain('Simplified series');
    expect(description.textContent).to.contain('Configured series');
    expect(description.textContent).to.not.contain('Simplified series');
    expect(table.textContent).to.contain('Configured A');
    expect(table.textContent).to.contain('Configured series');
    expect(table.textContent).to.contain('42');
    expect(el.exportData('csv')).to.equal('label,Configured series\r\nConfigured A,42');

    el.appendData('Configured B', [84]);
    await el.updateComplete;

    expect((el as any).chart.data.labels).to.deep.equal(['Configured A', 'Configured B']);
    expect((el as any).chart.data.datasets[0].data).to.deep.equal([42, 84]);
    expect(el.exportData('csv')).to.equal(
      'label,Configured series\r\nConfigured A,42\r\nConfigured B,84',
    );

    let detail: unknown;
    el.addEventListener('lr-point-activate', (event) => {
      detail = (event as CustomEvent).detail;
    }, { once: true });
    await focusByKeyboard(canvas);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(detail).to.deep.equal({
      datasetIndex: 0,
      index: 0,
      label: 'Configured A',
      value: 42,
    });
  });

  it('mutates only the explicitly overridden config.data member and preserves generated styling', async () => {
    const el = (await fixture(html`
      <lr-chart style="--series-color: rgb(12, 34, 56)"></lr-chart>
    `)) as LyraChart;
    el.labels = ['Simplified A'];
    el.datasets = [{ label: 'Revenue', data: [1], color: 'var(--series-color)' }];
    el.config = { data: { labels: ['Configured A'] as never } };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    el.appendData('Configured B', [2]);
    await el.updateComplete;
    const dataConfig = (el.config as any).data;
    const rendered = (el as any).buildConfig().data.datasets[0];
    expect(dataConfig.labels).to.deep.equal(['Configured A', 'Configured B']);
    expect(dataConfig.datasets).to.equal(undefined);
    expect(el.datasets[0]!.data).to.deep.equal([1, 2]);
    expect(rendered.borderColor).to.equal('rgb(12, 34, 56)');
  });

  it('retains typed x/y/r/per-point labels through render, export, events, keyboard, and table semantics', async () => {
    const points: NonNullable<LyraChartSeries['points']> = [
      { x: 10, y: 20, r: 7, label: 'North cluster' },
      { x: 30, y: 40, r: 9, label: 'South cluster' },
    ];
    const el = (await fixture(html`<lr-chart type="bubble" with-data-table></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Clusters', points }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect((el as any).buildConfig().data.datasets[0].data).to.deep.equal(points);
    expect(el.exportData('csv')).to.equal([
      'label,Clusters x,Clusters y,Clusters r,Clusters label',
      'North cluster,10,20,7,North cluster',
      'South cluster,30,40,9,South cluster',
    ].join('\r\n'));

    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    const tableText = table.textContent!;
    expect([...table.querySelectorAll('tbody button')].map((button) => button.textContent?.trim()))
      .to.deep.equal([
        'North cluster: x 10, y 20, radius 7',
        'South cluster: x 30, y 40, radius 9',
      ]);
    expect(tableText).to.contain('North cluster');
    expect(tableText).to.contain('10');
    expect(tableText).to.contain('20');
    expect(tableText).to.contain('7');
    const descriptionText = el.shadowRoot!.querySelector('[part="description"]')!.textContent!;
    expect(descriptionText).to.contain('North cluster');
    expect(descriptionText).to.contain('10');
    expect(descriptionText).to.contain('20');
    expect(descriptionText).to.contain('7');

    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    const datumMirror = el.shadowRoot!.querySelector('.sr-only[aria-hidden="true"]')!;
    expect(datumMirror.textContent).to.contain('North cluster');
    expect(datumMirror.textContent).to.contain('10');
    expect(datumMirror.textContent).to.contain('20');
    expect(datumMirror.textContent).to.contain('7');
    expect(announcementTexts().at(-1)).to.contain('North cluster');

    let keyboardDetail: unknown;
    el.addEventListener('lr-point-activate', (event) => {
      keyboardDetail = (event as CustomEvent).detail;
    }, { once: true });
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(keyboardDetail).to.deep.equal({
      datasetIndex: 0,
      index: 0,
      label: 'North cluster',
      value: points[0],
    });

    const chart = (el as any).chart;
    const original = chart.getElementsAtEventForMode;
    chart.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 1 }];
    try {
      let detail: unknown;
      el.addEventListener('lr-point-activate', (event) => {
        detail = (event as CustomEvent).detail;
      }, { once: true });
      (el as any).buildConfig().options.onClick({} as never, [], chart);
      expect(detail).to.deep.equal({
        datasetIndex: 0,
        index: 1,
        label: 'South cluster',
        value: points[1],
      });
    } finally {
      chart.getElementsAtEventForMode = original;
    }
  });

  for (const localizedPointCase of [
    {
      name: 'scatter',
      type: 'scatter' as const,
      point: { x: 10, y: 20, label: 'Caller x=/y= label' },
      expected: 'CALLER[Caller x=/y= label] => Y=20 before X=10',
    },
    {
      name: 'bubble',
      type: 'bubble' as const,
      point: { x: 30, y: 40, r: 9, label: 'Caller (r=9) label' },
      expected: 'CALLER[Caller (r=9) label] => R=9; Y=40; X=30',
    },
  ]) {
    it(`localizes the whole ${localizedPointCase.name} point message across description, visible table, keyboard mirror, and announcement`, async () => {
      const el = (await fixture(html`
        <lr-chart type=${localizedPointCase.type} with-data-table></lr-chart>
      `)) as LyraChart;
      el.datasets = [{ label: 'Points', points: [localizedPointCase.point] }];
      (el as unknown as { strings: Record<string, string> }).strings = {
        chartPointCoordinates: 'Y={y} before X={x}',
        chartBubblePointCoordinates: 'R={radius}; Y={y}; X={x}',
        chartLabeledPoint: 'CALLER[{label}] => {coordinates}',
      };
      await el.updateComplete;
      await waitUntil(() => (el as any).chart != null);

      const description = el.shadowRoot!.querySelector('[part="description"]')!;
      const tableButton = el.shadowRoot!.querySelector('[part="data-table"] tbody button')!;
      expect(description.textContent).to.contain(localizedPointCase.expected);
      expect(tableButton.textContent?.trim()).to.equal(localizedPointCase.expected);

      const canvas = el.shadowRoot!.querySelector('canvas')!;
      await focusByKeyboard(canvas);
      await el.updateComplete;
      const keyboardMirror = el.shadowRoot!.querySelector('.sr-only[aria-hidden="true"]')!;
      expect(keyboardMirror.textContent).to.contain(localizedPointCase.expected);
      expect(announcementTexts().at(-1)).to.contain(localizedPointCase.expected);
    });
  }

  it('uses interactive application semantics for its keyboard-navigable canvas', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('role')).to.equal('application');
    expect(canvas.getAttribute('aria-roledescription')).to.equal('Chart');
  });

  it('keeps a visible fallback table and a long wrapping legend in normal document flow', async () => {
    const wrapper = await fixture(html`
      <div style="inline-size: 256px">
        <lr-chart with-data-table></lr-chart>
        <div id="after">After chart</div>
      </div>
    `);
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{
      label: 'A deliberately long translated revenue series label that must remain visible',
      data: [1],
    }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    await aTimeout(0);

    const table = el.shadowRoot!.querySelector('[part="data-table"] table') as HTMLTableElement;
    const legendItem = el.shadowRoot!.querySelector('[part~="legend-item"]') as HTMLElement;
    const after = wrapper.querySelector('#after') as HTMLElement;
    expect((legendItem) != null).to.equal(true);
    expect(legendItem.textContent).to.contain('must remain visible');
    expect(legendItem.getBoundingClientRect().right).to.be.at.most(
      el.getBoundingClientRect().right + 0.5,
    );
    expect(table.getBoundingClientRect().bottom).to.be.at.most(
      el.getBoundingClientRect().bottom + 0.5,
    );
    expect(after.getBoundingClientRect().top).to.be.at.least(
      el.getBoundingClientRect().bottom - 0.5,
    );
    expect((el as any).buildConfig().options.plugins.legend.display).to.equal(false);

    legendItem.click();
    await el.updateComplete;
    expect((el as any).chart.isDatasetVisible(0)).to.equal(false);
    expect(legendItem.getAttribute('aria-pressed')).to.equal('false');
  });

  it('scrolls a wide visible data table horizontally instead of crushing column headers vertically', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-chart type="line" with-data-table without-animation></lr-chart>
      </div>
    `);
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.labels = ['Q1', 'Q2', 'Q3'];
    el.datasets = Array.from({ length: 8 }, (_, index) => ({
      label: `Series ${index + 1}`,
      data: [index + 1, 9 - index, index + 2],
    }));
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    await aTimeout(0);

    const container = el.shadowRoot!.querySelector<HTMLElement>('[part="data-table"]')!;
    const headers = [...container.querySelectorAll<HTMLTableCellElement>('thead th')];
    const rowHeaders = [...container.querySelectorAll<HTMLTableCellElement>('tbody th')];
    expect(el.getBoundingClientRect().width, 'host never overflows 320px').to.be.at.most(320.5);
    expect(el.scrollWidth, 'host itself never overflows horizontally').to.be.at.most(320.5);
    expect(container.getBoundingClientRect().width).to.be.at.most(320.5);
    expect(container.scrollWidth, 'wide table scrolls horizontally inside [part=data-table]').to.be.greaterThan(
      container.clientWidth,
    );
    const categoryHeader = headers[0]!;
    expect(categoryHeader.getBoundingClientRect().width, 'Category stays readable horizontally').to.be.at.least(45);
    expect(categoryHeader.getBoundingClientRect().height, 'Category does not crush letter-by-letter').to.be.below(48);
    for (const rowHeader of rowHeaders) {
      expect(rowHeader.getBoundingClientRect().height, `${rowHeader.textContent} stays on one line`).to.be.below(48);
    }
  });

  it('re-resolves a public series color for the DOM legend on theme refresh', async () => {
    const el = (await fixture(html`
      <lr-chart style="--series-color: rgb(10, 20, 30)"></lr-chart>
    `)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1], color: 'var(--series-color)' }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    let swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(swatch.style.backgroundColor).to.equal('rgb(10, 20, 30)');

    el.style.setProperty('--series-color', 'rgb(40, 50, 60)');
    el.refreshTheme();
    await el.updateComplete;
    swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(swatch.style.backgroundColor).to.equal('rgb(40, 50, 60)');
  });

  it('wraps long reset-zoom and error text without widening its allocation', async () => {
    const el = (await fixture(html`<lr-chart zoomable style="inline-size: 180px"></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1] }];
    el.strings = {
      resetZoom: 'A deliberately long translated reset zoom action that must wrap safely',
      chartMissingLibrary: 'A deliberately long translated dependency error that must wrap safely',
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    (el as any).zoomed = true;
    await el.updateComplete;
    const reset = el.shadowRoot!.querySelector('[part="reset-zoom-button"]') as HTMLElement;
    expect(getComputedStyle(reset).overflowWrap).to.equal('anywhere');
    expect(reset.getBoundingClientRect().right).to.be.at.most(el.getBoundingClientRect().right + 0.5);

    (el as any).loading = false;
    (el as any).loadFailed = true;
    await el.updateComplete;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(getComputedStyle(error).overflowWrap).to.equal('anywhere');
    expect(error.scrollWidth).to.be.at.most(error.clientWidth);
  });

  it('does not redraw for an out-of-band theme refresh while off-screen', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const chart = (el as any).chart;
    const data = chart.data;

    (el as any).visible = false;
    el.refreshTheme();

    expect(chart.data).to.equal(data);
  });

  it('coalesces resize work and keeps the resize callback visibility-gated', async () => {
    const OriginalResizeObserver = window.ResizeObserver;
    let componentCallback: ResizeObserverCallback | undefined;
    class CapturingResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        componentCallback ??= callback;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
      CapturingResizeObserver as unknown as typeof ResizeObserver;
    try {
      const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
      el.datasets = [{ label: 'Revenue', data: [1] }];
      await el.updateComplete;
      await waitUntil(() => (el as any).chart != null);
      const chart = (el as any).chart;
      await nextFrame();
      const data = chart.data;
      const originalUpdate = chart.update.bind(chart);
      let updateCount = 0;
      chart.update = (...args: unknown[]) => {
        updateCount++;
        return originalUpdate(...args);
      };

      (el as any).visible = false;
      componentCallback!(
        [{ contentRect: { width: 320 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      // wait-reason: asserting a hidden chart does NOT redraw on resize (a frame-deferred redraw would land within the margin)
      await aTimeout(20);
      expect(chart.data).to.equal(data);
      expect(updateCount).to.equal(0);

      // Make the next observed width change the responsive legend position. The resize frame and
      // the resulting reactive state update must still share one Chart.js redraw.
      (el as any).autoLegendPosition = 'right';
      await el.updateComplete;
      el.style.inlineSize = '321px';
      await aTimeout(0);
      updateCount = 0;
      (el as any).visible = true;
      componentCallback!(
        [{ contentRect: { width: 321 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      componentCallback!(
        [{ contentRect: { width: 322 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      await waitUntil(() => updateCount >= 1, 'the coalesced redraw never happened');
      await nextFrame();
      expect(chart.data).to.not.equal(data);
      expect(updateCount).to.equal(1);
    } finally {
      (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
        OriginalResizeObserver;
    }
  });
});

// -- appendData against an explicitly supplied config.data -------------------
// The generated-members path is covered above; these drive the branch where the consumer owns
// `config.data`, so the append has to write back to that same source instead of labels/datasets.

describe('appendData with an explicit config.data', () => {
  const ready = async (el: LyraChart): Promise<void> => {
    await waitUntil(() => (el as unknown as { chart?: unknown }).chart != null, 'chart.js never initialized', {
      timeout: 5000,
    });
  };

  it('appends into explicit config labels and datasets, leaving generated members alone', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = {
      data: {
        labels: ['Jan'],
        datasets: [{ label: 'Revenue', data: [1] }],
      },
    };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[]; datasets: { data: unknown[] }[] };
    expect(data.labels).to.deep.equal(['Jan', 'Feb']);
    expect(data.datasets[0]!.data).to.deep.equal([1, 2]);
    expect(el.labels, 'generated labels stay untouched when config owns them').to.deep.equal([]);
  });

  it('honours maxPoints by keeping only the newest categories', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = { data: { labels: ['Jan', 'Feb'], datasets: [{ label: 'R', data: [1, 2] }] } };
    await ready(el);
    el.appendData('Mar', [3], 2);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[]; datasets: { data: unknown[] }[] };
    expect(data.labels).to.deep.equal(['Feb', 'Mar']);
    expect(data.datasets[0]!.data).to.deep.equal([2, 3]);
  });

  it('substitutes null for a series with no supplied value', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = {
      data: {
        labels: ['Jan'],
        datasets: [{ label: 'A', data: [1] }, { label: 'B', data: [5] }],
      },
    };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    const data = el.config!['data'] as { datasets: { data: unknown[] }[] };
    expect(data.datasets[1]!.data).to.deep.equal([5, null]);
  });

  it('leaves point-based scatter series unchanged', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const points = [{ x: 1, y: 2 }];
    el.type = 'scatter';
    el.config = { data: { labels: ['Jan'], datasets: [{ label: 'Points', data: points }] } };
    await ready(el);
    el.appendData('Feb', [3]);
    await el.updateComplete;
    const data = el.config!['data'] as { datasets: { data: unknown[] }[] };
    expect(data.datasets[0]!.data, 'x/y coordinates need a richer host contract, so they are skipped')
      .to.deep.equal(points);
  });

  it('updates only the explicit member when config supplies labels but not datasets', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Generated', data: [1] }];
    el.config = { data: { labels: ['Jan'] } };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[] };
    expect(data.labels).to.deep.equal(['Jan', 'Feb']);
    expect(el.datasets[0]!.data, 'the generated dataset still receives the point').to.deep.equal([1, 2]);
  });

  it('ignores a non-finite maxPoints instead of dropping every category', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = { data: { labels: ['Jan'], datasets: [{ label: 'R', data: [1] }] } };
    await ready(el);
    el.appendData('Feb', [2], Number.NaN);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[] };
    expect(data.labels).to.deep.equal(['Jan', 'Feb']);
  });

  it('tolerates a config whose data member is not an object at all', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['Jan'];
    el.datasets = [{ label: 'R', data: [1] }];
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['Jan', 'Feb']);
    expect(el.datasets[0]!.data).to.deep.equal([1, 2]);
  });

  it('renders an array config label as the exact semantic row header', async () => {
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.config = { data: { labels: [['Q1', '2026']], datasets: [{ label: 'R', data: [1] }] } };
    await ready(el);
    const rowHeader = el.shadowRoot!.querySelector<HTMLTableCellElement>(
      '[part="data-table"] tbody th[scope="row"]',
    );
    expect(rowHeader?.textContent?.trim()).to.equal('Q1 2026');
  });

  it('treats a non-plain-object explicit config.data as empty when computing what to append', () => {
    // Deliberately never connected/rendered: a non-object `config.data` would also break
    // Chart.js's own render pipeline (a wildly invalid `config` passthrough), which is not what
    // this test is about -- it targets appendData()'s own `isPlainObject(effectiveConfig?.data)`
    // fallback in isolation, at the data-model level.
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Jan'];
    el.datasets = [{ label: 'Generated', data: [1] }];
    // `config` has an own `data` key (hasExplicitConfigData() is true) but that key is not a plain
    // object -- appendData() must treat it as absent instead of throwing on property access.
    el.config = { data: 'not-an-object' as never };
    el.appendData('Feb', [2]);
    expect(el.labels).to.deep.equal(['Jan', 'Feb']);
    expect(el.datasets[0]!.data).to.deep.equal([1, 2]);
    expect(el.config!['data']).to.equal('not-an-object');
  });

  it('updates only the explicit member when config supplies datasets but not labels', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['Generated-Jan'];
    el.config = { data: { datasets: [{ label: 'R', data: [1] }] } };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    expect(el.labels, 'generated labels still receive the append').to.deep.equal([
      'Generated-Jan',
      'Feb',
    ]);
    const data = el.config!['data'] as { datasets: { data: unknown[] }[] };
    expect(data.datasets[0]!.data).to.deep.equal([1, 2]);
  });

  it('leaves a point-based generated series untouched when only config labels are explicit', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const points = [{ x: 1, y: 2 }];
    el.datasets = [{ label: 'Points', points }];
    el.config = { data: { labels: ['Jan'] } };
    await ready(el);
    el.appendData('Feb', [99]);
    await el.updateComplete;
    expect(el.datasets[0]!.points).to.equal(points);
  });
});

describe('coverage: dataset label/value fallbacks and CSV export edge branches', () => {
  it('falls back to a numbered "Point N" label for a dataset with no label at all', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ data: [1] }] as unknown as LyraChartSeries[];
    const csv = el.exportData('csv');
    expect(csv.split('\r\n')[0]).to.equal('label,Point 1');
  });

  it('treats a non-array dataset.data as no data instead of throwing (malformed config.data dataset)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = { data: { labels: ['Jan'], datasets: [{ label: 'Weird', data: 'oops' as never }] } };
    const csv = el.exportData('csv');
    const rows = csv.split('\r\n');
    expect(rows[0]).to.equal('label,Weird');
    expect(rows[1]).to.equal('Jan,');
  });

  it('effectiveData() falls back to empty arrays for non-array config.data members and filters non-plain-object dataset entries', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.config = { data: { labels: 'nope' as never, datasets: 'nope' as never } };
    let effective = (el as any).effectiveData();
    expect(effective.labels).to.deep.equal([]);
    expect(effective.datasets).to.deep.equal([]);

    el.config = { data: { datasets: ['not-an-object', { label: 'ok', data: [1] }] as never } };
    effective = (el as any).effectiveData();
    expect(effective.datasets).to.deep.equal([{ label: 'ok', data: [1] }]);
  });

  it('exports blank point cells for a missing row and falls back to a first-point label when the category label is absent', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      {
        label: 'Points',
        points: [
          { x: 0, y: 1, r: 5, label: 'First' },
          { x: 1, y: 2, label: 'Second' },
        ],
      },
      { label: 'Plain', data: [10, 20, 30] },
    ];
    const csv = el.exportData('csv');
    const rows = csv.split('\r\n');
    expect(rows[0]).to.equal('label,Points x,Points y,Points r,Points label,Plain');
    expect(rows[1]).to.equal('Q1,0,1,5,First,10');
    expect(rows[2]).to.equal('Second,1,2,,Second,20');
    expect(rows[3]).to.equal(',,,,,30');
  });
});

describe('coverage: config-slot JSON passthrough (onConfigSlotChange)', () => {
  it('reads a Chart.js config from a slotted <script type="application/json"> child, skipping non-matching slotted content', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const decoy = document.createElement('div');
    const wrongType = document.createElement('script');
    wrongType.type = 'text/plain';
    wrongType.textContent = JSON.stringify({ type: 'wrong' });
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = JSON.stringify({ type: 'radar' });
    el.append(decoy, wrongType, script);
    await el.updateComplete;

    const slot = el.shadowRoot!.querySelector('slot.config-slot') as HTMLSlotElement;
    (el as any).onConfigSlotChange({ currentTarget: slot });
    expect((el as any).slottedConfig).to.deep.equal({ type: 'radar' });
    expect((el as any).effectiveConfig()).to.deep.equal({ type: 'radar' });
  });

  it('ignores a slotted JSON script with invalid JSON instead of throwing', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = '{ not valid json';
    el.appendChild(script);
    await el.updateComplete;

    const slot = el.shadowRoot!.querySelector('slot.config-slot') as HTMLSlotElement;
    expect(() => (el as any).onConfigSlotChange({ currentTarget: slot })).to.not.throw();
    expect((el as any).slottedConfig).to.equal(undefined);
  });

  it('ignores a slotted JSON script whose parsed value is not a plain object', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = '[1, 2, 3]';
    el.appendChild(script);
    await el.updateComplete;

    const slot = el.shadowRoot!.querySelector('slot.config-slot') as HTMLSlotElement;
    (el as any).onConfigSlotChange({ currentTarget: slot });
    expect((el as any).slottedConfig).to.equal(undefined);
  });
});

describe('collecting an already-slotted config script without relying on the initial slotchange', () => {
  it('reads the slotted config and lets effectiveConfig() see it when every real slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow every such event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`onConfigSlotChange`) ever sees it.
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = JSON.stringify({ type: 'radar' });
    const el = document.createElement('lr-chart') as LyraChart;
    el.append(script);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      // Let the browser deliver the initial assignment so the listener proves it intercepted it.
      await waitUntil(() => intercepted > 0, 'the initial slotchange never fired');
      await nextFrame();
      expect(
        intercepted,
        "a real browser does fire a slot's initial slotchange -- this test suppresses every occurrence to reproduce happy-dom, which never fires any of them"
      ).to.be.greaterThan(0);
      expect(
        (el as any).slottedConfig,
        "firstUpdated() collected the already-slotted config, with no slotchange ever reaching the component's own listener"
      ).to.deep.equal({ type: 'radar' });
      expect((el as any).effectiveConfig()).to.deep.equal({ type: 'radar' });
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection produces the same effectiveConfig()', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once (or timing let `firstUpdated()` win a race that never actually repeats).
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = JSON.stringify({ type: 'radar' });
    const el = document.createElement('lr-chart') as LyraChart;
    el.append(script);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      await nextFrame();
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      expect((el as any).slottedConfig).to.deep.equal({ type: 'radar' });
      expect((el as any).effectiveConfig()).to.deep.equal({ type: 'radar' });
    } finally {
      el.remove();
    }
  });
});

describe('coverage: resize/animation-frame and lifecycle defensive branches', () => {
  it('resolves resize width defensively (no entries) and gates its animation-frame draw on owner-window/connection state', async () => {
    const OriginalResizeObserver = window.ResizeObserver;
    const originalRAF = window.requestAnimationFrame;
    // Chart.js itself also constructs a `ResizeObserver` (for its own canvas auto-resize) once
    // the chart instance is built -- keep only the FIRST callback registered, which is this
    // element's own `connectedCallback()` observer (registered synchronously on connect, before
    // the chart.js peer even finishes loading), so a later Chart.js registration cannot
    // overwrite the reference under test.
    let captured: ResizeObserverCallback | undefined;
    const rafCallbacks: FrameRequestCallback[] = [];
    class CapturingResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        if (captured === undefined) captured = cb;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
      CapturingResizeObserver as unknown as typeof ResizeObserver;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    }) as typeof requestAnimationFrame;
    try {
      const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
      el.labels = ['A'];
      el.datasets = [{ label: 'x', data: [1] }];
      await el.updateComplete;
      expect(captured).to.exist;

      // No entries at all -- entries[0] is undefined, so width must fall back to
      // getBoundingClientRect().width instead of throwing. The first-ever call always proceeds
      // past the "no significant change" gate (`lastObservedInlineSize` starts `undefined`), so
      // this schedules one frame; fire it immediately so `resizeDrawFrame` is clear again before
      // the next scenario.
      expect(() => captured!([], {} as ResizeObserver)).to.not.throw();
      expect(rafCallbacks).to.have.length(1);
      rafCallbacks[0]!(0);

      // A real width change with no owner window -- the animation-frame branch must bail
      // before ever scheduling a frame (the callback count stays unchanged).
      Object.defineProperty(el, 'ownerWindow', { get: () => undefined, configurable: true });
      captured!([{ contentRect: { width: 999 } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
      expect(rafCallbacks).to.have.length(1);
      delete (el as unknown as Record<string, unknown>)['ownerWindow'];

      // A real width change with an owner window schedules a new frame...
      captured!([{ contentRect: { width: 1234 } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
      expect(rafCallbacks).to.have.length(2);
      // ...but if the element disconnects before that frame fires, the callback must no-op
      // rather than drawing against a now-detached canvas.
      el.remove();
      expect(() => rafCallbacks[1]!(0)).to.not.throw();
    } finally {
      (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
        OriginalResizeObserver;
      window.requestAnimationFrame = originalRAF;
    }
  });

  it('retains each lazily acquired announcement channel across repeated access in the current owner document', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const controller = (el as unknown as { announcements: AnnouncementSinkController }).announcements;
    const polite = controller.current('polite');
    const assertive = controller.current('assertive');
    expect(polite !== undefined).to.equal(true);
    expect(assertive !== undefined).to.equal(true);
    expect(controller.current('polite') === polite).to.equal(true);
    expect(controller.current('assertive') === assertive).to.equal(true);
  });

  it('skips the queued zoom-plugin redraw if the element disconnects after the load starts but before it resolves', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'line';
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'x', data: [1, 2] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    el.zoomable = true;
    await el.updateComplete; // updated() observes changed.has('zoomable') and starts the on-demand load
    el.remove(); // disconnect before loadChartJsWithZoom() resolves
    await loadChartJsWithZoomResult();
    await aTimeout(0);

    // Boolean projection, not `.to.be.undefined` on the live instance -- see the
    // primitive-projection note above.
    expect((el as any).chart == null).to.be.true;
  });

  it('does not attach a stale data-labels plugin if the element disconnects after the load starts but before it resolves', async () => {
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['Jan'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    await el.updateComplete; // updated() starts loadChartJsWithDataLabels().then(...)
    el.remove();
    await loadChartJsWithDataLabelsResult();
    await aTimeout(0);

    // Boolean projection, not `.to.be.undefined` on the live instance -- see the
    // primitive-projection note above.
    expect((el as any).chart == null).to.be.true;
  });

  it('does not build a chart from a connect-time data-labels load if the element disconnects before it resolves', async () => {
    // Mirrors "does not construct a Chart.js instance if disconnected before the lazy chart.js
    // import settles" but with `data-labels` set from the start, so `connectedCallback()`'s own
    // (distinct from `updated()`'s) data-labels load guard is the one under test.
    const el = document.createElement('lr-chart') as LyraChart;
    el.setAttribute('data-labels', '');
    el.labels = ['Jan'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    document.body.appendChild(el);
    el.remove();
    await Promise.all([loadChartJs(), loadChartJsWithDataLabelsResult()]);
    await aTimeout(0);
    // Boolean projection, not `.to.be.undefined` on the live instance -- see the
    // primitive-projection note above.
    expect((el as any).chart == null).to.be.true;
  });
});

describe('coverage: color resolution and forced-colors defensive fallbacks', () => {
  it('treats a throwing matchMedia as forced-colors inactive instead of throwing', async () => {
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const originalMatchMedia = window.matchMedia;
    // Only the forced-colors query throws -- an unrelated call site (prefersReducedMotion(), which
    // has no such guard) must keep working normally so this test isolates forcedColorsActive()'s
    // own try/catch instead of tripping over a second, unrelated matchMedia consumer.
    window.matchMedia = ((query: string) => {
      if (query === '(forced-colors: active)') throw new Error('boom');
      return {
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      };
    }) as unknown as typeof window.matchMedia;
    try {
      expect(() => (el as any).buildConfig()).to.not.throw();
      const ds = (el as any).buildConfig().data.datasets[0];
      expect(ds.borderDash).to.equal(undefined);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('applies translucent area fill across every color in an array-valued line series color', async () => {
    const el = (await fixture(html`<lr-chart type="line" area></lr-chart>`)) as LyraChart;
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'x', data: [1, 2], color: ['rgb(10, 20, 30)', 'rgb(40, 50, 60)'] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const ds = (el as any).buildConfig().data.datasets[0];
    expect(ds.backgroundColor).to.be.an('array').with.lengthOf(2);
    expect(ds.backgroundColor[0]).to.not.equal('rgb(10, 20, 30)');
    expect(ds.backgroundColor[1]).to.not.equal('rgb(40, 50, 60)');
  });

  it('applies a forced-colors pattern per array entry and to a single resolved background color', async () => {
    const pair = await fixture<HTMLElement>(html`<div style="display:flex;width:640px;max-width:100%;height:240px">
      <lr-chart type="line" area style="width:50%;height:240px"></lr-chart>
      <lr-chart type="bar" style="width:50%;height:240px"></lr-chart>
    </div>`);
    const el = pair.querySelector<LyraChart>('lr-chart[area]')!;
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'array', data: [1, 2], color: ['rgb(10, 20, 30)', 'rgb(40, 50, 60)'] }];
    const bar = pair.querySelector<LyraChart>('lr-chart[type="bar"]')!;
    bar.labels = ['A'];
    bar.datasets = [{ label: 'single', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    await bar.updateComplete;
    await waitUntil(() => (bar as any).chart != null);

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) =>
      mediaQueryList(query, query === '(forced-colors: active)');
    try {
      const arrayDs = (el as any).buildConfig().data.datasets[0];
      expect(Array.isArray(arrayDs.backgroundColor)).to.be.true;
      arrayDs.backgroundColor.forEach((entry: unknown) => expect(typeof entry).to.not.equal('string'));

      const singleDs = (bar as any).buildConfig().data.datasets[0];
      expect(typeof singleDs.backgroundColor).to.not.equal('string');
      expect(singleDs.borderDash).to.deep.equal([]);
      expect(singleDs.pointStyle).to.equal('circle');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('forcedColorPattern() returns the plain background when there is no owner window, no 2d context, or createPattern yields null', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;

    Object.defineProperty(el, 'ownerWindow', { get: () => undefined, configurable: true });
    expect((el as any).forcedColorPattern(0, 'red')).to.equal('red');
    delete (el as unknown as Record<string, unknown>)['ownerWindow'];

    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = () => null;
    try {
      expect((el as any).forcedColorPattern(0, 'blue')).to.equal('blue');
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }

    const fakeContext = {
      fillRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => {},
      arc: () => {},
      fill: () => {},
      createPattern: () => null,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
    };
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = () => fakeContext;
    try {
      expect((el as any).forcedColorPattern(0, 'green')).to.equal('green');
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('forcedColorPattern() draws every remaining texture encoding without throwing', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;
    // Index 0 ("solid") and 1 ("horizontal") are already exercised elsewhere; cover the rest of
    // FORCED_COLOR_ENCODINGS's switch (vertical/diagonal/reverse-diagonal/crosshatch/dots/checker).
    for (let index = 2; index <= 7; index++) {
      expect(() => (el as any).forcedColorPattern(index, 'red')).to.not.throw();
    }
  });

  it('falls back to inline style (or the host style) when computedStyle has no owner window', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;
    Object.defineProperty(el, 'ownerWindow', { get: () => undefined, configurable: true });
    try {
      const probe = document.createElement('span');
      expect((el as any).computedStyle(probe)).to.equal(probe.style);
      expect((el as any).computedStyle({} as unknown as Element)).to.equal(el.style);
    } finally {
      delete (el as unknown as Record<string, unknown>)['ownerWindow'];
    }
  });

  it('resolves a non-px CSS unit (e.g. rem) for a style-number token via the offscreen probe', async () => {
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.style.setProperty('--border-radius', '2rem');
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const resolved = (el as any).styleNumber('--border-radius', '--lr-radius', 6);
    expect(resolved).to.equal(rootFontSize * 2);
  });

  it('falls back to the default when a style-number token resolves to a non-finite computed size', async () => {
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.style.setProperty('--border-radius', 'not-a-length');
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const resolved = (el as any).styleNumber('--border-radius', '--lr-radius', 6);
    expect(resolved).to.equal(6);
  });
});

describe('coverage: data-labels formatter/display and stack-total point values', () => {
  it('formats a data-label value through valueFormatter before falling back to toLocaleString', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'A', data: [10] }];
    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    el.valueFormatter = (value) => `$${value}`;
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.formatter(10, { datasetIndex: 0, dataIndex: 0 })).to.equal('$10');

    el.valueFormatter = undefined as unknown as typeof el.valueFormatter;
    const datalabels2 = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels2.formatter(10, { datasetIndex: 0, dataIndex: 0 })).to.equal((10).toLocaleString());
  });

  it('returns a blank data-label for a non-numeric point value instead of NaN', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'A', data: [10] }];
    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.formatter({}, { datasetIndex: 0, dataIndex: 0 })).to.equal('');
  });

  it('falls back to the plain dataLabels flag when a stack-totals category total is null', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'A', data: [10, null as unknown as number] },
      { label: 'B', data: [20, null as unknown as number] },
    ];
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    // dataset index 1 ('B') is the topmost dataset per axis; Q2's total is null (both null).
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 1 })).to.equal(false);

    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    const datalabels2 = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels2.display({ datasetIndex: 1, dataIndex: 1 })).to.equal(true);
  });

  it('defers to the plain dataLabels flag for a non-topmost dataset even when stack totals are active', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'A', data: [10] },
      { label: 'B', data: [20] },
    ];
    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    // dataset index 0 ('A') is NOT the topmost dataset on its axis -- only the topmost draws a
    // stack total, so a non-topmost dataset falls straight back to the plain `dataLabels` flag.
    expect(datalabels.display({ datasetIndex: 0, dataIndex: 0 })).to.equal(true);
  });

  it('formats the stack total (not the raw point value) in the topmost dataset formatter when stack totals are active', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'A', data: [10] },
      { label: 'B', data: [20] },
    ];
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    // dataset index 1 ('B') is topmost; the category total (10 + 20 = 30) is formatted, not the
    // raw point value (20) the plugin would otherwise pass in.
    expect(datalabels.formatter(20, { datasetIndex: 1, dataIndex: 0 })).to.equal('30');
    // A non-topmost dataset's formatter ignores the stack total and formats its own raw value.
    expect(datalabels.formatter(10, { datasetIndex: 0, dataIndex: 0 })).to.equal('10');
  });

  it('reads point .y values when computing stack totals for a point-based stacked series', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'line';
    el.labels = ['Q1', 'Q2'];
    el.datasets = [{ label: 'A', points: [{ x: 0, y: 10 }, { x: 1, y: 20 }] }];
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    const totals = (el as any).computeStackTotals('y');
    expect(totals).to.deep.equal([10, 20]);
  });

  it('maps sampled visual callback indexes back to source rows and series for totals, axes, and noTooltip', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.stackTotals = true;
    el.labels = Array.from({ length: 1_001 }, (_, index) => `Category ${index}`);
    el.datasets = Array.from({ length: 1_001 }, (_, index) => ({
      label: `series-${index}`,
      axis: index % 2 === 0 ? 'y' as const : 'y2' as const,
      data: [],
    }));

    // The first build establishes both visual source-index maps without expanding any data array.
    (el as any).buildConfig();
    const visualSeries = (el as any).visualDatasetSourceIndexes as number[];
    const visualRows = (el as any).visualRowSourceIndexes as number[];
    expect(visualSeries).to.have.length.greaterThan(1);
    expect(visualRows).to.have.length.greaterThan(1);
    const visualRow = visualRows.length - 1;
    const sourceRow = visualRows[visualRow]!;
    const visualY = [...visualSeries.keys()].filter((index) => visualSeries[index]! % 2 === 0);
    const visualY2 = [...visualSeries.keys()].filter((index) => visualSeries[index]! % 2 === 1);
    const topY = visualY.at(-1)!;
    const lowerY = visualY[0]!;
    const topY2 = visualY2.at(-1)!;
    const lowerY2 = visualY2[0]!;
    const valuesAtSourceRow = (value: number) => {
      const values = Array<number | null>(sourceRow + 1).fill(null);
      values[sourceRow] = value;
      return values;
    };
    el.datasets = el.datasets.map((series, sourceIndex) => ({
      ...series,
      ...(sourceIndex === visualSeries[lowerY] ? { data: valuesAtSourceRow(10) } : {}),
      ...(sourceIndex === visualSeries[topY] ? { data: valuesAtSourceRow(20) } : {}),
      ...(sourceIndex === visualSeries[lowerY2] ? { data: valuesAtSourceRow(30) } : {}),
      ...(sourceIndex === visualSeries[topY2]
        ? { data: valuesAtSourceRow(40), noTooltip: true }
        : {}),
    }));

    const config = (el as any).buildConfig();
    const datalabels = config.options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: topY, dataIndex: visualRow })).to.equal(true);
    expect(datalabels.formatter(20, { datasetIndex: topY, dataIndex: visualRow })).to.equal('30');
    expect(datalabels.display({ datasetIndex: topY2, dataIndex: visualRow })).to.equal(true);
    expect(datalabels.formatter(40, { datasetIndex: topY2, dataIndex: visualRow })).to.equal('70');
    expect(config.options.plugins.tooltip.filter({ datasetIndex: topY2 })).to.equal(false);
  });

  it('recovers requiredPlugins into an array when config.plugins overrides the generated array with a non-array value', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Jan'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    (el as any).dataLabelsPlugin = { id: 'datalabels' };
    el.config = { plugins: null as unknown as undefined };
    const config = (el as any).buildConfig();
    expect(config.plugins).to.deep.equal([{ id: 'datalabels' }]);
  });
});

describe('coverage: scale bounds and grid axis visibility', () => {
  it('applies explicit min/max scale bounds and ignores non-finite values', async () => {
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.min = 0;
    el.max = 100;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    let config = (el as any).buildConfig();
    expect(config.options.scales.y.min).to.equal(0);
    expect(config.options.scales.y.max).to.equal(100);

    el.min = Number.NaN;
    el.max = null;
    await el.updateComplete;
    config = (el as any).buildConfig();
    expect(config.options.scales.y.min).to.equal(undefined);
    expect(config.options.scales.y.max).to.equal(undefined);
  });

  it('shows or hides grid lines per axis via the `grid` property', async () => {
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.grid = 'x';
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    let config = (el as any).buildConfig();
    expect(config.options.scales.x.grid.display).to.equal(true);
    expect(config.options.scales.y.grid.display).to.equal(false);

    el.grid = 'none';
    await el.updateComplete;
    config = (el as any).buildConfig();
    expect(config.options.scales.x.grid.display).to.equal(false);
    expect(config.options.scales.y.grid.display).to.equal(false);
  });

  it('parses the grid attribute from a plain HTML string, defaulting to "both" for an unrecognized value', async () => {
    const el = (await fixture(html`<lr-chart type="bar" grid="x"></lr-chart>`)) as LyraChart;
    expect(el.grid).to.equal('x');

    const fallback = (await fixture(
      html`<lr-chart type="bar" grid="not-a-real-grid-value"></lr-chart>`,
    )) as LyraChart;
    expect(fallback.grid).to.equal('both');
  });
});

describe('coverage: chartDatums/datumDisplayValue/keyboard-navigation fallbacks', () => {
  it('chartDatums() falls back to `this.datasets`/`this.labels` before a Chart.js instance exists and skips null/non-finite values', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'Revenue', data: [10, null as unknown as number, Number.POSITIVE_INFINITY, 40] }];
    const datums = (el as any).chartDatums();
    expect(datums).to.deep.equal([
      { datasetIndex: 0, index: 0, label: 'A', value: 10 },
      { datasetIndex: 0, index: 3, label: undefined, value: 40 },
    ]);
  });

  it('bounds generated point descriptions and keyboard datums to the shared 1,000-record sample', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const points = Array.from({ length: 1_001 }, (_, index) => ({ x: index, y: index }));
    el.type = 'scatter';
    el.datasets = [{ label: 'Points', points }];

    const datums = (el as any).chartDatums();
    const description = (el as any).chartDescription();
    expect(datums).to.have.length(1_000);
    expect(datums[0].index).to.equal(0);
    expect(datums.at(-1).index).to.equal(1_000);
    expect((description.match(/x /g) ?? [])).to.have.length(1_000);
    expect(description).to.contain((el as any).datumDisplayValue(points[0]));
    expect(description).to.contain((el as any).datumDisplayValue(points.at(-1)));
  });

  it('datumDisplayValue() reads y/r/x off a non-point object value and falls back to the raw string when non-numeric', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    expect((el as any).datumDisplayValue({ r: 5 })).to.equal('5');
    expect((el as any).datumDisplayValue({ x: 7 })).to.equal('7');
    expect((el as any).datumDisplayValue('n/a')).to.equal('n/a');
  });

  it('uses the built-in whole-message coordinate and labeled-point fallbacks', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    expect((el as any).datumDisplayValue({ x: 10, y: 20 })).to.equal('x 10, y 20');
    expect((el as any).datumDisplayValue({ x: 10, y: 20, r: 7, label: 'North' }))
      .to.equal('North: x 10, y 20, radius 7');
  });

  it('navigates keyboard datums with Home/End/ArrowUp/ArrowDown and ignores an unrecognized key', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'bar';
    el.labels = ['A', 'B', 'C'];
    el.datasets = [{ label: 'Revenue', data: [10, 20, 30] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    expect((el as any).keyboardDatumIndex).to.equal(0);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect((el as any).keyboardDatumIndex).to.equal(2);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect((el as any).keyboardDatumIndex).to.equal(1);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect((el as any).keyboardDatumIndex).to.equal(2);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect((el as any).keyboardDatumIndex).to.equal(0);

    const announcementBefore = (el as any).keyboardDatumAnnouncement;
    const unrecognized = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    canvas.dispatchEvent(unrecognized);
    expect((el as any).keyboardDatumIndex).to.equal(0);
    expect((el as any).keyboardDatumAnnouncement).to.equal(announcementBefore);
    expect(unrecognized.defaultPrevented).to.be.false;
  });

  it('swaps ArrowLeft/ArrowRight forward/backward semantics under RTL', async () => {
    const wrapper = await fixture(html`<div dir="rtl"><lr-chart></lr-chart></div>`);
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    expect((el as any).keyboardDatumIndex).to.equal(0);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect((el as any).keyboardDatumIndex).to.equal(1);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect((el as any).keyboardDatumIndex).to.equal(0);
  });

  it('no-ops focus/keydown activation on an empty chart with no datums', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    expect((el as any).keyboardDatumAnnouncement).to.equal('');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect((el as any).keyboardDatumAnnouncement).to.equal('');
  });

  it('falls back to the localized "chartSeriesLabel" and numbered point label when the active dataset/datum have none', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'bar';
    el.labels = [];
    el.datasets = [{ label: '', data: [10] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    expect((el as any).keyboardDatumAnnouncement).to.equal('Series, Point 1: 10 (1 of 1)');
  });
});

describe('coverage: legend/tooltip/table label fallbacks and misc guards', () => {
  it('legendValue returns undefined when the legend item carries no datasetIndex at all', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const value = (el as any).legendValue({}, { data: { datasets: [{ label: 'A', data: [1] }] } });
    expect(value).to.equal(undefined);
  });

  it('falls back to context.raw when parsed is nullish for a non-object tooltip context', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.valueFormatter = (value, context) => `${context}:${value}`;
    const text = (el as any).tooltipLabel({ parsed: null, raw: 7, dataset: {} });
    expect(text).to.equal('tooltip:7');
  });

  it('resolves "start"/"end" legend-position aliases against the effective direction', async () => {
    const wrapper = await fixture(html`<div><lr-chart legend-position="start"></lr-chart></div>`);
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    expect((el as any).buildConfig().options.plugins.legend.position).to.equal('left');

    el.legendPosition = 'end';
    await el.updateComplete;
    expect((el as any).buildConfig().options.plugins.legend.position).to.equal('right');

    wrapper.setAttribute('dir', 'rtl');
    await aTimeout(0);
    await el.updateComplete;
    expect((el as any).buildConfig().options.plugins.legend.position).to.equal('left');

    el.legendPosition = 'start';
    await el.updateComplete;
    expect((el as any).buildConfig().options.plugins.legend.position).to.equal('right');
  });

  it('renders the DOM legend on the physical side each legend-position names, in both directions', async () => {
    const wrapper = await fixture(
      html`<div style="inline-size: 640px"><lr-chart legend-position="start"></lr-chart></div>`,
    );
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, 'chart.js never initialized', {
      timeout: 5000,
    });
    await el.updateComplete;

    // A rendered comparison, not the stylesheet text or the (never-drawn) canvas legend config:
    // the CSS grid mirrors its own column order under RTL, so only the painted geometry proves
    // which physical edge the legend actually landed on.
    const legendStart = (): number =>
      (el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement).getBoundingClientRect().left;
    const plotStart = (): number =>
      (el.shadowRoot!.querySelector('[part="plot"]') as HTMLElement).getBoundingClientRect().left;
    const setPosition = async (value: string): Promise<void> => {
      el.legendPosition = value as typeof el.legendPosition;
      await el.updateComplete;
    };

    expect(legendStart() < plotStart(), 'ltr + start must paint the legend at the left').to.equal(
      true,
    );
    await setPosition('end');
    expect(legendStart() > plotStart(), 'ltr + end must paint the legend at the right').to.equal(
      true,
    );
    await setPosition('left');
    expect(legendStart() < plotStart(), 'ltr + left must paint the legend at the left').to.equal(
      true,
    );
    await setPosition('right');
    expect(legendStart() > plotStart(), 'ltr + right must paint the legend at the right').to.equal(
      true,
    );

    wrapper.setAttribute('dir', 'rtl');
    await aTimeout(0);
    await setPosition('start');
    expect(legendStart() > plotStart(), 'rtl + start must paint the legend at the right').to.equal(
      true,
    );
    await setPosition('end');
    expect(legendStart() < plotStart(), 'rtl + end must paint the legend at the left').to.equal(
      true,
    );
    await setPosition('left');
    expect(legendStart() < plotStart(), 'rtl + left must stay physically left').to.equal(true);
    await setPosition('right');
    expect(legendStart() > plotStart(), 'rtl + right must stay physically right').to.equal(true);
  });

  it('tableStackTotalLabel() falls back to localized primary/secondary axis names when no explicit axis label is set', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    expect((el as any).tableStackTotalLabel('y', 2)).to.equal('Primary axis total');
    expect((el as any).tableStackTotalLabel('y2', 2)).to.equal('Secondary axis total');
  });

  it('legend labels stay plain when the dataset has no finite values or the formatted value is unchanged', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart
      .labels=${['A']}
      .datasets=${[{ label: 'Empty', data: [] }, { label: 'Same', data: [10] }]}
    ></lr-chart>`);
    const runtimeFormatter = el as unknown as {
      valueFormatter: (value: number) => number | string;
    };
    runtimeFormatter.valueFormatter = (value) => value;
    await waitUntil(() => !!el.chart);
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')].map((item) => item.textContent?.trim()))
      .to.deep.equal(['Empty', 'Same']);
  });

  it('legendColor() falls back to transparent when the palette lookup produces no entry', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const color = (el as any).legendColor({ label: 'x' }, Number.NaN);
    expect(color).to.equal('transparent');
  });

  it('no-ops toggling a dataset before a Chart.js instance exists', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    expect(() => (el as any).toggleDataset(0)).to.not.throw();
  });

  it('prioritizes the `description` property over the generated summary', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.description = 'Explicit description wins.';
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const description = el.shadowRoot!.querySelector('[part="description"]') as HTMLElement;
    expect(description.textContent).to.equal('Explicit description wins.');
  });

  it('has no redundant positive-polarity legend property — withoutLegend is the only control', () => {
    expect(Object.getOwnPropertyDescriptor(LyraChart.prototype, 'legend')).to.equal(undefined);
  });

  it('renders no legend markup when withoutLegend is set', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.withoutLegend = true;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    expect((el.shadowRoot!.querySelector('[part="legend"]')) == null).to.be.true;
  });
});

describe("scaleType: logarithmic value axis", () => {
  const scalesOf = (el: LyraChart) =>
    (el as unknown as {
      buildScales: (
        type: string,
        theme: unknown,
        style: unknown
      ) => Record<string, { type?: string; beginAtZero?: boolean }>;
    }).buildScales(
      "line",
      { tick: "#000", grid: "#eee" },
      { gridBorderWidth: 1 }
    );

  it("defaults the value axis to linear, leaving the categorical axis alone", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;
    const scales = scalesOf(el);
    expect(el.scaleType, "unset default").to.equal("linear");
    expect(scales["y"]?.type, "value axis").to.equal("linear");
    expect(scales["x"]?.type, "categorical axis is untouched").to.equal("category");
  });

  it("switches the value axis to a logarithmic scale", async () => {
    // Without LogarithmicScale registered, Chart.js rejects the type at construction, so this was
    // unreachable even through the raw `config` passthrough.
    const el = (await fixture(
      html`<lr-chart scale-type="logarithmic"></lr-chart>`
    )) as LyraChart;
    await el.updateComplete;
    const scales = scalesOf(el);
    expect(el.scaleType).to.equal("logarithmic");
    expect(scales["y"]?.type, "value axis goes log").to.equal("logarithmic");
    expect(scales["x"]?.type, "the categorical axis stays categorical").to.equal("category");
  });

  it('updates an already-mounted value axis when only scaleType changes', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['a', 'b'];
    el.datasets = [{ label: 'values', data: [1, 100] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart?.scales?.y != null);
    const chart = (el as any).chart;
    expect(chart.scales.y.type).to.equal('linear');
    const originalUpdate = chart.update.bind(chart);
    let updateCalls = 0;
    chart.update = (...args: unknown[]) => {
      updateCalls += 1;
      return originalUpdate(...args);
    };

    try {
      el.scaleType = 'logarithmic';
      await el.updateComplete;
      expect(updateCalls).to.be.greaterThan(0);
      expect(chart.scales.y.type).to.equal('logarithmic');
    } finally {
      chart.update = originalUpdate;
    }
  });

  it("suppresses beginAtZero on a logarithmic axis, which cannot place zero", async () => {
    const linear = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await linear.updateComplete;
    expect(scalesOf(linear)["y"]?.beginAtZero, "linear forwards it").to.equal(true);

    const log = (await fixture(
      html`<lr-chart scale-type="logarithmic"></lr-chart>`
    )) as LyraChart;
    await log.updateComplete;
    expect(
      scalesOf(log)["y"]?.beginAtZero,
      "log(0) is -Infinity, so the bound is not forwarded"
    ).to.equal(undefined);
  });

  it("renders a dataset spanning several orders of magnitude on a log axis", async () => {
    const el = (await fixture(
      html`<lr-chart scale-type="logarithmic"></lr-chart>`
    )) as LyraChart;
    el.labels = ["a", "b", "c", "d"];
    el.datasets = [{ label: "latency", data: [1, 100, 10_000, 1_000_000] }];
    await el.updateComplete;
    await aTimeout(0);
    expect(
      el.shadowRoot!.querySelector("canvas"),
      "the chart constructs rather than throwing on an unregistered scale type"
    ).to.exist;
  });
});

describe("declarative annotations", () => {
  const configOf = (el: LyraChart) =>
    (el as unknown as { buildConfig: () => Record<string, unknown> }).buildConfig();

  const annotationsOf = (el: LyraChart) => {
    const options = configOf(el)["options"] as
      | { plugins?: { annotation?: { annotations?: Record<string, Record<string, unknown>> } } }
      | undefined;
    return options?.plugins?.annotation?.annotations;
  };

  it("emits no annotation options at all when none are set", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;
    expect(el.annotations, "unset default").to.deep.equal([]);
    expect(annotationsOf(el), "a chart without annotations carries no annotation config").to.equal(
      undefined
    );
  });

  it("maps a single value to a reference line on its axis", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [{ axis: "y", value: 80, label: "SLO", tone: "warning" }];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    const entries = Object.values(annotationsOf(el)!);
    expect(entries).to.have.length(1);
    expect(entries[0]!["type"]).to.equal("line");
    expect(entries[0]!["scaleID"]).to.equal("y");
    expect(entries[0]!["value"]).to.equal(80);
    expect(entries[0]!["borderColor"], "tone resolves to a canvas-ready colour").to.be.a("string");
  });

  it("maps a from/to pair to a shaded band bounded on its own axis only", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [{ axis: "x", from: 2, to: 5, label: "Recession" }];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    const entry = Object.values(annotationsOf(el)!)[0]!;
    expect(entry["type"]).to.equal("box");
    expect(entry["xMin"]).to.equal(2);
    expect(entry["xMax"]).to.equal(5);
    expect(entry["yMin"], "unbounded on the other axis, so it spans the plot").to.equal(undefined);
  });

  it("normalizes a reversed range instead of dropping it", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [{ axis: "y", from: 9, to: 3 }];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    const entry = Object.values(annotationsOf(el)!)[0]!;
    expect(entry["yMin"]).to.equal(3);
    expect(entry["yMax"]).to.equal(9);
  });

  it("drops entries that specify neither a finite value nor a finite range", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [
      { axis: "y", label: "no coordinates" },
      { axis: "y", value: Number.NaN },
      { axis: "y", from: 1 },
      { axis: "y", value: 5 },
    ] as unknown as readonly LyraChartAnnotation[];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    expect(
      Object.values(annotationsOf(el)!),
      "only the one usable entry survives"
    ).to.have.length(1);
  });

  it("includes labelled annotations in the accessible description", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a", "b"];
    el.datasets = [{ label: "s", data: [1, 2] }];
    el.annotations = [{ axis: "y", value: 80, label: "SLO threshold" }];
    await el.updateComplete;
    await aTimeout(0);
    const description = el.shadowRoot!.querySelector('[part="description"]')!.textContent ?? "";
    expect(
      description,
      "the annotation's meaning reaches assistive tech, not just the canvas"
    ).to.contain("SLO threshold");
  });

  it("leaves a chart that sets no annotations completely unaffected", async () => {
    // The reported concern was Chart.js's page-wide singleton registry. This plugin is registered
    // globally (it has to be -- registration installs its element defaults), but unlike
    // chartjs-plugin-datalabels it draws nothing without annotation options, so a neighbouring
    // chart must be observably untouched.
    const annotated = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    annotated.annotations = [{ axis: "y", value: 10 }];
    await annotated.updateComplete;
    await waitUntil(() => annotationsOf(annotated) !== undefined, "peer loads", { timeout: 4000 });

    const plain = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    plain.labels = ["a", "b"];
    plain.datasets = [{ label: "s", data: [1, 2] }];
    await plain.updateComplete;
    await aTimeout(0);
    expect(
      annotationsOf(plain),
      "a chart setting no annotations carries no annotation options"
    ).to.equal(undefined);
    const plainPlugins = configOf(plain)["plugins"] as unknown[] | undefined;
    expect(plainPlugins ?? [], "and gains no inline plugin entry").to.have.length(0);
    expect(
      plain.shadowRoot!.querySelector("canvas"),
      "and still renders normally"
    ).to.exist;
  });

  it('removes live annotation paint when only annotations is cleared', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['a', 'b'];
    el.datasets = [{ label: 'values', data: [1, 2] }];
    el.annotations = [{ axis: 'y', value: 1, label: 'threshold' }];
    await el.updateComplete;
    const liveAnnotationCount = (): number =>
      Object.keys((el as any).chart?.options?.plugins?.annotation?.annotations ?? {}).length;
    await waitUntil(() => liveAnnotationCount() === 1, 'live annotation paint loads', {
      timeout: 4000,
    });
    const chart = (el as any).chart;
    const originalUpdate = chart.update.bind(chart);
    let updateCalls = 0;
    chart.update = (...args: unknown[]) => {
      updateCalls += 1;
      return originalUpdate(...args);
    };

    try {
      el.annotations = [];
      await el.updateComplete;
      expect(updateCalls).to.be.greaterThan(0);
      expect(liveAnnotationCount()).to.equal(0);
    } finally {
      chart.update = originalUpdate;
    }
  });
});

describe("formatter surfaces: export and spoken", () => {
  it("routes CSV cells through the 'export' surface, as lr-lite-chart already did", async () => {
    const seen: string[] = [];
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a", "b"];
    el.datasets = [{ label: "s", data: [1000, 2000] }];
    el.formatter = ({ value, surface }) => {
      seen.push(surface as string);
      return surface === "export" ? `${value} kg` : String(value);
    };
    await el.updateComplete;
    await aTimeout(0);

    const csv = el.exportData("csv");
    expect(seen, "the export surface actually reaches the formatter").to.include("export");
    expect(csv, "and its return value reaches the cell").to.contain("1000 kg");
  });

  it("leaves CSV cells as raw numbers when no formatter is installed", async () => {
    // A spreadsheet must still parse the default output, so the export surface must not introduce
    // locale grouping of its own.
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a"];
    el.datasets = [{ label: "s", data: [1000] }];
    await el.updateComplete;
    await aTimeout(0);
    expect(el.exportData("csv"), "unchanged default").to.contain("1000");
    expect(el.exportData("csv"), "no thousands separator introduced").to.not.contain("1,000");
  });

  it("routes the live announcement through the 'spoken' surface", async () => {
    const seen: string[] = [];
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a", "b"];
    el.datasets = [{ label: "s", data: [5, 6] }];
    el.formatter = ({ value, surface }) => {
      seen.push(surface as string);
      return surface === "spoken" ? `${value} degrees` : String(value);
    };
    await el.updateComplete;
    await aTimeout(0);

    const spoken = (
      el as unknown as { datumDisplayValue: (value: unknown) => string }
    ).datumDisplayValue(5);
    expect(seen, "the spoken surface actually reaches the formatter").to.include("spoken");
    expect(spoken, "and its return value is what gets announced").to.equal("5 degrees");
  });

  it("still announces the locale number format when no formatter is installed", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a"];
    el.datasets = [{ label: "s", data: [1234] }];
    await el.updateComplete;
    await aTimeout(0);
    const spoken = (
      el as unknown as { datumDisplayValue: (value: unknown) => string }
    ).datumDisplayValue(1234);
    expect(spoken, "unchanged default").to.equal(
      new Intl.NumberFormat(resolveLyraLocale(el)).format(1234)
    );
  });

  it('passes complete structured table and spoken metadata for scalar and bubble values', async () => {
    const contexts: Array<Record<string, unknown>> = [];
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Revenue', data: [7, 9] },
      { label: 'Requests', points: [{ x: 1, y: 2, r: 3, label: 'Named request' }] },
    ];
    el.formatter = (context) => {
      contexts.push({ ...context });
      return `${context.surface}:${context.statistic ?? 'value'}:${context.value}`;
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');

    const tableText = el.shadowRoot!.querySelector('[part="data-table"]')!.textContent ?? '';
    expect(tableText).to.contain('table:value:7');
    expect(tableText).to.contain('table:x:1');
    expect(tableText).to.contain('table:y:2');
    expect(tableText).to.contain('table:r:3');

    const point = { x: 1, y: 2, r: 3, label: 'Named request' };
    const announcement = (
      el as unknown as {
        datumAnnouncement: (datum: unknown, position: number, total: number) => string;
        chartDescription: () => string;
      }
    ).datumAnnouncement({ datasetIndex: 1, index: 0, label: 'Named request', value: point }, 0, 1);
    expect(announcement).to.contain('spoken:x:1');
    expect(announcement).to.contain('spoken:y:2');
    expect(announcement).to.contain('spoken:r:3');
    expect((el as unknown as { chartDescription: () => string }).chartDescription()).to.contain(
      'spoken:min:7',
    );
    expect((el as unknown as { chartDescription: () => string }).chartDescription()).to.contain(
      'spoken:max:9',
    );

    expect(contexts.some((context) =>
      context['surface'] === 'table' &&
      context['datasetIndex'] === 0 &&
      context['index'] === 0 &&
      context['label'] === 'Q1' &&
      context['seriesLabel'] === 'Revenue',
    )).to.be.true;
    expect(contexts.some((context) =>
      context['surface'] === 'spoken' &&
      context['datasetIndex'] === 1 &&
      context['index'] === 0 &&
      context['label'] === 'Named request' &&
      context['seriesLabel'] === 'Requests' &&
      context['statistic'] === 'r',
    )).to.be.true;
    expect(contexts.some((context) =>
      context['surface'] === 'spoken' &&
      context['datasetIndex'] === 0 &&
      context['seriesLabel'] === 'Revenue' &&
      context['statistic'] === 'min',
    )).to.be.true;
    expect(contexts.some((context) =>
      context['surface'] === 'spoken' &&
      context['datasetIndex'] === 0 &&
      context['seriesLabel'] === 'Revenue' &&
      context['statistic'] === 'max',
    )).to.be.true;
  });
});

describe('data-table disclosure', () => {
  async function chartWith(markup: unknown): Promise<LyraChart> {
    const el = (await fixture(markup as never)) as LyraChart;
    el.labels = ['Q1', 'Q2', 'Q3'];
    el.datasets = [{ label: 'Revenue', data: [1, 2, 3] }];
    await el.updateComplete;
    return el;
  }

  function toggleButton(el: LyraChart): HTMLButtonElement | null {
    return el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="data-table-toggle"]');
  }

  function tableWrapper(el: LyraChart): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part~="data-table"]')!;
  }

  it('renders no toggle at all while the property is unset', async () => {
    const collapsed = await chartWith(html`<lr-chart></lr-chart>`);
    expect(toggleButton(collapsed) === null, 'opt-in only').to.be.true;
    expect(tableWrapper(collapsed).hasAttribute('data-visually-hidden')).to.be.true;

    const shown = await chartWith(html`<lr-chart with-data-table></lr-chart>`);
    expect(
      toggleButton(shown) === null,
      'still opt-in when the table is already visible',
    ).to.be.true;
    expect(tableWrapper(shown).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('renders a labelled, wired disclosure button when opted in', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    const button = toggleButton(el)!;

    expect(button, 'the disclosure renders').to.exist;
    expect(button.textContent?.trim(), 'localized, not hard-coded').to.not.equal('');
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(button.getAttribute('aria-controls')).to.equal(tableWrapper(el).id);
    expect(tableWrapper(el).id, 'the wrapper carries a real id').to.not.equal('');
  });

  it('keeps a short localized disclosure label at the token hit-area width', async () => {
    const el = await chartWith(html`<lr-chart
      data-table-toggle
      style="--lr-icon-button-size: 64px"
      .strings=${{ chartData: 'i' }}
    ></lr-chart>`);
    const button = toggleButton(el);

    expect(button !== null, 'the disclosure renders').to.equal(true);
    if (!button) throw new Error('Expected a data-table disclosure button');
    expect(button.textContent?.trim()).to.equal('i');
    button.style.justifySelf = 'start';
    expect(button.getBoundingClientRect().width).to.be.at.least(64);
  });

  it('reveals the table on activation and keeps it in the DOM throughout', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    const button = toggleButton(el)!;
    expect(el.shadowRoot!.querySelector('table'), 'present while collapsed').to.exist;
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.true;

    button.click();
    await el.updateComplete;

    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
    expect(el.shadowRoot!.querySelector('table'), 'never left the DOM').to.exist;

    toggleButton(el)!.click();
    await el.updateComplete;
    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('false');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.true;
  });

  it('synchronizes a slotted data alternative with the disclosure, including native keyboard activation', async () => {
    const el = await chartWith(html`
      <lr-chart data-table-toggle>
        <table slot="data-table">
          <caption>Custom chart data</caption>
          <thead><tr><th scope="col">Metric</th></tr></thead>
          <tbody><tr><td>Revenue</td></tr></tbody>
        </table>
      </lr-chart>
    `);
    const button = toggleButton(el)!;
    const wrapper = tableWrapper(el);
    const customTable = el.querySelector('table')!;

    expect(wrapper.hasAttribute('data-visually-hidden')).to.be.true;
    expect(customTable.getAttribute('slot')).to.equal('data-table');
    expect(wrapper.getBoundingClientRect().height).to.equal(1);

    await focusByKeyboard(button);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;

    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(wrapper.hasAttribute('data-visually-hidden')).to.be.false;
    expect(wrapper.getBoundingClientRect().height).to.be.greaterThan(1);
  });

  it('starts expanded when with-data-table is set alongside the toggle', async () => {
    const el = await chartWith(html`<lr-chart with-data-table data-table-toggle></lr-chart>`);

    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('keeps the disclosure immediately above the table when expansion makes the table visible', async () => {
    const el = await chartWith(html`<lr-chart with-data-table data-table-toggle></lr-chart>`);
    const buttonRect = toggleButton(el)!.getBoundingClientRect();
    const tableRect = tableWrapper(el).getBoundingClientRect();

    expect(
      buttonRect.bottom,
      'the auto-placed toggle must not move below its explicitly placed table'
    ).to.be.at.most(tableRect.top + 1);
  });

  it('gives the generated cell buttons a tab stop only while the table is visible', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    const cellButton = (): HTMLButtonElement =>
      el.shadowRoot!.querySelector<HTMLButtonElement>('table td button')!;
    expect(cellButton().getAttribute('tabindex')).to.equal('-1');

    toggleButton(el)!.click();
    await el.updateComplete;
    expect(cellButton().getAttribute('tabindex')).to.equal('0');
  });

  it('is accessible collapsed and expanded', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    await expect(el).to.be.accessible();

    toggleButton(el)!.click();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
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
    expect((el as any).annotationPlugin).to.equal(undefined);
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
    expect((el as any).dataLabelsPlugin).to.equal(undefined);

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
    expect((el as any).annotationPlugin).to.equal(undefined);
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
    const dataset = (el as any).seriesToDataset(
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

    const colored = (el as any).seriesToDataset(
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
    const sources = (el as any).visualDatasetSourceIndexes as number[];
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
    (el as any).activateDatum({ datasetIndex: 0, index: 0, label: 'A', value: 1 });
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
    expect((el as any).applyDatasetVisibility()).to.be.false;

    (el as any).chart = {
      data: {},
      getDatasetMeta: () => undefined,
      setDatasetVisibility: () => undefined,
    };
    expect((el as any).applyDatasetVisibility()).to.be.false;

    let visibility: [number, boolean] | undefined;
    el.datasets = [{ label: 'A', data: [1] }];
    el.hiddenDatasets = [0];
    (el as any).chart = {
      data: { datasets: [{}] },
      setDatasetVisibility: (index: number, visible: boolean) => {
        visibility = [index, visible];
      },
    };
    (el as any).visualDatasetSourceIndexes = undefined;
    expect((el as any).applyDatasetVisibility()).to.be.true;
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
    (el as any).forcedColorPattern = (index: number, color: string) => `${index}:${color}`;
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

    const scalar = (el as any).seriesToDataset(
      { label: 'scalar', data: [1], color: 'red' },
      0,
      [],
      'bar',
      baseStyle,
    );
    expect(scalar.backgroundColor).to.have.length(1);

    const array = (el as any).seriesToDataset(
      { label: 'array', data: [1], color: ['red'] },
      0,
      [],
      'bar',
      baseStyle,
    );
    expect(array.backgroundColor).to.have.length(1);

    const decorated = (el as any).seriesToDataset(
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

    const slice = (el as any).seriesToDataset(
      { label: 'slice', data: [1, 2] },
      2,
      [],
      'pie',
      { ...baseStyle, borderColors: ['black'], fillColors: ['white'] },
    );
    expect(slice.backgroundColor).to.deep.equal(['white', 'white']);
    expect(slice.borderColor).to.deep.equal(['black', 'black']);

    const forced = (el as any).seriesToDataset(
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
    expect((el as any).styleNumber('--coverage-size', '--missing-size', 7)).to.be.greaterThan(0);
    expect(el.children).to.have.length(0);
  });

  it('rejects non-array and primitive annotation inputs', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    (el as any).annotations = { value: 1 };
    expect((el as any).normalizedAnnotations()).to.deep.equal([]);
    (el as any).annotations = [42];
    expect((el as any).normalizedAnnotations()).to.deep.equal([]);
  });

  it('uses axis aliases in both data-label callbacks and the formatter-first visual path', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stackTotals = true;
    el.stacked = true;
    el.datasets = [{ label: 'secondary', axis: 'y2', data: [2] }];
    const options = (el as any).datalabelsOptions({ tick: 'black' }, 'bar');
    expect(options.display({ datasetIndex: 0, dataIndex: 0 })).to.be.true;
    expect(options.formatter(2, { datasetIndex: 0, dataIndex: 0 })).to.equal('2');

    el.formatter = ({ value, surface }) => `${surface}:${value}`;
    expect((el as any).formatDataLabel(4)).to.equal('visual:4');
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
      visualDatasetSourceIndexes: readonly number[] | undefined;
      visualRowSourceIndexes: readonly number[] | undefined;
      handlePointClick(event: unknown, chart: unknown): void;
      chartDatums(): unknown[];
    };
    host.visualDatasetSourceIndexes = undefined;
    host.visualRowSourceIndexes = undefined;
    const details: unknown[] = [];
    el.addEventListener('lr-datum-activate', (event) => details.push(event.detail));
    const original = peer.getElementsAtEventForMode;
    peer.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 0 }];
    try {
      host.handlePointClick({}, peer);
      expect(details).to.deep.equal([{ datasetIndex: 0, index: 0, label: 'A', value: 5, kind: 'bar' }]);
      expect(host.chartDatums()).to.deep.equal([
        { datasetIndex: 0, index: 0, label: 'A', value: 5 },
      ]);

      host.handlePointClick({}, { getElementsAtEventForMode: peer.getElementsAtEventForMode });
      expect(details.length, 'a superseded peer cannot activate a datum').to.equal(1);
      el.remove();
      host.handlePointClick({}, peer);
      expect(details.length, 'a disconnected chart cannot activate a datum').to.equal(1);
    } finally {
      peer.getElementsAtEventForMode = original;
    }
  });

  it('covers remaining direct formatting and legend fallbacks', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = { data: { datasets: [{ data: [Number.NaN, 2] }] } };
    expect((el as any).datumAnnouncement(
      { datasetIndex: 9, index: 0, label: 'A', value: 1 },
      0,
      1,
    )).to.contain('Series');

    expect((el as any).legendValue(
      { datasetIndex: 0 },
      {},
    )).to.equal(2);

    el.valueFormatter = (value, context) => `${context}:${value}`;
    expect((el as any).tooltipLabel({ parsed: { x: 8 }, dataset: {} })).to.equal('tooltip:8');
    expect((el as any).formatExportValue(3)).to.equal('table:3');
    const legendText = document.createElement('span');
    render((el as any).legendTextContent('point', 4, 1), legendText);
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
    // The whole line embeds right-to-left from its label, so the value needs its own embedding
    // inside it just as it would on an RTL canvas.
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
      ((el as unknown as { legendLabels(chart: unknown): { text: string }[] }).legendLabels(chart))[0]!.text;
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
      ((el as unknown as { annotationOptions(): Record<string, { label?: { content: unknown } }> })
        .annotationOptions()['lr-annotation-0']!.label!.content);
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

describe('chart-bidi helpers', () => {
  const LRE = '\u202a';
  const RLE = '\u202b';
  const PDF = '\u202c';
  const ARABIC_UNIT = 'كيلوبايت';

  describe('firstStrongDirection', () => {
    it('reads the first strong letter and skips digits, punctuation and symbols', () => {
      expect(firstStrongDirection('2.4 MiB/s')).to.equal('ltr');
      expect(firstStrongDirection('-3 °C')).to.equal('ltr');
      expect(firstStrongDirection(`12 ${ARABIC_UNIT}`)).to.equal('rtl');
      expect(firstStrongDirection('٢٫٤ שקל')).to.equal('rtl');
      expect(firstStrongDirection('9:00')).to.equal(null);
      expect(firstStrongDirection('')).to.equal(null);
    });

    it('honors explicit marks and skips the content of an isolate, as rule P2 requires', () => {
      expect(firstStrongDirection('\u200f12')).to.equal('rtl');
      expect(firstStrongDirection('\u061c-12')).to.equal('rtl');
      expect(firstStrongDirection('\u200e-12')).to.equal('ltr');
      expect(firstStrongDirection(`\u2067${ARABIC_UNIT}\u2069 MiB`)).to.equal('ltr');
      expect(firstStrongDirection('\u20660.0–1.0\u2069')).to.equal(null);
    });

    it('skips an embedded value, the isolate stand-in the canvas path interpolates', () => {
      expect(firstStrongDirection(`${LRE}1.5 MiB/s${PDF} :${ARABIC_UNIT}`)).to.equal('rtl');
      expect(firstStrongDirection(`${RLE}${ARABIC_UNIT}${PDF} for Up`)).to.equal('ltr');
      expect(firstStrongDirection(`${LRE}a${RLE}b${PDF}c${PDF}`)).to.equal(null);
      // A PDF inside an isolate cannot close an embedding opened outside it.
      expect(firstStrongDirection(`${LRE}\u2068${PDF}\u2069a${PDF}${ARABIC_UNIT}`)).to.equal('rtl');
      // A PDI closes the embeddings opened inside its isolate.
      expect(firstStrongDirection(`\u2068${LRE}\u2069Up`)).to.equal('ltr');
    });
  });

  describe('isolateCanvasText', () => {
    it('returns a label already in the canvas direction unchanged, so LTR charts keep their strings', () => {
      expect(isolateCanvasText('2.4 MiB/s', 'ltr')).to.equal('2.4 MiB/s');
      expect(isolateCanvasText('1,000', 'ltr')).to.equal('1,000');
      expect(isolateCanvasText(`12 ${ARABIC_UNIT}`, 'rtl')).to.equal(`12 ${ARABIC_UNIT}`);
      expect(isolateCanvasText('', 'rtl')).to.equal('');
    });

    it('embeds a label whose first-strong direction differs from the canvas, defaulting to LTR', () => {
      expect(isolateCanvasText('2.4 MiB/s', 'rtl')).to.equal(`${LRE}2.4 MiB/s${PDF}`);
      expect(isolateCanvasText('-3', 'rtl')).to.equal(`${LRE}-3${PDF}`);
      expect(isolateCanvasText(`12 ${ARABIC_UNIT}`, 'ltr')).to.equal(`${RLE}12 ${ARABIC_UNIT}${PDF}`);
    });

    it('is idempotent across the repeated draws of one Chart.js update', () => {
      const once = isolateCanvasText('2.4 MiB/s', 'rtl');
      expect(isolateCanvasText(once, 'rtl')).to.equal(once);
      const sentence = `${LRE}Up: ${LRE}2.4 MiB/s${PDF}${PDF}`;
      expect(isolateCanvasText(sentence, 'rtl')).to.equal(sentence);
    });

    it('embeds a line that merely starts and ends with two separate embeddings', () => {
      const line = `${LRE}1${PDF} of ${LRE}2${PDF}`;
      expect(isolateCanvasText(line, 'rtl')).to.equal(`${LRE}${line}${PDF}`);
    });

    it('maps multi-line Chart.js labels line by line and passes non-strings through', () => {
      expect(isolateCanvasLabel(['9:00', 'AM'], 'rtl')).to.deep.equal([`${LRE}9:00${PDF}`, `${LRE}AM${PDF}`]);
      expect(isolateCanvasLabel(null, 'rtl')).to.equal(null);
      expect(isolateCanvasLabel(4, 'rtl')).to.equal(4);
    });
  });

  describe('canvasSentence', () => {
    const format = (label: string) => (value: string) => `${label}: ${value}`;

    it('embeds the value against the direction the line is painted in, which is its label\'s', () => {
      expect(canvasSentence(format('حجم'), '1.5 MiB/s')).to.equal(`حجم: ${LRE}1.5 MiB/s${PDF}`);
      expect(canvasSentence(format('حجم'), '-3')).to.equal(`حجم: ${LRE}-3${PDF}`);
      expect(canvasSentence(format('Up'), `12 ${ARABIC_UNIT}`)).to.equal(`Up: ${RLE}12 ${ARABIC_UNIT}${PDF}`);
    });

    it('leaves a value that already reads in the line\'s direction unchanged', () => {
      expect(canvasSentence(format('Up'), '1.5 MiB/s')).to.equal('Up: 1.5 MiB/s');
      expect(canvasSentence(format('حجم'), `12 ${ARABIC_UNIT}`)).to.equal(`حجم: 12 ${ARABIC_UNIT}`);
      // A label with no strong character reads left-to-right, the P3 default the line gets too.
      expect(canvasSentence(format('42'), '1.5 MiB/s')).to.equal('42: 1.5 MiB/s');
    });

    it('produces a line the whole-line isolation leaves in its label\'s direction', () => {
      expect(isolateCanvasText(canvasSentence(format('حجم'), '1.5 MiB/s'), 'rtl')).to.equal(
        `حجم: ${LRE}1.5 MiB/s${PDF}`,
      );
      expect(isolateCanvasText(canvasSentence(format('حجم'), '1.5 MiB/s'), 'ltr')).to.equal(
        `${RLE}حجم: ${LRE}1.5 MiB/s${PDF}${PDF}`,
      );
    });
  });

  describe('canvasTextDirection', () => {
    it('prefers a Chart.js element\'s configured textDirection over the host direction', () => {
      expect(canvasTextDirection({ options: { textDirection: 'ltr' } }, 'rtl')).to.equal('ltr');
      expect(canvasTextDirection({ options: { textDirection: 'rtl' } }, 'ltr')).to.equal('rtl');
      expect(canvasTextDirection({ options: { textDirection: 'auto' } }, 'rtl')).to.equal('rtl');
      expect(canvasTextDirection({ options: {} }, 'rtl')).to.equal('rtl');
      expect(canvasTextDirection(undefined, 'ltr')).to.equal('ltr');
    });
  });

  describe('Chart.js hook helpers', () => {
    it('isolates every tick label on a scale', () => {
      const scale = { ticks: [{ value: 0, label: '0 MiB/s' }, { value: 1, label: ['1', 'MiB/s'] }, { value: 2 }] };
      isolateScaleTickLabels(scale, 'rtl');
      expect(scale.ticks.map((tick) => (tick as { label?: unknown }).label)).to.deep.equal([
        `${LRE}0 MiB/s${PDF}`,
        [`${LRE}1${PDF}`, `${LRE}MiB/s${PDF}`],
        undefined,
      ]);
    });

    it('isolates every drawn tooltip line once, however many times the tooltip redraws', () => {
      const tooltip = {
        title: ['9:00 AM'],
        beforeBody: [],
        body: [{ before: [], lines: ['Up: 2.4 MiB/s', `حجم: 12 ${ARABIC_UNIT}`], after: [] }],
        afterBody: [],
        footer: ['Σ 3.5 MiB/s'],
      };
      isolateTooltipLines(tooltip, 'rtl');
      isolateTooltipLines(tooltip, 'rtl');
      expect(tooltip.title).to.deep.equal([`${LRE}9:00 AM${PDF}`]);
      expect(tooltip.body[0]!.lines).to.deep.equal([`${LRE}Up: 2.4 MiB/s${PDF}`, `حجم: 12 ${ARABIC_UNIT}`]);
      expect(tooltip.footer).to.deep.equal([`${LRE}Σ 3.5 MiB/s${PDF}`]);
    });
  });

  describe('isolateHtml', () => {
    it('wraps only content whose direction differs from the context', () => {
      const wrapped = (content: unknown, context: 'ltr' | 'rtl') => typeof isolateHtml(content, context) !== 'string';
      expect(wrapped('2.4 MiB/s', 'ltr'), 'LTR text in LTR').to.equal(false);
      expect(wrapped('-3', 'ltr'), 'neutral-led text in LTR').to.equal(false);
      expect(wrapped(1999, 'rtl'), 'a number in RTL').to.equal(false);
      expect(wrapped('1999', 'rtl'), 'bare digits in RTL').to.equal(false);
      expect(wrapped('1,999.5', 'rtl'), 'a grouped decimal number in RTL').to.equal(false);
      expect(wrapped('١٬٩٩٩٫٥', 'rtl'), 'Arabic-Indic digits with Arabic separators in RTL').to.equal(false);
      expect(wrapped('1\u00a0999', 'rtl'), 'no-break-space-grouped digits in RTL').to.equal(false);
      expect(wrapped('1 999', 'rtl'), 'space-separated digits in RTL').to.equal(true);
      expect(wrapped('1,,999', 'rtl'), 'doubled separators in RTL').to.equal(true);
      expect(wrapped('', 'rtl'), 'empty text').to.equal(false);
      expect(wrapped(`حجم 12 ${'\u0645'}`, 'rtl'), 'RTL text in RTL').to.equal(false);
      expect(wrapped('2.4 MiB/s', 'rtl'), 'LTR text in RTL').to.equal(true);
      expect(wrapped('-3', 'rtl'), 'a signed number in RTL').to.equal(true);
      expect(wrapped('حجم 12', 'ltr'), 'RTL text in LTR').to.equal(true);
      expect(wrapped(html`<b>x</b>`, 'ltr'), 'non-text content').to.equal(true);
    });

    it('leaves only numbers that already render in logical order under RTL unwrapped', async () => {
      const order = async (text: string): Promise<boolean> => {
        const el = await fixture<HTMLElement>(html`<p dir="rtl" style="display: inline-block">${text}</p>`);
        const node = [...el.childNodes].find((child): child is Text => child instanceof Text && child.data !== '')!;
        const box = (index: number): DOMRect => {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          return range.getBoundingClientRect();
        };
        return box(0).left < box(text.length - 1).left;
      };
      for (const text of ['1,999.5', '12.25', '1,000,000', '1\u00a0999', '1\u202f999,5', '١٬٩٩٩٫٥']) {
        expect(await order(text), `${text} unwrapped`).to.equal(true);
        expect(typeof isolateHtml(text, 'rtl'), text).to.equal('string');
      }
      for (const text of ['1 999', '-3', '1\'999']) {
        expect(await order(text), `${text} needs isolating`).to.equal(false);
        expect(typeof isolateHtml(text, 'rtl'), text).to.not.equal('string');
      }
    });

    it('adds no element to a large left-to-right data table', async () => {
      const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
      el.labels = Array.from({ length: 50 }, (_, i) => `Item ${i}`);
      el.datasets = [{ label: 'S', data: Array.from({ length: 50 }, (_, i) => i - 25) }];
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="data-table"] tbody tr').length).to.equal(50);
      expect(el.shadowRoot!.querySelectorAll('[part="data-table"] .bidi').length).to.equal(0);
    });
  });

  describe('isolatedMessage', () => {
    it('isolates each named value in its own span and keeps the accessible text identical', async () => {
      const template = (values: Record<string, string | number>) =>
        '{label}: {value} ({count})'.replace(/\{(\w+)\}/g, (_match, name: string) => String(values[name]));
      const style = document.createElement('style');
      style.textContent = bidiStyles.cssText;
      document.head.append(style);
      try {
        const el = await fixture<HTMLElement>(
          html`<p dir="rtl">${isolatedMessage(template, { label: 'Up', value: '2.4 MiB/s', count: 3 }, ['label', 'value'])}</p>`,
        );
        expect(el.textContent).to.equal('Up: 2.4 MiB/s (3)');
        const spans = [...el.querySelectorAll('span.bidi')];
        expect(spans.map((span) => span.textContent)).to.deep.equal(['Up', '2.4 MiB/s']);
        expect(spans.map((span) => getComputedStyle(span).unicodeBidi)).to.deep.equal(['plaintext', 'plaintext']);
        expect(el.querySelectorAll('bdi').length, 'no element whose directionality the DOM must track').to.equal(0);
        const value = [...spans[1]!.childNodes].find((node): node is Text => node instanceof Text && node.data !== '')!;
        const box = (needle: string): DOMRect => {
          const range = document.createRange();
          range.setStart(value, value.data.indexOf(needle));
          range.setEnd(value, value.data.indexOf(needle) + needle.length);
          return range.getBoundingClientRect();
        };
        expect(box('2.4').left, 'the isolated value keeps number-unit order under RTL').to.be.below(box('MiB/s').left);
      } finally {
        style.remove();
      }
    });
  });

  describe('canvas rendering of isolated labels', () => {
    // Proves the chosen mechanism in the engine running this suite. First-strong/left-to-right
    // ISOLATES (U+2066-U+2068) reorder correctly in Chromium and Gecko canvases but are ignored by
    // WebKit's, which is why the canvas path embeds instead.
    function paint(text: string, direction: CanvasDirection): string {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 40;
      const context = canvas.getContext('2d')!;
      context.font = '16px sans-serif';
      context.direction = direction;
      context.textAlign = 'left';
      context.fillStyle = '#000';
      context.fillText(text, 10, 26);
      return canvas.toDataURL();
    }

    it('paints an LTR number-unit label in logical order on an RTL canvas', () => {
      const reference = paint('2.4 MiB/s', 'ltr');
      expect(paint('2.4 MiB/s', 'rtl') === reference, 'the unisolated label is reordered').to.equal(false);
      expect(paint(isolateCanvasText('2.4 MiB/s', 'rtl'), 'rtl') === reference).to.equal(true);
    });

    it('paints an Arabic-script label in its own direction on an LTR canvas', () => {
      const label = `${ARABIC_UNIT} (12)`;
      const reference = paint(label, 'rtl');
      expect(paint(isolateCanvasText(label, 'ltr'), 'ltr') === reference).to.equal(true);
    });
  });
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

describe('lr-chart style-src CSP', () => {
  it('paints series and band legend swatches without inline style attribute writes (style-src CSP)', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="line" without-animation></lr-chart>`);
    const line: LyraChartSeries = { label: 'Median', data: [5, 5, 5, 5], color: 'rgb(10, 20, 30)' };
    el.labels = ['Mon', 'Tue', 'Wed', 'Thu'];
    el.datasets = [line];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    // The band renders a brand-new swatch whose computed property name differs from the line's.
    const writes = await recordInlineStyleWrites(async () => {
      el.datasets = [line, { label: 'Envelope', type: 'band', lower: [2, 2, 2, 2], upper: [8, 8, 8, 8], color: 'rgb(255, 0, 0)', bandOpacity: 0.5 }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length === 2);
    });
    expect(writes).to.deep.equal([]);
    const [series, band] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    expect([series!.style.backgroundColor, series!.style.getPropertyValue('--_lr-chart-swatch-color')]).to.deep.equal(['rgb(10, 20, 30)', '']);
    expect([
      band!.style.backgroundColor,
      band!.style.getPropertyValue('--_lr-chart-swatch-color'),
      band!.style.getPropertyValue('--_lr-chart-swatch-opacity'),
    ]).to.deep.equal(['', 'rgb(255, 0, 0)', '0.5']);
  });
});

describe('lr-chart feature loaders, canvas fallback layout and spatial effectiveData memo', () => {
  it('resets optional feature loader states to idle on demand drop, disconnect and renderer switch', async () => {
    const coreMod = (await loadChartJs())!;
    const el = document.createElement('lr-chart') as LyraChart;
    type LoaderResult = { kind: 'feature-unavailable'; mod: typeof coreMod };
    type FeatureInternals = {
      loadLibrary: (withZoom: boolean) => Promise<typeof coreMod | null>;
      loadZoomFeature: () => Promise<LoaderResult>;
      loadDataLabelsFeature: () => Promise<LoaderResult>;
      loadAnnotationFeature: () => Promise<LoaderResult>;
      zoomFeatureState: string;
      dataLabelsFeatureState: string;
      annotationFeatureState: string;
      syncRenderer(): void;
    };
    const internals = el as unknown as FeatureInternals;
    let resolveCore!: (value: typeof coreMod | null) => void;
    let resolveZoom!: (value: LoaderResult) => void;
    let resolveDataLabels!: (value: LoaderResult) => void;
    let resolveAnnotations!: (value: LoaderResult) => void;
    let zoomCalls = 0;
    let dataLabelsCalls = 0;
    let annotationCalls = 0;
    internals.loadLibrary = () => new Promise(resolve => { resolveCore = resolve; });
    internals.loadZoomFeature = () => {
      zoomCalls += 1;
      return new Promise(resolve => { resolveZoom = resolve; });
    };
    internals.loadDataLabelsFeature = () => {
      dataLabelsCalls += 1;
      return new Promise(resolve => { resolveDataLabels = resolve; });
    };
    internals.loadAnnotationFeature = () => {
      annotationCalls += 1;
      return new Promise(resolve => { resolveAnnotations = resolve; });
    };
    el.zoomable = true;
    el.dataLabels = true;
    el.annotations = [{ axis: 'y', value: 1 }];
    document.body.append(el);
    try {
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['loading', 'loading', 'loading']);

      el.zoomable = false;
      el.dataLabels = false;
      el.annotations = [];
      resolveZoom({ kind: 'feature-unavailable', mod: coreMod });
      resolveDataLabels({ kind: 'feature-unavailable', mod: coreMod });
      resolveAnnotations({ kind: 'feature-unavailable', mod: coreMod });
      await aTimeout(0);
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['idle', 'idle', 'idle']);

      el.zoomable = true;
      el.dataLabels = true;
      el.annotations = [{ axis: 'y', value: 2 }];
      resolveCore(coreMod);
      await waitUntil(
        () => zoomCalls === 2 && dataLabelsCalls === 2 && annotationCalls === 2,
        'optional features requested again after resetting to idle',
      );
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['loading', 'loading', 'loading']);

      el.remove();
      await aTimeout(0);
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['idle', 'idle', 'idle']);

      document.body.append(el);
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['loading', 'loading', 'loading']);
      Object.defineProperty(el, 'usesChartJs', { configurable: true, get: () => false });
      internals.syncRenderer();
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['idle', 'idle', 'idle']);
    } finally {
      Reflect.deleteProperty(el, 'usesChartJs');
      el.remove();
    }
  });

  it('omits data-legend-position while canvasUnavailable so the error surface spans full width', async () => {
    const original = HTMLCanvasElement.prototype.getContext;
    const el = document.createElement('lr-chart') as LyraChart;
    el.legendPosition = 'right';
    el.labels = ['Jan'];
    el.datasets = [{ label: 'Sales', data: [10] }];
    try {
      HTMLCanvasElement.prototype.getContext = (() => null) as typeof original;
      document.body.append(el);
      await waitUntil(
        () => el.shadowRoot?.querySelector('[part="error"]') !== null,
        'canvas unavailable fallback rendered',
        { timeout: 5000 },
      );
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-legend-position')).to.equal(false);

      HTMLCanvasElement.prototype.getContext = original;
      el.datasets = [{ label: 'Sales', data: [20] }];
      await waitUntil(() => el.chart !== undefined, 'canvas recovered', { timeout: 5000 });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('data-legend-position')).to.equal('inline-end');
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
      el.remove();
    }
  });

  it('memoizes effectiveData in spatial mode and clears the cache on spatial updates and disconnect', async () => {
    const points = [
      { id: 'p1', seriesId: 's1', sourceIndex: 0, x: 1, y: 2 },
      { id: 'p2', seriesId: 's1', sourceIndex: 1, x: 8, y: 9 },
    ];
    const source: LyraSpatialChartSource = {
      kind: 'spatial',
      revision: 1,
      count: 2,
      bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
      series: [{ id: 's1', label: 'Series 1' }],
      getPoint: (id) => points.find((point) => point.id === id) ?? null,
      query: ({ bounds }) => {
        const matched = points.filter(
          (point) => point.x >= bounds.minX && point.x <= bounds.maxX && point.y >= bounds.minY && point.y <= bounds.maxY,
        );
        return {
          matchedCount: matched.length,
          points: matched,
          bins: matched.length ? [{ bounds, count: matched.length }] : [],
        };
      },
    };
    const el = await fixture<LyraChart>(html`<lr-chart type="scatter" without-animation .preparedData=${source}></lr-chart>`);
    const internals = el as unknown as {
      spatialActive: boolean;
      spatial?: { loading: boolean };
      spatialEffective?: unknown;
      effectiveData(): { labels: unknown[]; datasets: { data?: unknown[] }[] };
      dataTableSample(effective?: unknown): unknown;
    };
    await waitUntil(
      () => el.chart !== undefined && internals.spatialActive && internals.spatial?.loading === false,
      'spatial chart rendered',
      { timeout: 5000 },
    );
    await el.updateComplete;

    const first = internals.effectiveData();
    const second = internals.effectiveData();
    expect(first === second).to.equal(true);
    expect(Object.isFrozen(first)).to.equal(true);
    expect(Object.isFrozen(first.labels)).to.equal(true);
    expect(Object.isFrozen(first.datasets)).to.equal(true);
    expect(Object.isFrozen(first.datasets[0])).to.equal(true);
    expect(Object.isFrozen(first.datasets[0]!.data)).to.equal(true);
    expect(internals.dataTableSample(first) === internals.dataTableSample(second)).to.equal(true);

    el.viewport = { minX: 0, maxX: 5, minY: 0, maxY: 5 };
    await waitUntil(() => internals.spatial?.loading === false, 'spatial viewport settled', { timeout: 5000 });
    await el.updateComplete;
    const afterViewport = internals.effectiveData();
    expect(afterViewport === first).to.equal(false);
    expect(afterViewport.datasets[0]!.data!.length).to.equal(1);
    expect(internals.effectiveData() === afterViewport).to.equal(true);

    el.remove();
    await aTimeout(0);
    expect(internals.spatialEffective === undefined).to.equal(true);
  });
});
