import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { forcedColorsMatchMedia } from '../../../../test/chart-forced-colors-media.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';

// Grouped charts import this on first use; loading it here keeps a slow host out of the waits below.
before(async () => { await import('./chart-sync.js'); });

const HOUR = 3_600_000;

async function mount(template: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const chart = await fixture<LyraLiteChart>(template);
  await waitUntil(() => {
    const sized = chart as unknown as { plotWidth: number; plotHeight: number };
    return sized.plotWidth > 0 && sized.plotHeight > 0;
  });
  await chart.updateComplete;
  return chart;
}

function prepared(sources: { id: string; points: (readonly [number, number | null])[] }[]) {
  return prepareLyraSeriesData(sources.map(({ id, points }) => ({
    id,
    label: id,
    input: {
      count: points.length,
      revision: 1,
      read: (start: number, count: number) =>
        points.slice(start, start + count).map(([x, y]) => ({ x: x * HOUR, y })),
    },
  })));
}

describe('lr-lite-chart coverage backfill', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('handles log scale edge domains, narrow relative spans, degenerate bounds, and huge finite spans', async () => {
    // Log scale with narrow positive domain (without-zero-baseline -> relativeSpan <= 1, log1p path).
    const narrow = await mount(html`<lr-lite-chart
      style="width: 420px"
      scale-type="log"
      without-zero-baseline
      .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'Narrow', data: [100, 110, 120] }]}
    ></lr-lite-chart>`);
    expect(narrow.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);

    // Log scale with zero lower bound (bottom = top / 10) and equal/non-positive degenerate bounds.
    const zeroFloor = await mount(html`<lr-lite-chart
      style="width: 420px"
      scale-type="log"
      .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'Zero', data: [0, 25, 100] }]}
    ></lr-lite-chart>`);
    expect(zeroFloor.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);

    zeroFloor.withoutZeroBaseline = true;
    zeroFloor.datasets = [{ label: 'Flat', data: [50, 50, 50] }];
    await zeroFloor.updateComplete;
    expect(zeroFloor.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);

    zeroFloor.datasets = [{ label: 'Negative', data: [-20, -10, 0] }];
    await zeroFloor.updateComplete;
    expect(zeroFloor.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);

    // Extreme finite values whose difference overflows to Infinity (scaledSpan path in domainFraction).
    const huge = Number.MAX_VALUE / 2;
    const wide = await mount(html`<lr-lite-chart
      style="width: 420px"
      .labels=${['Neg', 'Mid', 'Pos']}
      .datasets=${[{ label: 'Extreme', data: [-huge, 0, huge] }]}
    ></lr-lite-chart>`);
    expect(wide.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);
  });

  it('renders sqrt, stacked sqrt, and stacked log bars with positive, negative, zero, and zoomed ranges', async () => {
    // Non-stacked sqrt with positive and negative values.
    const sqrtBar = await mount(html`<lr-lite-chart
      style="width: 420px"
      scale-type="sqrt"
      .labels=${['Pos', 'Neg', 'Zero']}
      .datasets=${[{ label: 'S', data: [25, -16, 0] }]}
    ></lr-lite-chart>`);
    expect(sqrtBar.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(3);

    // Stacked sqrt with mixed positive/negative segments, skipZero, and zoomed xRange.
    const stackedSqrt = await mount(html`<lr-lite-chart
      style="width: 480px"
      scale-type="sqrt"
      stacked
      skip-zero
      zoomable
      data-table-toggle
      .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
      .datasets=${[
        { label: 'North', data: [10, -8, 0, 20] },
        { label: 'South', data: [15, -12, null, 5] },
      ]}
    ></lr-lite-chart>`);
    expect(stackedSqrt.shadowRoot!.querySelectorAll('[part="bar"]').length).to.be.greaterThan(0);

    // Zoom into Q2..Q4 so stacked domain extent runs over a zoomed window.
    stackedSqrt.xRange = { startIndex: 1, endIndex: 3 };
    await stackedSqrt.updateComplete;
    expect(stackedSqrt.shadowRoot!.querySelectorAll('[part="bar"]').length).to.be.greaterThan(0);

    // Open data table on stacked multi-series chart to cover tableTotalAt (with null/finite entries).
    const toggle = stackedSqrt.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
    toggle.click();
    await stackedSqrt.updateComplete;
    expect(stackedSqrt.shadowRoot!.querySelectorAll('[part="table"] tbody tr').length).to.equal(3);

    // Stacked log bar chart.
    const stackedLog = await mount(html`<lr-lite-chart
      style="width: 420px"
      scale-type="log"
      stacked
      .labels=${['A', 'B']}
      .datasets=${[
        { label: 'One', data: [10, 100] },
        { label: 'Two', data: [20, 50] },
      ]}
    ></lr-lite-chart>`);
    expect(stackedLog.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(4);
  });

  it('renders forced-colors SVG pattern fills on bars', async () => {
    const original = window.matchMedia;
    window.matchMedia = forcedColorsMatchMedia(original);
    try {
      const chart = await mount(html`<lr-lite-chart
        style="width: 420px"
        with-legend
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Series', data: [4, 8] }]}
      ></lr-lite-chart>`);
      const bar = chart.shadowRoot!.querySelector('[part="bar"]')!;
      expect(bar.getAttribute('fill')).to.match(/^url\(#/);
      const swatch = chart.shadowRoot!.querySelector('[part="legend-swatch"]')!;
      expect(swatch.hasAttribute('data-encoding')).to.equal(true);
    } finally {
      window.matchMedia = original;
    }
  });

  it('handles prepared series revealSourcePoint success/failure, visible data list, throwing seriesColors, and time-comparison CTM edge cases', async () => {
    const baseData = await prepared([
      { id: 'obs', points: [[0, 2], [2, null], [3, 4], [4, 6]] },
    ]);
    const throwingColors = {
      [Symbol.iterator]() {
        throw new Error('bad iterable');
      },
    } as unknown as readonly (readonly [string, string])[];

    const barSeries = await mount(html`<lr-lite-chart
      style="width: 480px"
      type="bar"
      null-style="gap-mark"
      data-table-toggle
      .preparedData=${baseData}
      .seriesColors=${throwingColors}
    ></lr-lite-chart>`);
    expect(barSeries.shadowRoot!.querySelectorAll('[part="bar"]').length).to.be.greaterThan(0);

    // Toggle visible data list to exercise dataListItems with visible=true (markListItem) and series gap loop.
    const toggle = barSeries.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;
    toggle.click();
    await barSeries.updateComplete;
    const listItems = barSeries.shadowRoot!.querySelectorAll('[part="data-list"] li');
    expect(listItems.length).to.be.greaterThan(2);

    // Rejecting getPoint exercises revealSourcePoint catch + finally path.
    const failingData = {
      ...baseData,
      getPoint: async () => { throw new Error('network'); },
    };
    barSeries.preparedData = failingData;
    await barSeries.updateComplete;
    const failed = await barSeries.revealSourcePoint({ seriesId: 'obs', sourceIndex: 2 });
    expect(failed).to.equal(false);
    expect(barSeries.shadowRoot!.textContent).to.include('unavailable');

    // Prepared line with timeComparison: cover null getScreenCTM, singular getScreenCTM, and single-instant band.
    const single = await prepared([
      { id: 'lo', points: [[10, 1]] },
      { id: 'hi', points: [[10, 5]] },
    ]);
    const lineChart = await mount(html`<lr-lite-chart
      style="width: 480px"
      type="line"
      time-axis="hour"
      lang="en"
      .preparedData=${single}
      .timeComparison=${{ bands: [{ lower: 'lo', upper: 'hi', label: 'Band' }] }}
    ></lr-lite-chart>`);
    const svg = lineChart.shadowRoot!.querySelector('svg')!;
    const origCtm = svg.getScreenCTM.bind(svg);

    // Case 1: getScreenCTM returns null.
    svg.getScreenCTM = () => null;
    svg.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50, bubbles: true }));
    await lineChart.updateComplete;
    const readout = lineChart.shadowRoot!.querySelector<HTMLOutputElement>('[part="time-readout"]')!;
    expect(readout.textContent).to.equal('');

    // Case 2: getScreenCTM returns singular (non-invertible) matrix.
    svg.getScreenCTM = () => new DOMMatrix([0, 0, 0, 0, 0, 0]);
    svg.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 50, bubbles: true }));
    await lineChart.updateComplete;
    expect(readout.textContent).to.equal('');

    // Restore CTM and test valid pointermove + custom timeComparison format returning undefined (fallback label).
    svg.getScreenCTM = origCtm;
    lineChart.timeComparison = {
      bands: [{ lower: 'lo', upper: 'hi', label: 'Band' }],
      format: () => undefined as unknown as string,
    };
    await lineChart.updateComplete;
    const rect = svg.getBoundingClientRect();
    svg.dispatchEvent(new PointerEvent('pointermove', {
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      bubbles: true,
    }));
    await lineChart.updateComplete;
    expect(readout.textContent).to.include('lo');

    // Prepared series with empty samples hits empty domains path in renderCalendarTicks.
    const emptySeries = await prepared([{ id: 'empty', points: [] }]);
    lineChart.preparedData = emptySeries;
    await lineChart.updateComplete;
    expect(lineChart.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="x"]').length).to.equal(0);
    // Pointer move when comparisonBounds is unset.
    svg.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 10, bubbles: true }));
    await lineChart.updateComplete;
  });

  it('exercises overview keyboard controls, pointer drag, track click, null/flat sparklines, and zoom reset focus recovery', async () => {
    const labels = Array.from({ length: 12 }, (_, i) => (i === 0 ? ' ' : `Cat ${i + 1}`));
    const chart = await mount(html`<lr-lite-chart
      style="width: 520px"
      zoomable
      with-overview
      .labels=${labels}
      .datasets=${[{ label: 'Series', data: [5, 5, null, 5, 5, 5, null, 5, 5, 5, 5, 5] }]}
    ></lr-lite-chart>`);

    // resetZoom when not zoomed is a no-op.
    chart.resetZoom();
    await chart.updateComplete;
    expect(chart.xRange).to.equal(null);

    const root = chart.shadowRoot!;
    const strip = root.querySelector<HTMLElement>('[part="overview"]')!;
    const startHandle = root.querySelector<HTMLElement>('[part~="overview-handle-start"]')!;
    const endHandle = root.querySelector<HTMLElement>('[part~="overview-handle-end"]')!;
    const windowEl = root.querySelector<HTMLElement>('[part="overview-window"]')!;
    expect(strip).to.not.equal(null);

    // Keyboard on start handle: ArrowRight, End, Home, modifier ignored, unknown key ignored.
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
    expect(chart.xRange).to.equal(null);
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'KeyX', bubbles: true }));
    expect(chart.xRange).to.equal(null);
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await chart.updateComplete;
    expect(chart.xRange?.startIndex).to.equal(1);
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await chart.updateComplete;
    expect(chart.xRange?.startIndex).to.equal(10);
    startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await chart.updateComplete;

    // Keyboard on end handle: ArrowLeft, Home, End, unknown key.
    endHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await chart.updateComplete;
    expect(chart.xRange?.endIndex).to.equal(10);
    endHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await chart.updateComplete;
    expect(chart.xRange?.endIndex).to.equal(1);
    endHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await chart.updateComplete;
    endHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'KeyZ', bubbles: true }));

    // Narrow window and test window keyboard: ArrowRight, End, Home, PageUp, PageDown, unknown key.
    chart.xRange = { startIndex: 2, endIndex: 5 };
    await chart.updateComplete;
    windowEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 3, endIndex: 6 });
    windowEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 8, endIndex: 11 });
    windowEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 0, endIndex: 3 });
    windowEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'KeyQ', bubbles: true }));

    // Non-primary / secondary button pointerdown on overview is ignored.
    strip.dispatchEvent(new PointerEvent('pointerdown', { button: 2, isPrimary: true, pointerId: 1, bubbles: true }));
    strip.dispatchEvent(new PointerEvent('pointerdown', { button: 0, isPrimary: false, pointerId: 1, bubbles: true }));

    // Track press outside overview-window centres the window and starts drag.
    const stripRect = strip.getBoundingClientRect();
    strip.dispatchEvent(new PointerEvent('pointerdown', {
      button: 0,
      isPrimary: true,
      pointerId: 5,
      clientX: stripRect.left + stripRect.width * 0.8,
      clientY: stripRect.top + stripRect.height / 2,
      bubbles: true,
    }));
    await chart.updateComplete;
    expect(chart.xRange!.startIndex).to.be.greaterThan(0);
    strip.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 5,
      clientX: stripRect.left + stripRect.width * 0.6,
      bubbles: true,
    }));
    strip.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 5, bubbles: true }));
    await chart.updateComplete;

    // Drag start and end handles via pointer.
    startHandle.dispatchEvent(new PointerEvent('pointerdown', {
      button: 0,
      isPrimary: true,
      pointerId: 6,
      clientX: stripRect.left + stripRect.width * 0.2,
      bubbles: true,
    }));
    strip.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 6,
      clientX: stripRect.left + stripRect.width * 0.3,
      bubbles: true,
    }));
    strip.dispatchEvent(new PointerEvent('pointerup', { pointerId: 6, bubbles: true }));
    await chart.updateComplete;

    // Focus reset-zoom-button and activate it -> refocusAfterZoomReset moves focus back to mark.
    chart.xRange = { startIndex: 2, endIndex: 6 };
    await chart.updateComplete;
    const resetBtn = root.querySelector<HTMLButtonElement>('[part="reset-zoom-button"]')!;
    resetBtn.focus();
    resetBtn.click();
    await chart.updateComplete;
    expect(chart.xRange).to.equal(null);
    await waitUntil(() => root.activeElement?.hasAttribute('data-mark-index') === true, 'refocuses mark after reset');

    // Escape on focused mark while zoomed resets zoom and keeps focus on a mark.
    chart.xRange = { startIndex: 2, endIndex: 6 };
    await chart.updateComplete;
    const mark = root.querySelector<SVGGraphicsElement>('[data-mark-index="0"]')!;
    await focusByKeyboard(mark);
    await sendKeys({ press: 'Escape' });
    await chart.updateComplete;
    expect(chart.xRange).to.equal(null);

    // Shift+ArrowRight starts pendingZoom; non-Shift key clears pendingZoom; changing datasets clears pendingZoom.
    const mark0 = root.querySelector<SVGGraphicsElement>('[data-mark-index="0"]')!;
    await focusByKeyboard(mark0);
    mark0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    await chart.updateComplete;
    expect(root.querySelector('[part="zoom-selection"]')).to.not.equal(null);
    mark0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await chart.updateComplete;
    expect(root.querySelector('[part="zoom-selection"]') === null).to.equal(true);

    mark0.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    await chart.updateComplete;
    expect(root.querySelector('[part="zoom-selection"]') !== null).to.equal(true);
    chart.zoomable = false;
    await chart.updateComplete;
    expect(root.querySelector('[part="zoom-selection"]') === null).to.equal(true);

    // When reset-zoom-button is clicked and all data becomes non-markable (nulls), refocusAfterZoomReset falls back to svgEl.
    chart.zoomable = true;
    chart.defaultWindow = { last: 4 };
    chart.xRange = { startIndex: 0, endIndex: 11 };
    await chart.updateComplete;
    const fullResetBtn = root.querySelector<HTMLButtonElement>('[part="reset-zoom-button"]');
    expect(fullResetBtn).to.not.equal(null);
    // Request full range again while defaultWindow is set (proposeZoomWindow -> requestZoom full path).
    chart.xRange = { startIndex: 1, endIndex: 5 };
    await chart.updateComplete;
    root.querySelector<HTMLElement>('[part~="overview-handle-start"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
    );
    await chart.updateComplete;
    root.querySelector<HTMLElement>('[part~="overview-handle-end"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
    );
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 0, endIndex: 11 });
  });

  it('exercises followLatest zoom tracking, shift-drag panning, and defaultWindow invalid/polar guards', async () => {
    const chart = await mount(html`<lr-lite-chart
      style="width: 480px"
      zoomable
      follow-latest
      .labels=${['A', 'B', 'C', 'D', 'E', 'F']}
      .datasets=${[{ label: 'Live', data: [1, 2, 3, 4, 5, 6] }]}
    ></lr-lite-chart>`);

    // Case 1: window covers [0..5] and data grows -> stays [0..newEnd].
    chart.xRange = { startIndex: 0, endIndex: 5 };
    await chart.updateComplete;
    chart.labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    chart.datasets = [{ label: 'Live', data: [1, 2, 3, 4, 5, 6, 7] }];
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 0, endIndex: 6 });

    // Case 2: window covers [4..6] (shown.start > 0, shown.end === priorCount - 1) and data grows -> slides to [5..7].
    chart.xRange = { startIndex: 4, endIndex: 6 };
    await chart.updateComplete;
    chart.labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    chart.datasets = [{ label: 'Live', data: [1, 2, 3, 4, 5, 6, 7, 8] }];
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 5, endIndex: 7 });

    // Case 3: appendData drops leading categories while window is NOT pinned to the latest -> shifts left or clears.
    chart.xRange = { startIndex: 2, endIndex: 4 };
    await chart.updateComplete;
    chart.appendData('I', [9], 8);
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 1, endIndex: 3 });

    chart.xRange = { startIndex: 0, endIndex: 0 };
    await chart.updateComplete;
    chart.appendData('J', [10], 8);
    await chart.updateComplete;
    expect(chart.xRange).to.equal(null);

    // Shift-pointer drag panning on SVG, plus shrinking count < 2 mid-pan.
    chart.xRange = { startIndex: 2, endIndex: 5 };
    await chart.updateComplete;
    const svg = chart.shadowRoot!.querySelector('svg')!;
    const rect = svg.getBoundingClientRect();
    const startX = rect.left + rect.width * 0.5;
    const midY = rect.top + rect.height * 0.5;
    svg.dispatchEvent(new PointerEvent('pointerdown', {
      button: 0, isPrimary: true, shiftKey: true, pointerId: 11, clientX: startX, clientY: midY, bubbles: true,
    }));
    svg.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 11, shiftKey: true, clientX: startX - 90, clientY: midY, bubbles: true,
    }));
    await chart.updateComplete;
    expect(chart.xRange!.startIndex).to.be.greaterThan(2);
    svg.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, bubbles: true }));

    // Invalid defaultWindow and polar chart defaultWindow return null safely.
    chart.defaultWindow = null;
    chart.type = 'pie';
    chart.defaultWindow = { startIndex: 0, endIndex: 2 };
    await chart.updateComplete;
    expect(chart.shadowRoot!.querySelectorAll('[part="slice"]').length).to.be.greaterThan(0);

    // RTL arrow navigation on pie chart mirrors ArrowLeft/ArrowRight.
    chart.setAttribute('dir', 'rtl');
    await chart.updateComplete;
    const slice0 = chart.shadowRoot!.querySelector<SVGGraphicsElement>('[data-mark-index="0"]')!;
    await focusByKeyboard(slice0);
    await sendKeys({ press: 'ArrowLeft' });
    await chart.updateComplete;
    expect(chart.shadowRoot!.activeElement?.getAttribute('data-mark-index')).to.equal('1');
  });

  it('exercises category-band sync hover, sibling tooltip presentation, and pointText formatting', async () => {
    const container = await fixture<HTMLDivElement>(html`<div style="width: 480px">
      <lr-lite-chart
        id="source"
        style="width: 480px"
        sync-group="cov-band-sync"
        .labels=${['Jan', 'Feb', 'Mar', 'Apr']}
        .datasets=${[{ label: 'Sales', data: [10, 20, 30, 40] }]}
        .categoryBands=${[{ start: 0, end: 3, label: 'All' }]}
      ></lr-lite-chart>
      <lr-lite-chart
        id="peer"
        style="width: 480px"
        sync-group="cov-band-sync"
        .labels=${['Jan', 'Feb', 'Mar', 'Apr']}
        .datasets=${[{ label: 'Cost', data: [5, 12, 18, 25] }]}
        .pointText=${(label: string, value: number) => `${label}=${value}`}
      ></lr-lite-chart>
    </div>`);
    const source = container.querySelector<LyraLiteChart>('#source')!;
    const peer = container.querySelector<LyraLiteChart>('#peer')!;
    await waitUntil(() => {
      const a = source as unknown as { plotWidth: number };
      const b = peer as unknown as { plotWidth: number };
      return a.plotWidth > 0 && b.plotWidth > 0 &&
        source.shadowRoot!.querySelectorAll('[part="bar"]').length === 4 &&
        source.shadowRoot!.querySelector('[part="bar"] title') === null &&
        peer.shadowRoot!.querySelector('[part="bar"] title') === null;
    }, 'both charts joined sync-group');
    await Promise.all([source.updateComplete, peer.updateComplete]);

    const band = source.shadowRoot!.querySelector<SVGGraphicsElement>('[part="category-band"]')!;
    const box = band.getBoundingClientRect();
    band.dispatchEvent(new PointerEvent('pointermove', {
      clientX: box.left + box.width * 0.4,
      clientY: box.top + box.height / 2,
      bubbles: true,
    }));
    await waitUntil(() => {
      const tip = peer.shadowRoot!.querySelector('[part="sync-tooltip"]');
      return Boolean(tip?.textContent?.includes('='));
    }, 'peer synced tooltip via category-band hover');

    // Also cover getScreenCTM returning null inside hoverBand.
    const sourceSvg = source.shadowRoot!.querySelector('svg')!;
    const origCtm = sourceSvg.getScreenCTM.bind(sourceSvg);
    sourceSvg.getScreenCTM = () => null;
    band.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + 10, clientY: box.top + 10, bubbles: true }));
    sourceSvg.getScreenCTM = origCtm;

    // Also cover peer with withoutTooltip=true returning presentation without tooltip text.
    peer.withoutTooltip = true;
    await peer.updateComplete;
    band.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + box.width * 0.7, clientY: box.top + 10, bubbles: true }));
    await peer.updateComplete;
    expect(peer.shadowRoot!.querySelector('[part="sync-tooltip"]') === null).to.equal(true);
  });

  it('fits boundary category labels in 2-point and multi-point line charts (LTR/RTL), axis titles, valueAxisGutter, and scroll annotations', async () => {
    // Line chart with 2 very long labels exercises fitOneCategoryLabel for start & end boundary ticks in LTR and RTL.
    const twoPoint = await mount(html`<lr-lite-chart
      style="width: 300px"
      type="line"
      y-label="Very long value axis title that fits"
      value-axis-gutter="auto"
      .labels=${['Exceptionally Long First Boundary Label', 'Exceptionally Long Second Boundary Label']}
      .datasets=${[{ label: 'Trend', data: [10, 40] }]}
    ></lr-lite-chart>`);
    await waitUntil(() =>
      [...twoPoint.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="x"]')]
        .some(el => el.textContent?.includes('…')),
    'boundary labels fitted');

    twoPoint.setAttribute('dir', 'rtl');
    twoPoint.valueAxisGutter = 'invalid' as unknown as 'auto';
    await twoPoint.updateComplete;
    expect(twoPoint.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="x"]').length).to.equal(2);

    // Scroll bar chart with enough categories to sample rows + x-annotations before, between, and after sampled rows.
    const count = 40;
    const labels = Array.from({ length: count }, (_, i) => `Day ${i}`);
    const data = Array.from({ length: count }, (_, i) => i + 1);
    const scrollChart = await mount(html`<lr-lite-chart
      style="width: 320px"
      layout="scroll"
      .maxRecords=${10}
      .labels=${labels}
      .datasets=${[{ label: 'Daily', data }]}
      .annotations=${[
        { axis: 'x', value: -2, label: 'Before' },
        { axis: 'x', value: 1, label: 'Between' },
        { axis: 'x', value: 50, label: 'After' },
      ]}
    ></lr-lite-chart>`);
    expect(scrollChart.shadowRoot!.querySelectorAll('[part="annotation"]').length).to.be.greaterThan(0);
    expect(scrollChart.shadowRoot!.querySelector('[part="data-truncation"]')).to.not.equal(null);
  });

  it('handles non-array labels and GC-cleared WeakRef fallback in alignInput under follow-latest truncation', async () => {
    const warnings = await captureDevWarnings(async () => {
      const chart = await mount(html`<lr-lite-chart
        style="width: 420px"
        .labels=${'not-an-array' as unknown as string[]}
        .datasets=${[{ label: 'S', data: [1, 2] }]}
      ></lr-lite-chart>`);
      expect(chart.labels).to.deep.equal([]);

      // Simulate WeakRef deref returning undefined to cover the snapshot-shift fallback in alignInput (L1238-1259).
      const OriginalWeakRef = globalThis.WeakRef;
      class EmptyWeakRef<T extends object> {
        constructor(_target: T) {}
        deref(): T | undefined {
          return undefined;
        }
      }
      globalThis.WeakRef = EmptyWeakRef as unknown as typeof WeakRef;
      try {
        const longLabels = Array.from({ length: 10005 }, (_, i) => `L${i}`);
        const longData = Array.from({ length: 10005 }, (_, i) => i);
        const longColors = Array.from({ length: 10005 }, () => '#112233');
        const shifting = await mount(html`<lr-lite-chart
          style="width: 420px"
          follow-latest
          .labels=${longLabels}
          .datasets=${[{ label: 'Big', data: longData, colors: longColors }]}
        ></lr-lite-chart>`);
        // Assign an even longer labels array so alignInput('datasets') shifts datasets without a live WeakRef.
        shifting.labels = Array.from({ length: 10010 }, (_, i) => `L${i}`);
        await shifting.updateComplete;
        // Assign an even longer datasets array so alignInput('labels') shifts labels without a live WeakRef.
        shifting.datasets = [{ label: 'Big', data: Array.from({ length: 10015 }, (_, i) => i) }];
        await shifting.updateComplete;
        expect(shifting.labels.length).to.be.greaterThan(0);
        // Toggle zoomable to exercise readmitInputs when WeakRef source is absent.
        shifting.zoomable = true;
        await shifting.updateComplete;
      } finally {
        globalThis.WeakRef = OriginalWeakRef;
      }
    });
    expect(warnings.length).to.be.greaterThan(0);
  });

  it('stops datum activation when a prepared lr-source-point-select listener disconnects the chart', async () => {
    const data = await prepared([{ id: 's', points: [[0, 10], [1, 20]] }]);
    const chart = await mount(html`<lr-lite-chart
      style="width: 420px"
      type="line"
      .preparedData=${data}
    ></lr-lite-chart>`);
    let datumFired = false;
    chart.addEventListener('lr-datum-activate', () => { datumFired = true; });
    chart.addEventListener('lr-source-point-select', () => { chart.remove(); });
    const point = chart.shadowRoot!.querySelector<SVGCircleElement>('[part="point"]')!;
    const selectPromise = oneEvent(chart, 'lr-source-point-select');
    point.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await selectPromise;
    expect(datumFired).to.equal(false);
  });

  it('pans zoomed windows from boundary marks via keyboard and falls back to SVG focus when zoom reset leaves no marks', async () => {
    const chart = await mount(html`<lr-lite-chart
      style="width: 480px"
      zoomable
      with-overview
      .labels=${['A', 'B', 'C', 'D', 'E', 'F']}
      .datasets=${[{ label: 'S', data: [1, 2, 3, 4, 5, 6] }]}
    ></lr-lite-chart>`);
    const root = chart.shadowRoot!;

    // At boundary mark when NOT zoomed: ArrowLeft at first mark does not pan (zoomWindow() is null).
    const firstMark = root.querySelector<SVGGraphicsElement>('[data-mark-index="0"]')!;
    await focusByKeyboard(firstMark);
    await sendKeys({ press: 'ArrowLeft' });
    await chart.updateComplete;
    expect(chart.xRange).to.equal(null);

    // Zoom to middle [2..4]; ArrowRight at last rendered mark pans to [3..5]; Home pans to [0..2]; End pans to [3..5].
    chart.xRange = { startIndex: 2, endIndex: 4 };
    await chart.updateComplete;
    const marks = () => root.querySelectorAll<SVGGraphicsElement>('[data-mark-index]');
    await focusByKeyboard(marks()[marks().length - 1]!);
    await sendKeys({ press: 'ArrowRight' });
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 3, endIndex: 5 });

    // First Home moves to the first rendered mark; second Home at the first rendered mark pans to [0..2].
    await sendKeys({ press: 'Home' });
    await chart.updateComplete;
    await sendKeys({ press: 'Home' });
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 0, endIndex: 2 });

    // First End moves to the last rendered mark; second End pans to [3..5].
    await sendKeys({ press: 'End' });
    await chart.updateComplete;
    await sendKeys({ press: 'End' });
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 3, endIndex: 5 });

    // Shift-drag pan when data shrinks to < 2 categories mid-drag exits cleanly.
    const svg = root.querySelector('svg')!;
    const rect = svg.getBoundingClientRect();
    svg.dispatchEvent(new PointerEvent('pointerdown', {
      button: 0, isPrimary: true, shiftKey: true, pointerId: 21,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true,
    }));
    chart.labels = ['Only'];
    chart.datasets = [{ label: 'S', data: [1] }];
    svg.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 21, shiftKey: true, clientX: rect.left + rect.width / 2 - 40,
      clientY: rect.top + rect.height / 2, bubbles: true,
    }));
    svg.dispatchEvent(new PointerEvent('pointerup', { pointerId: 21, bubbles: true }));
    await chart.updateComplete;

    // Resetting zoom from reset-zoom-button when no marks render falls back to focusing the SVG.
    chart.labels = ['A', 'B', 'C', 'D'];
    chart.datasets = [{ label: 'S', data: [null, null, null, null] }];
    chart.xRange = { startIndex: 1, endIndex: 2 };
    await chart.updateComplete;
    const resetBtn = root.querySelector<HTMLButtonElement>('[part="reset-zoom-button"]')!;
    resetBtn.focus();
    resetBtn.click();
    await chart.updateComplete;
    expect(chart.xRange).to.equal(null);
    await waitUntil(() => root.activeElement?.localName === 'svg', 'falls back to svg focus');
  });

  it('clears a keyboard pendingZoom selection when datasets change without an active pointer drag', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart
      zoomable
      type="bar"
      style="inline-size:360px;block-size:200px"
      .labels=${['A', 'B', 'C', 'D']}
      .datasets=${[{ label: 'S', data: [1, 2, 3, 4] }]}
    ></lr-lite-chart>`);
    await waitUntil(() => chart.shadowRoot!.querySelector('[data-mark-index="0"]') !== null);
    const mark = chart.shadowRoot!.querySelector<HTMLElement>('[data-mark-index="0"]')!;
    mark.focus();
    mark.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, composed: true }));
    await chart.updateComplete;
    expect(chart.shadowRoot!.querySelector('[part="zoom-selection"]') !== null).to.equal(true);
    chart.datasets = [{ label: 'S', data: [5, 6, 7, 8] }];
    await chart.updateComplete;
    expect(chart.shadowRoot!.querySelector('[part="zoom-selection"]') === null).to.equal(true);
  });
});
