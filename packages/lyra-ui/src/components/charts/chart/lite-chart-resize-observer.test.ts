import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, BAR_LABELS, BAR_DATASETS } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

it('re-renders when the tick formatter callback is replaced by reference', async () => {
  const first = (value: number) => `first-${value}`;
  const second = (value: number) => `second-${value}`;
  const el = await mount(html`<lr-lite-chart
    .labels=${['a', 'b']}
    .datasets=${[{ label: 'S', data: [10, 20] }]}
    .tickFormat=${first}
  ></lr-lite-chart>`);

  expect(el.shadowRoot!.textContent).to.include('first-');
  el.tickFormat = second;
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('second-');
  expect(el.shadowRoot!.textContent).to.not.include('first-');
});

it('re-renders when the bar position callback is replaced by reference', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['a']}
    .datasets=${[{ label: 'S', data: [10] }]}
    .barX=${() => 40}
  ></lr-lite-chart>`);

  const before = Number(el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('x'));
  el.barX = () => 140;
  await el.updateComplete;
  const after = Number(el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('x'));
  expect(after).to.not.equal(before);
});

it('draws a bar from the axis lo, not the domain zero, without the zero baseline', async () => {
  const el = (await fixture(
    // This property binding exercises the same branch as the explicit
    // `without-zero-baseline` attribute covered above.
    html`<lr-lite-chart type="bar" .withoutZeroBaseline=${true} .labels=${['a']} .datasets=${[{ label: 's', data: [95] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  el.style.setProperty('--lr-chart-height', '200px');
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 400;
  (el as unknown as { plotHeight: number }).plotHeight = 200;
  await el.updateComplete;
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const y = Number(rect.getAttribute('y'));
  const height = Number(rect.getAttribute('height'));
  // The bar's bottom edge (y + height) must sit at the plot's own bottom
  // edge (the axis lo), not overshoot past it.
  const plotBottom = 8 + (200 - 8 - 20); // PAD_TOP + plotH, mirrors render()'s own math
  expect(y + height).to.be.at.most(plotBottom + 0.5);
});

it('draws a bar from the axis hi, not the domain zero, without the zero baseline when every value is negative', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .withoutZeroBaseline=${true} .labels=${['a']} .datasets=${[{ label: 's', data: [-95] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 400;
  (el as unknown as { plotHeight: number }).plotHeight = 200;
  await el.updateComplete;
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const y = Number(rect.getAttribute('y'));
  // The bar's top edge (y) must sit at the plot's own top edge (the axis
  // hi, which is negative and close to -95 here), not overshoot above it
  // into negative/off-plot territory the way clamping to a literal 0
  // baseline would (0 is way above this all-negative domain's hi).
  const plotTop = 8; // PAD_TOP, mirrors render()'s own math
  expect(y).to.be.at.least(plotTop - 0.5);
});

it('centers each category label on its own bar group instead of a line-endpoint position', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['x', 'y', 'z']} .datasets=${[{ label: 's', data: [1, 2, 3] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bars = Array.from(el.shadowRoot!.querySelectorAll('[part="bar"]')) as SVGRectElement[];
  const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="axis-label"]')).filter(
    (n) => !n.hasAttribute('y1'), // exclude gridline text reuse if any
  ) as SVGTextElement[];
  const firstBarCenter = Number(bars[0]!.getAttribute('x')) + Number(bars[0]!.getAttribute('width')) / 2;
  const firstLabelX = Number(labels.find((l) => l.textContent === 'x')!.getAttribute('x'));
  expect(Math.abs(firstBarCenter - firstLabelX)).to.be.lessThan(1);
});

it('breaks the line at a null value instead of bridging across it', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="line" .labels=${['a', 'b', 'c']} .datasets=${[{ label: 's', data: [1, null, 3] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  // Two "M" (moveto) commands means two disjoint segments -- a single M
  // followed by only L commands would mean the null was bridged.
  expect((path.getAttribute('d')!.match(/M/g) ?? []).length).to.equal(2);
});

it('breaks the line at multiple disjoint null gaps, producing one M per segment', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="line"
      .labels=${['a', 'b', 'c', 'd', 'e']}
      .datasets=${[{ label: 's', data: [1, null, 3, null, 5] }]}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  // Three disjoint single-point segments -> three M commands, zero L commands
  // (a lone point can't have a line drawn to/from it).
  const d = path.getAttribute('d')!;
  expect((d.match(/M/g) ?? []).length).to.equal(3);
  expect((d.match(/L/g) ?? []).length).to.equal(0);
});

it('renders no invalid/NaN geometry when every value is non-finite', async () => {
  const el = await mount(
    html`<lr-lite-chart type="line" .labels=${['a']} .datasets=${[{ label: 's', data: [NaN] }]}></lr-lite-chart>`,
  );
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  expect(path.getAttribute('d') ?? '').to.not.include('NaN');
});

it('excludes a non-finite (Infinity/NaN) value from the line path and its points, same as null', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="line"
      .labels=${['a', 'b', 'c']}
      .datasets=${[{ label: 's', data: [1, Infinity, 3] }]}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  const d = path.getAttribute('d')!;
  expect(d).to.not.include('Infinity');
  expect((d.match(/M/g) ?? []).length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(2);
});

it('excludes a non-finite (NaN) bar value, same as null, without throwing', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="bar"
      .labels=${['a', 'b']}
      .datasets=${[{ label: 's', data: [NaN, 4] }]}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const rects = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(rects.length).to.equal(1);
});

it('withholds fit-mode geometry until its first ResizeObserver measurement', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class FakeResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;

  try {
    const el = (await fixture(
      html`<lr-lite-chart
        type="bar"
        style="width: 320px"
        .labels=${['a', 'b']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
      ></lr-lite-chart>`,
    )) as LyraLiteChart;
    await el.updateComplete;

    expect(callbacks.length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="axis-label"]').length).to.equal(0);

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 320, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).to.equal('0 0 320 280');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]').length).to.be.greaterThan(0);
    expect(categoryAxisLabels(el).length).to.equal(2);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('keeps the hydrated fallback nodes until fit measurement has a usable size', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class FakeResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;

  try {
    const host = (await fixture(html`<div></div>`)) as HTMLDivElement;
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    el.labels = ['a', 'b'];
    el.datasets = [{ label: 's', data: [1, 2] }];
    // An already-open shadow root is the parser-visible signal that LyraElement uses for a
    // declarative-shadow-DOM hydration mount.
    el.attachShadow({ mode: 'open' });
    host.append(el);
    await el.updateComplete;

    expect(callbacks.length).to.equal(1);
    expect(el.shadowRoot!.querySelector('svg')?.getAttribute('viewBox')).to.equal('0 0 400 200');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(2);
    expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]')).to.have.length.greaterThan(0);

    const [bar] = el.shadowRoot!.querySelectorAll('[part="bar"]');
    const [tick] = el.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="y"]');
    const chart = el as unknown as { fitMeasurementAvailable: boolean };
    await waitUntil(() => chart.fitMeasurementAvailable, 'the browser measurement seed ran');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bar"]') === bar).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="axis-label"][data-axis="y"]') === tick).to.equal(true);

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 0, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bar"]') === bar).to.equal(true);

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 320, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('svg')?.getAttribute('viewBox')).to.equal('0 0 320 280');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(2);
    expect(el.shadowRoot!.querySelector('[part="bar"]') === bar).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="axis-label"][data-axis="y"]') === tick).to.equal(true);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('fits axis titles/category labels only once per ResizeObserver delivery, from updated() after Lit re-renders — not a second, redundant pass against the still-stale pre-render geometry inside the callback itself', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class FakeResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;

  try {
    const el = (await fixture(
      html`<lr-lite-chart
        type="bar"
        style="width: 320px"
        y-label="Revenue"
        .labels=${['a', 'b']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
      ></lr-lite-chart>`,
    )) as LyraLiteChart;
    await el.updateComplete;
    // First delivery only escapes `awaitingFitMeasurement()` (no axis-title exists yet to fit
    // against) — settle it before spying so the spy only observes the SECOND delivery, the one
    // that fits real, already-rendered axis-title geometry.
    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 320, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="axis-title"]')).to.exist;

    const priv = el as unknown as Record<string, (() => void) | undefined>;
    const originalFitAxisTitles = (priv['fitAxisTitles'] as () => void).bind(el);
    const originalFitCategoryLabels = (priv['fitCategoryLabels'] as () => void).bind(el);
    let axisTitleCalls = 0;
    let categoryLabelCalls = 0;
    priv['fitAxisTitles'] = () => {
      axisTitleCalls++;
      originalFitAxisTitles();
    };
    priv['fitCategoryLabels'] = () => {
      categoryLabelCalls++;
      originalFitCategoryLabels();
    };

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 200, blockSize: 150 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    // updated() (which runs once Lit has re-rendered `data-title-extent` against the real new
    // plotWidth/plotHeight) always fits exactly once per delivery. A second, synchronous call
    // from inside the ResizeObserver callback itself -- before that re-render lands -- would
    // measure against the previous frame's still-stale geometry and is pure redundant work.
    expect(axisTitleCalls).to.equal(1);
    expect(categoryLabelCalls).to.equal(1);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('re-arms the ResizeObserver on reconnect after a disconnect, so a resize still triggers a re-render', async () => {
  // A real browser's ResizeObserver notification timing across a
  // synchronous disconnect+reconnect is inherently racy in headless test
  // runs (the entry delivery is scheduled by the UA, not deterministic
  // microtask ordering), so this spies on the real ResizeObserver
  // constructor/observe instead of waiting on real layout timing -- it
  // still exercises the real class (via `extends`), just records calls.
  const observeCalls: Element[] = [];
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class SpyResizeObserver extends OriginalRO {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      callbacks.push(callback);
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      observeCalls.push(target);
      super.observe(target, options);
    }
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = SpyResizeObserver;

  try {
    const el = (await fixture(
      html`<lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`,
    )) as LyraLiteChart;
    const svgEl = el.shadowRoot!.querySelector('svg')!;

    // First mount: connectedCallback() cannot create the observer while svgEl is still absent, so
    // firstUpdated() creates and arms it -- exactly one observe() call, on the real <svg>.
    expect(observeCalls.length).to.equal(1);
    expect((observeCalls[0]) === (svgEl)).to.equal(true);

    const parent = el.parentNode!;
    parent.removeChild(el);
    // A genuine disconnect disconnects the old observer a microtask later; a same-task move keeps it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    parent.appendChild(el); // connectedCallback() re-creates + re-observes

    // Re-arming on reconnect: a *second* observe() call, still targeting the
    // same underlying <svg> (Lit's shadow root/DOM survives a disconnect, so
    // svgEl is already populated by the time connectedCallback() runs here --
    // unlike on first mount).
    expect(observeCalls.length).to.equal(2);
    expect((observeCalls[1]) === (svgEl)).to.equal(true);

    // Prove it's not just "observe() was called" theater: feed the *new*
    // (post-reconnect) observer's callback a synthetic resize entry, the way
    // the browser would after a real layout change, and confirm it actually
    // re-renders (plotWidth/plotHeight update, moving the viewBox).
    const viewBoxBefore = svgEl.getAttribute('viewBox');
    const latestCallback = callbacks[callbacks.length - 1];
    latestCallback!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 321, blockSize: 123 }] } as unknown as ResizeObserverEntry],
      new OriginalRO(() => {}),
    );
    await el.updateComplete;
    const viewBoxAfter = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox');
    expect(viewBoxAfter).to.equal('0 0 321 123');
    expect(viewBoxAfter).to.not.equal(viewBoxBefore);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('armResizeObserver() is a no-op when called again for the same already-armed document/target (e.g. a duplicate connectedCallback)', async () => {
  const el = await mount(html`<lr-lite-chart .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
  const priv = el as unknown as { resizeObserver?: ResizeObserver };
  const before = priv.resizeObserver;
  expect(before).to.exist;
  // Still connected, same document, same <svg> target -- connectedCallback() (which calls
  // armResizeObserver()) firing again must recognize the existing observer instead of tearing it
  // down and recreating it.
  el.connectedCallback();
  expect(priv.resizeObserver).to.equal(before);
});

it('tolerates a realm with no ResizeObserver constructor instead of throwing', async () => {
  const OriginalRO = window.ResizeObserver;
  (window as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver = undefined;
  try {
    const el = (await fixture(
      html`<lr-lite-chart .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`,
    )) as LyraLiteChart;
    await el.updateComplete;
    expect((el as unknown as { resizeObserver?: ResizeObserver }).resizeObserver).to.be.undefined;
    expect(el.shadowRoot!.querySelector('svg')?.getAttribute('viewBox')).to.equal('0 0 400 200');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('constructs its resize observer in the adopted owner realm and ignores its stale callback', async () => {
  const el = (await fixture(
    html`<lr-lite-chart .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  await el.updateComplete;
  el.remove();
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error('The iframe realm was unavailable.');
  }
  const originalResizeObserver = frameWindow.ResizeObserver;
  let chartCallback: ResizeObserverCallback | undefined;
  let disconnects = 0;
  class OwnerResizeObserver implements ResizeObserver {
    private readonly callback: ResizeObserverCallback;
    private observesChart = false;
    constructor(callback: ResizeObserverCallback) { this.callback = callback; }
    observe(target: Element): void {
      if (target === el.shadowRoot!.querySelector('svg')) {
        this.observesChart = true;
        chartCallback = this.callback;
      }
    }
    unobserve(): void {}
    disconnect(): void { if (this.observesChart) disconnects += 1; }
  }
  frameWindow.ResizeObserver = OwnerResizeObserver;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(chartCallback, 'the adopted owner constructs and arms the chart observer').to.be.a('function');
    const before = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox');
    const staleCallback = chartCallback!;

    document.adoptNode(el);
    expect(disconnects, 'adoption disconnects the previous realm observer').to.equal(1);
    staleCallback(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 999, blockSize: 777 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox'),
      'the stale callback cannot update adopted chart geometry',
    ).to.equal(before);
  } finally {
    frameWindow.ResizeObserver = originalResizeObserver;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    iframe.remove();
  }
});

