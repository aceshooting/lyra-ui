import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { seriesPalette, LyraChart } from '../../lr-chart.js';
import { loadChartAndZoom, loadChartJsWithZoomResult } from './chart-feature-loader.js';
import { loadChartJs } from './chart-core-loader.js';
import type { LyraSkeleton } from '../../overlays/skeleton/skeleton.class.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { announcementSink, announcementTexts, mediaQueryList } from '../../../../test/chart-fixtures.js';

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
