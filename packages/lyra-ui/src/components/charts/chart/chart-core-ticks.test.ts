import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart } from '../../lr-chart.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { announcementTexts, mediaQueryList } from '../../../../test/chart-fixtures.js';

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
