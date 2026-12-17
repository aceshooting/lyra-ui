import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart } from '../../lr-chart.js';
import { loadChartJsWithDataLabelsResult, loadChartJsWithZoomResult } from './chart-feature-loader.js';
import { loadChartJs } from './chart-core-loader.js';
import { type AnnouncementSinkController } from '../../../internal/announcer.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mediaQueryList } from '../../../../test/chart-fixtures.js';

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
