import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart } from '../../lr-chart.js';
import { loadChartJs } from './chart-core-loader.js';
import type { LyraSkeleton } from '../../overlays/skeleton/skeleton.class.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { announcementSink, announcementTexts } from '../../../../test/chart-fixtures.js';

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
