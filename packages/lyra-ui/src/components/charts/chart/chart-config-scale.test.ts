import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart } from '../../lr-chart.js';
import { loadChartAndZoom } from './chart-feature-loader.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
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

it('forwards borderRadius and maxBarThickness on bar series and formats y2 via y2ValueFormatter and axis arg', async () => {
  const el = (await fixture(html`
    <lr-chart
      type="bar"
      with-data-table
      style="--lr-chart-legend-margin-block-start: 14px;"
      .labels=${['Q1', 'Q2']}
      .datasets=${[
        { label: 'Units', data: [10, 20], borderRadius: { topLeft: 4, topRight: 4 }, maxBarThickness: 28 },
        { label: 'Rate', type: 'line', axis: 'y2', data: [0.5, 0.75] },
      ]}
    ></lr-chart>
  `)) as LyraChart;
  const seenAxes: Array<string | undefined> = [];
  el.valueFormatter = (value, _ctx, axis) => {
    seenAxes.push(axis);
    return `${value}u`;
  };
  el.y2ValueFormatter = (value) => `${Math.round(value * 100)}%`;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const config = (el as any).buildConfig();
  expect(config.data.datasets[0].borderRadius).to.deep.equal({ topLeft: 4, topRight: 4 });
  expect(config.data.datasets[0].maxBarThickness).to.equal(28);
  expect(config.options.scales.y.ticks.callback(10)).to.equal('10u');
  expect(config.options.scales.y2.ticks.callback(0.5)).to.equal('50%');
  expect(seenAxes).to.include('y');

  const cells = [...el.shadowRoot!.querySelectorAll('tbody td')].map((td) => td.textContent?.trim());
  expect(cells).to.deep.equal(['10u', '50%', '20u', '75%']);
  const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
  expect(getComputedStyle(legend).marginTop).to.equal('14px');

  // Clearing y2ValueFormatter routes y2 through valueFormatter with axis === 'y2'.
  el.y2ValueFormatter = undefined;
  await el.updateComplete;
  const fallbackConfig = (el as any).buildConfig();
  seenAxes.length = 0;
  expect(fallbackConfig.options.scales.y2.ticks.callback(0.5)).to.equal('0.5u');
  expect(seenAxes).to.include('y2');
});

it('suppresses default hover outlines on non-interactive chart canvases', async () => {
  const el = (await fixture(html`
    <lr-chart
      without-tooltip
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Static', data: [3, 6] }]}
    ></lr-chart>
  `)) as LyraChart;
  await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');
  const canvas = el.shadowRoot!.querySelector<HTMLElement>('[part="canvas"]')!;
  expect(canvas.hasAttribute('data-non-interactive')).to.equal(true);
  try {
    await hoverUntilMatched(canvas, 'canvas never hovered');
    expect(getComputedStyle(canvas).outlineStyle).to.equal('none');
  } finally {
    await resetMouse();
  }

  // Re-enabling tooltip makes the canvas interactive unless events: [] disables pointer events.
  el.withoutTooltip = false;
  await el.updateComplete;
  expect(canvas.hasAttribute('data-non-interactive')).to.equal(false);
  el.config = { options: { events: [] } };
  await el.updateComplete;
  expect(canvas.hasAttribute('data-non-interactive')).to.equal(true);
});