// --- layout="scroll" -------------------------------------------------------

it('layout="scroll" gives every bar a fixed width and lets the plot exceed the host width via horizontal scroll', async () => {
  const labels = Array.from({ length: 30 }, (_, i) => `C${i}`);
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    style="width: 120px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map((_, i) => i + 1) }]}
  ></lr-lite-chart>`);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  expect(getComputedStyle(base).overflowX).to.equal('auto');
  const hostWidth = el.getBoundingClientRect().width;
  const svgWidth = svgEl.getBoundingClientRect().width;
  expect(hostWidth).to.be.closeTo(120, 2);
  // 30 categories * the default 32px barWidth alone is already ~960px, far
  // past the 120px host -- proves the plot isn't squeezed to fit.
  expect(svgWidth).to.be.greaterThan(hostWidth + 100);
  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(bars.length).to.equal(30);
  // Single dataset: bar width = slot(32) * (1 - BAR_GROUP_GAP(0.2)) = 25.6.
  expect(Number(bars[0]!.getAttribute('width'))).to.be.closeTo(25.6, 0.5);
});

it('barWidth (attribute "bar-width") sets the fixed per-bar width used by layout="scroll"', async () => {
  const labels = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    bar-width="50"
    style="width: 80px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map(() => 1) }]}
  ></lr-lite-chart>`);
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  const viewBoxW = Number(svgEl.getAttribute('viewBox')!.split(' ')[2]);
  // w = plotX(36, no yLabel) + n(8)*barWidth(50) + PAD_RIGHT(8) = 444.
  expect(viewBoxW).to.be.closeTo(444, 0.5);
});

