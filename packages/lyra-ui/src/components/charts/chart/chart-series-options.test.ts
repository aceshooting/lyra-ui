import { setForcedColors } from '../../../../test/wtr-media.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart } from '../../lr-chart.js';
import { loadChartJsWithZoomResult } from './chart-feature-loader.js';
import { loadChartJs } from './chart-core-loader.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { announcementTexts } from '../../../../test/chart-fixtures.js';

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