it('falls back to the 32px default barWidth when the bar-width attribute is non-finite, instead of a NaN slot width', async () => {
  const labels = ['a', 'b'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    bar-width="not-a-number"
    style="width: 80px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map(() => 1) }]}
  ></lr-lite-chart>`);
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  const viewBoxW = Number(svgEl.getAttribute('viewBox')!.split(' ')[2]);
  // w = plotX(36, no yLabel) + n(2)*barWidth(32, the default fallback) + PAD_RIGHT(8) = 108.
  expect(viewBoxW).to.be.closeTo(108, 0.5);
  expect(svgEl.getAttribute('viewBox')).to.not.contain('NaN');
});

it('clamps a negative barWidth to 0 instead of a negative slot width, without throwing', async () => {
  const labels = ['a', 'b'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    style="width: 80px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map(() => 1) }]}
  ></lr-lite-chart>`);
  el.barWidth = -10;
  await el.updateComplete;
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  const viewBoxW = Number(svgEl.getAttribute('viewBox')!.split(' ')[2]);
  // w = plotX(36) + n(2)*barWidth(clamped to 0) + PAD_RIGHT(8) = 44.
  expect(viewBoxW).to.be.closeTo(44, 0.5);
  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  for (const bar of bars) {
    expect(Number(bar.getAttribute('width'))).to.be.at.least(0);
    expect(bar.getAttribute('width')).to.not.contain('NaN');
  }
});

it('caps an extreme finite scroll barWidth before it reaches SVG viewBox or inline-size', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    .barWidth=${Number.MAX_VALUE}
    .labels=${['first', 'last']}
    .datasets=${[{ label: 'S', data: [1, 2] }]}
  ></lr-lite-chart>`);
  const svg = el.shadowRoot!.querySelector('svg')!;
  const viewBox = svg.getAttribute('viewBox')!;
  const inlineSize = svg.getAttribute('style')!;
  expect(viewBox).to.not.match(/(?:NaN|Infinity)/);
  expect(inlineSize).to.not.match(/(?:NaN|Infinity)/);
  expect(Number(viewBox.split(' ')[2])).to.be.at.most(1_000_000 + 36 + 8);
});

it('keeps bars and their axis labels aligned in layout="scroll" (no drift between the two width models)', async () => {
  const labels = ['x', 'y', 'z', 'w', 'v'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    style="width: 60px"
    .labels=${labels}
    .datasets=${[{ label: 's', data: [1, 2, 3, 4, 5] }]}
  ></lr-lite-chart>`);
  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  const axisLabels = [...categoryAxisLabels(el)] as SVGTextElement[];
  const firstBarCenter = Number(bars[0]!.getAttribute('x')) + Number(bars[0]!.getAttribute('width')) / 2;
  const firstLabelX = Number(axisLabels.find((l) => l.textContent === 'x')!.getAttribute('x'));
  expect(Math.abs(firstBarCenter - firstLabelX)).to.be.lessThan(1);
});

it('layout="fit" (the default) leaves the svg without an inline width override and the base container non-scrollable, unchanged from before layout existed', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(el.layout).to.equal('fit');
  expect(el.getAttribute('layout')).to.equal('fit'); // reflected attribute
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  expect(svgEl.hasAttribute('style')).to.be.false;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).overflowX).to.equal('visible');
});
