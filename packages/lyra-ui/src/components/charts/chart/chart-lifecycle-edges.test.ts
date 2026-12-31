import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraSpatialChartPoint, LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';
import '../../lr-chart.js';
import { LyraChart } from './chart.class.js';
import { loadChartCanvasRuntime, loadChartPreparedRuntime } from './chart-model.js';
import { announcementTexts } from '../../../../test/chart-fixtures.js';

interface MutableLoader<T> {
  importer: () => Promise<T>;
  pending: Promise<T> | undefined;
  loaded: T | undefined;
}

const spatialPoint: LyraSpatialChartPoint = {
  id: 'p1',
  seriesId: 's1',
  sourceIndex: 0,
  x: 4,
  y: 6,
  label: 'Point 1',
};

function makeSpatialSource(): LyraSpatialChartSource {
  return {
    kind: 'spatial',
    revision: 1,
    count: 1,
    bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
    series: [{ id: 's1', label: 'Series 1' }],
    query: ({ bounds }) => ({ matchedCount: 1, points: [spatialPoint], bins: [{ bounds, count: 1 }] }),
    getPoint: (id) => (id === spatialPoint.id ? spatialPoint : null),
  };
}

const TOGGLE_TAG = 'lr-chart-toggle-builtin-coverage';
if (!customElements.get(TOGGLE_TAG)) {
  customElements.define(
    TOGGLE_TAG,
    class extends LyraChart {
      builtin = true;
      protected override get usesChartJs(): boolean {
        return !this.builtin;
      }
    },
  );
}

describe('lr-chart cold runtime, spatial plot recovery, and lifecycle boundaries', () => {
  // Runs first in a fresh module instance while lazy runtimes and spatialPlotCtor are unloaded.
  it('handles pre-runtime feature reads, discardChart without runtime, runtime load rejections, and disconnect races', async () => {
    const canvasLoader = loadChartCanvasRuntime as unknown as MutableLoader<typeof import('./chart-canvas-runtime.js')>;
    const preparedLoader = loadChartPreparedRuntime as unknown as MutableLoader<typeof import('./chart-prepared-controller.js')>;
    const origCanvasImporter = canvasLoader.importer;
    const origPreparedImporter = preparedLoader.importer;

    const resetCanvasLoader = (): void => {
      canvasLoader.pending = undefined;
      canvasLoader.loaded = undefined;
    };
    const resetPreparedLoader = (): void => {
      preparedLoader.pending = undefined;
      preparedLoader.loaded = undefined;
    };

    try {
      // 1. Fresh unmounted chart before canvas runtime exists: idle feature states, empty warnings,
      // requireCanvasRuntime error, toggleDataset no-op, and discardChart fallback branches.
      resetCanvasLoader();
      const cold = document.createElement('lr-chart') as LyraChart;
      expect(cold.zoomFeatureState).to.equal('idle');
      expect(cold.dataLabelsFeatureState).to.equal('idle');
      expect(cold.annotationFeatureState).to.equal('idle');
      expect(cold.featureWarningMessages()).to.deep.equal([]);
      expect(() => (cold as unknown as { paint: unknown }).paint).to.throw('Chart canvas runtime is not loaded yet.');
      (cold as unknown as { toggleDataset(index: number): void }).toggleDataset(0);

      const zoomEvents: boolean[] = [];
      cold.addEventListener('lr-zoom', (e) => zoomEvents.push(e.detail.zoomed));
      cold.discardChart(true);
      (cold as unknown as { zoomed: boolean }).zoomed = true;
      cold.discardChart(true, true);
      expect((cold as unknown as { zoomed: boolean }).zoomed).to.equal(true);
      cold.discardChart(false, false);
      expect((cold as unknown as { zoomed: boolean }).zoomed).to.equal(false);
      expect(zoomEvents).to.deep.equal([]);
      (cold as unknown as { zoomed: boolean }).zoomed = true;
      cold.discardChart(true, false);
      expect(zoomEvents).to.deep.equal([false]);

      // 2. Canvas runtime rejection + parallel core-loader rejection while connected fails closed.
      resetCanvasLoader();
      canvasLoader.importer = () => Promise.reject(new Error('canvas chunk offline'));
      const failingCanvas = document.createElement('lr-chart') as LyraChart;
      failingCanvas.type = 'line';
      failingCanvas.withoutAnimation = true;
      failingCanvas.labels = ['Jan', 'Feb'];
      failingCanvas.datasets = [{ label: 'Visits', data: [3, null] }];
      (failingCanvas as unknown as { lifecycle: { importCoreLoader(): Promise<unknown> } }).lifecycle.importCoreLoader =
        () => Promise.reject(new Error('core loader offline'));
      document.body.append(failingCanvas);
      await waitUntil(() => (failingCanvas as unknown as { loadFailed: boolean }).loadFailed === true);
      expect((failingCanvas as unknown as { loading: boolean }).loading).to.equal(false);
      await failingCanvas.updateComplete;
      const failedRoot = failingCanvas.shadowRoot!;
      expect(failedRoot.querySelectorAll('lr-skeleton').length).to.equal(0);
      expect(failedRoot.querySelector('[part="error"]')?.textContent).to.equal('Chart rendering is unavailable.');
      const cells = [...failedRoot.querySelectorAll('[part="data-table"] :is(th, td)')].map((cell) => cell.textContent!.trim());
      expect(cells).to.deep.equal(['Category', 'Visits', 'Jan', '3', 'Feb', 'No data']);
      expect(failingCanvas.getAttribute('aria-busy')).to.equal('false');
      await expect(failingCanvas).to.be.accessible();
      // The next host update retries, and the chart replaces the error.
      canvasLoader.importer = origCanvasImporter;
      failingCanvas.requestUpdate();
      await waitUntil(() => failingCanvas.chart !== undefined, 'chart recovered from a failed runtime load', { timeout: 5000 });
      await failingCanvas.updateComplete;
      expect(failedRoot.querySelectorAll('[part="error"]').length).to.equal(0);
      failingCanvas.remove();

      // 3. Canvas runtime rejection after disconnect or switching usesChartJs=false ignores stale failure cleanly.
      resetCanvasLoader();
      let rejectDeferred!: (err: unknown) => void;
      canvasLoader.importer = () => new Promise((_, reject) => {
        rejectDeferred = reject;
      });
      const disconnectedFail = document.createElement('lr-chart') as LyraChart;
      const builtinFail = document.createElement(TOGGLE_TAG) as LyraChart & { builtin: boolean };
      builtinFail.builtin = false;
      document.body.append(disconnectedFail, builtinFail);
      disconnectedFail.remove();
      builtinFail.builtin = true;
      rejectDeferred(new Error('stale failure'));
      await Promise.resolve();
      await Promise.resolve();
      expect((disconnectedFail as unknown as { loadFailed: boolean }).loadFailed).to.equal(false);
      expect((builtinFail as unknown as { loadFailed: boolean }).loadFailed).to.equal(false);
      builtinFail.remove();

      // 4. withCanvasRuntime while unloaded + canvas runtime resolving for connected, disconnected, and !usesChartJs charts.
      resetCanvasLoader();
      let resolveCanvas!: (mod: typeof import('./chart-canvas-runtime.js')) => void;
      canvasLoader.importer = () => new Promise((resolve) => {
        resolveCanvas = resolve;
      });
      const disconnectedResolve = document.createElement('lr-chart') as LyraChart;
      const builtinResolve = document.createElement(TOGGLE_TAG) as LyraChart & { builtin: boolean };
      builtinResolve.builtin = false;
      const connectedResolve = document.createElement('lr-chart') as LyraChart;
      connectedResolve.withoutAnimation = true;
      document.body.append(disconnectedResolve, builtinResolve, connectedResolve);
      const pendingLib = (disconnectedResolve as unknown as { loadLibrary(withZoom: boolean): Promise<unknown> }).loadLibrary(false);
      disconnectedResolve.remove();
      builtinResolve.builtin = true;
      resolveCanvas(await origCanvasImporter());
      await pendingLib;
      await waitUntil(() => connectedResolve.chart !== undefined, 'connected cold chart resolved', { timeout: 5000 });
      builtinResolve.remove();
      connectedResolve.remove();

      // 5. Cold prepared runtime rejection + disconnect/connected resolve + cold revealSourcePoint (disconnected & connected).
      // Use a series source here so spatialPlotCtor and spatialTools remain unloaded for the next test.
      const seriesPrepared = { kind: 'series', revision: 1, series: [] } as unknown as LyraChart['preparedData'];
      resetPreparedLoader();
      let preparedAttempts = 0;
      preparedLoader.importer = () => {
        preparedAttempts++;
        return Promise.reject(new Error('prepared chunk offline'));
      };
      const failingPrepared = document.createElement('lr-chart') as LyraChart;
      failingPrepared.type = 'line';
      failingPrepared.preparedData = await prepareLyraSeriesData([{ id: 's', label: 'Small', input: {
        revision: 'r', count: 2, read: (start, size) => Array.from({ length: size }, (_, i) => ({ x: start + i, y: start + i + 1 })),
      } }]);
      document.body.append(failingPrepared);
      const preparedRoot = failingPrepared.shadowRoot!;
      await waitUntil(() => preparedRoot.querySelector('[part="error"]') !== null, 'prepared failure shown');
      expect(preparedRoot.querySelector('[part="error"]')!.textContent)
        .to.equal('Prepared chart data is unavailable or incompatible with this chart.');
      expect(preparedRoot.querySelectorAll('lr-skeleton').length).to.equal(0);
      await failingPrepared.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 50));
      // Each genuine update (a size report, for example) may retry once; showing the error does not.
      expect(preparedAttempts, 'a failure does not retry in a loop').to.be.lessThan(6);
      expect(await failingPrepared.revealSourcePoint('missing'), 'a reveal without its code').to.equal(false);
      preparedLoader.importer = origPreparedImporter;
      failingPrepared.requestUpdate();
      await waitUntil(() => preparedRoot.querySelector('canvas') !== null, 'prepared chart recovered', { timeout: 5000 });
      failingPrepared.remove();

      resetPreparedLoader();
      let resolvePrepared!: (mod: typeof import('./chart-prepared-controller.js')) => void;
      preparedLoader.importer = () => new Promise((resolve) => {
        resolvePrepared = resolve;
      });
      const discPrepared = document.createElement('lr-chart') as LyraChart;
      discPrepared.type = 'line';
      discPrepared.preparedData = seriesPrepared;
      const connPrepared = document.createElement('lr-chart') as LyraChart;
      connPrepared.type = 'line';
      connPrepared.withoutAnimation = true;
      connPrepared.preparedData = seriesPrepared;
      document.body.append(discPrepared, connPrepared);

      const discReveal = document.createElement('lr-chart') as LyraChart;
      document.body.append(discReveal);
      const pendingDiscReveal = discReveal.revealSourcePoint('missing');

      const connReveal = document.createElement('lr-chart') as LyraChart;
      document.body.append(connReveal);
      const pendingConnReveal = connReveal.revealSourcePoint('missing');

      discPrepared.remove();
      discReveal.remove();
      resolvePrepared(await origPreparedImporter());
      expect(await pendingDiscReveal).to.equal(false);
      expect(await pendingConnReveal).to.equal(false);
      await connPrepared.updateComplete;
      connPrepared.remove();
      connReveal.remove();
    } finally {
      canvasLoader.importer = origCanvasImporter;
      preparedLoader.importer = origPreparedImporter;
    }
  });

  it('recovers from spatial plot import failure and reuses an already-created spatial plot across retries', async () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'scatter';
    el.withoutAnimation = true;
    el.preparedData = makeSpatialSource();

    const internal = el as unknown as {
      loadSpatialPlot(): Promise<typeof import('./chart-spatial-plot.js')>;
      importSpatialTools(): Promise<typeof import('./chart-spatial-data.js')>;
    };
    const origLoadPlot = internal.loadSpatialPlot.bind(el);
    const origImportTools = internal.importSpatialTools.bind(el);

    // Attempt 1: spatial plot import rejects -> #spatialPlotLoad clears so retry can succeed.
    internal.loadSpatialPlot = () => Promise.reject(new Error('spatial plot chunk failed'));
    document.body.append(el);
    try {
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);

      // Attempt 2: spatial plot loads (creating this.spatialPlot), while spatial tools reject.
      internal.loadSpatialPlot = origLoadPlot;
      internal.importSpatialTools = () => Promise.reject(new Error('spatial tools failed'));
      el.requestUpdate();
      await el.updateComplete;
      await waitUntil(() => (el as unknown as { spatialPlot?: unknown }).spatialPlot !== undefined);

      // Attempt 3: both succeed; #ensureSpatialPlot hits its existing-instance fast path.
      internal.importSpatialTools = origImportTools;
      el.requestUpdate();
      await waitUntil(() => el.chart !== undefined, 'spatial chart recovered', { timeout: 5000 });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('supports subclasses toggling usesChartJs, builtin render fallback, and syncRenderer', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const toggle = document.createElement(TOGGLE_TAG) as LyraChart & { builtin: boolean };
    toggle.withoutAnimation = true;
    toggle.labels = ['A', 'B'];
    toggle.datasets = [{ label: 'S', data: [1, 2] }];
    host.append(toggle);
    await toggle.updateComplete;
    toggle.syncRenderer();

    // Arm and disarm ResizeObserver while usesChartJs is false via legend-position="auto" -> "top".
    toggle.legendPosition = 'auto';
    await toggle.updateComplete;
    toggle.legendPosition = 'top';
    await toggle.updateComplete;

    // Switch to Chart.js mode and wait for peer initialization.
    toggle.builtin = false;
    toggle.requestUpdate();
    await waitUntil(() => toggle.chart !== undefined, 'toggled chart initialized', { timeout: 5000 });
    await toggle.updateComplete;
    toggle.syncRenderer();

    // Switch back to builtin mode -> disarms Chart.js observers and ResizeObserver, syncs renderer off.
    toggle.builtin = true;
    toggle.requestUpdate();
    await toggle.updateComplete;
    toggle.syncRenderer();
    expect(toggle.chart === undefined).to.equal(true);

    // Reconnecting a builtin-mode chart that already has a canvasRuntime runs connected()'s !usesChartJs branch,
    // and adopting it while connected without Chart.js observers exercises afterAdopted()'s false branch.
    toggle.remove();
    await Promise.resolve();
    host.append(toggle);
    await toggle.updateComplete;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      frame.contentDocument!.body.append(toggle);
      expect(toggle.isConnected).to.equal(true);
    } finally {
      toggle.remove();
      frame.remove();
    }
  });

  it('materializes previous labels and datasets when overwritten while a stream buffer is active', async () => {
    const streamed = await fixture<LyraChart>(html`<lr-chart
      type="line"
      without-animation
      style="inline-size: 320px; block-size: 160px;"
      .labels=${['a', 'b']}
      .datasets=${[{ label: 'Live', data: [1, 2] }]}
    ></lr-chart>`);
    await waitUntil(() => streamed.chart !== undefined, 'streamed chart ready', { timeout: 5000 });
    // Re-assigning the identical labels reference without an active stream buffer is a no-op.
    const stableLabels = streamed.labels;
    streamed.labels = stableLabels;
    expect(streamed.featureWarningMessages()).to.deep.equal([]);
    (streamed as unknown as { toggleDataset(index: number): void }).toggleDataset(0);
    await streamed.updateComplete;
    (streamed as unknown as { toggleDataset(index: number): void }).toggleDataset(0);
    await streamed.updateComplete;

    streamed.appendData('c', [3], 10);
    expect(streamed.labels).to.deep.equal(['a', 'b', 'c']);
    streamed.labels = ['x', 'y'];
    expect(streamed.labels).to.deep.equal(['x', 'y']);
    streamed.appendData('z', [4], 10);
    streamed.datasets = [{ label: 'Replaced', data: [5, 6] }];
    expect(streamed.datasets[0]!.label).to.equal('Replaced');
    streamed.appendData('w', [7], 10);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await streamed.updateComplete;
    expect(streamed.labels.at(-1)).to.equal('w');

    // discardChart with an active canvasRuntime tears down the peer cleanly.
    streamed.discardChart(false);
    expect(streamed.chart === undefined).to.equal(true);
  });

  it('retains or clears synchronized chart focus based on whether focusout targets the canvas', async () => {
    const syncWrap = await fixture<HTMLDivElement>(html`<div style="display: flex; gap: 8px;">
      <lr-chart
        id="sync-a"
        without-animation
        sync-group="focus-target-check"
        style="inline-size: 260px; block-size: 140px;"
        .labels=${['Jan', 'Feb']}
        .datasets=${[{ label: 'A', data: [10, 20] }]}
      ></lr-chart>
      <lr-chart
        id="sync-b"
        without-animation
        sync-group="focus-target-check"
        style="inline-size: 260px; block-size: 140px;"
        .labels=${['Jan', 'Feb']}
        .datasets=${[{ label: 'B', data: [5, 15] }]}
      ></lr-chart>
    </div>`);
    const syncA = syncWrap.querySelector<LyraChart>('#sync-a')!;
    const syncB = syncWrap.querySelector<LyraChart>('#sync-b')!;
    await waitUntil(() => syncA.chart !== undefined && syncB.chart !== undefined, 'sync charts ready', { timeout: 5000 });
    await waitUntil(() => (syncA as unknown as { chartSync: { enabled: boolean } }).chartSync.enabled === true);
    const canvasA = syncA.shadowRoot!.querySelector('canvas')!;
    const legendBtnA = syncA.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
    (syncA as unknown as { chartSync: { publish(label: string, index: number): void } }).chartSync.publish('Jan', 0);
    await waitUntil(() => syncB.shadowRoot!.querySelector('[part="sync-crosshair"]') !== null);

    // focusout moving into the chart canvas keeps the sync presentation active.
    legendBtnA.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: canvasA }));
    expect(syncB.shadowRoot!.querySelector('[part="sync-crosshair"]') !== null).to.equal(true);
    // focusout moving outside the canvas clears the sync presentation.
    canvasA.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    expect(syncB.shadowRoot!.querySelector('[part="sync-crosshair"]') === null).to.equal(true);
  });

  it('handles auto-legend resize transitions, sub-pixel resizes, non-finite initial width, and detached adoption', async () => {
    const resized = await fixture<LyraChart>(html`<lr-chart
      without-animation
      legend-position="auto"
      style="display: block; box-sizing: content-box; padding-inline: 2px; width: 520px; height: 160px;"
      .labels=${['Q1', 'Q2']}
      .datasets=${[{ label: 'Rev', data: [10, 20] }]}
    ></lr-chart>`);
    await waitUntil(() => resized.chart !== undefined, 'resized chart ready', { timeout: 5000 });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    // Cross below 480px with an integer width change (hits #syncSamplingWidth() true + auto legend).
    resized.style.width = '360px';
    await waitUntil(() => resized.shadowRoot!.querySelector('[part="base"]')?.getAttribute('data-legend-position') === 'bottom');

    // Move to content-width 479px with 2px inline padding -> border-box 483px ('inline-end'), floor(content) = 479.
    resized.style.width = '479px';
    await waitUntil(() => resized.shadowRoot!.querySelector('[part="base"]')?.getAttribute('data-legend-position') === 'inline-end');
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    // Drop padding to 0 and nudge width to 479.8px: diff 0.8 >= 0.5, floor still 479 (#syncSamplingWidth() false),
    // while border-box drops below 480px so updateAutoLegendPosition() flips to 'bottom' and returns true.
    resized.style.paddingInline = '0px';
    resized.style.width = '479.8px';
    await waitUntil(() => resized.shadowRoot!.querySelector('[part="base"]')?.getAttribute('data-legend-position') === 'bottom');

    // Sub-pixel change with legend-position="top": #syncSamplingWidth() false -> reaches drawIfVisible().
    resized.legendPosition = 'top';
    await resized.updateComplete;
    resized.style.width = '479.1px';
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    // Non-finite bounding width during initial measurement exercises #syncSamplingWidth() `: 0` fallback.
    const nanChart = document.createElement('lr-chart') as LyraChart;
    nanChart.withoutAnimation = true;
    nanChart.labels = ['A'];
    nanChart.datasets = [{ label: 'S', data: [1] }];
    const origRect = nanChart.getBoundingClientRect.bind(nanChart);
    let stubbed = true;
    nanChart.getBoundingClientRect = () =>
      stubbed ? new DOMRect(0, 0, Number.NaN, 120) : origRect();
    resized.parentElement!.append(nanChart);
    try {
      await waitUntil(() => nanChart.chart !== undefined, 'nan width chart ready', { timeout: 5000 });
      stubbed = false;
    } finally {
      nanChart.remove();
    }

    // Detached adoption (isConnected === false) runs afterAdopted() without re-arming reducedMotionWatch.
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const detached = document.createElement('lr-chart') as LyraChart;
      frame.contentDocument!.adoptNode(detached);
      expect(detached.isConnected).to.equal(false);
    } finally {
      frame.remove();
    }
  });

  it('stays silent on cold initial mount with truncated data, and announces truncation that appears later or after a data reload', async () => {
    const canvasLoader = loadChartCanvasRuntime as unknown as MutableLoader<typeof import('./chart-canvas-runtime.js')>;
    const sampledLabels = Array.from({ length: 1_001 }, (_, index) => `C${index}`);
    const sampledValues = Array.from({ length: 1_001 }, (_, index) => index);

    // 1. Cold initial mount with truncated data must render the static notice without firing a live announcement.
    canvasLoader.pending = undefined;
    canvasLoader.loaded = undefined;
    const beforeColdTruncated = announcementTexts().length;
    const coldTruncated = document.createElement('lr-chart') as LyraChart;
    coldTruncated.type = 'bar';
    coldTruncated.withoutAnimation = true;
    coldTruncated.withoutLegend = true;
    coldTruncated.strings = { chartDataSampled: 'Sampled records.' };
    coldTruncated.labels = sampledLabels;
    coldTruncated.datasets = [{ label: 'Series', data: sampledValues }];
    document.body.append(coldTruncated);
    try {
      await waitUntil(() => coldTruncated.chart !== undefined, 'cold truncated chart ready', { timeout: 5000 });
      await coldTruncated.updateComplete;
      expect(coldTruncated.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.equal('Sampled records.');
      expect(announcementTexts().slice(beforeColdTruncated)).to.deep.equal([]);

      // Reloading to non-truncated data clears the notice silently; reloading back to truncated data announces.
      coldTruncated.labels = ['A', 'B'];
      coldTruncated.datasets = [{ label: 'Series', data: [1, 2] }];
      await coldTruncated.updateComplete;
      expect(coldTruncated.shadowRoot!.querySelector('[part="data-truncation"]') === null).to.equal(true);
      expect(announcementTexts().slice(beforeColdTruncated)).to.deep.equal([]);

      coldTruncated.labels = sampledLabels;
      coldTruncated.datasets = [{ label: 'Series', data: sampledValues }];
      await coldTruncated.updateComplete;
      expect(announcementTexts().slice(beforeColdTruncated)).to.deep.equal(['Sampled records.']);
    } finally {
      coldTruncated.remove();
    }

    // 2. Cold initial mount with small data stays silent, then announces when truncation appears later and after reload.
    canvasLoader.pending = undefined;
    canvasLoader.loaded = undefined;
    const beforeLate = announcementTexts().length;
    const lateTruncated = document.createElement('lr-chart') as LyraChart;
    lateTruncated.type = 'bar';
    lateTruncated.withoutAnimation = true;
    lateTruncated.withoutLegend = true;
    lateTruncated.strings = { chartDataSampled: 'Sampled later.' };
    lateTruncated.labels = ['A', 'B'];
    lateTruncated.datasets = [{ label: 'Series', data: [1, 2] }];
    document.body.append(lateTruncated);
    try {
      await waitUntil(() => lateTruncated.chart !== undefined, 'cold small chart ready', { timeout: 5000 });
      await lateTruncated.updateComplete;
      expect(announcementTexts().slice(beforeLate)).to.deep.equal([]);

      lateTruncated.labels = sampledLabels;
      lateTruncated.datasets = [{ label: 'Series', data: sampledValues }];
      await lateTruncated.updateComplete;
      expect(announcementTexts().slice(beforeLate)).to.deep.equal(['Sampled later.']);

      lateTruncated.labels = ['C', 'D'];
      lateTruncated.datasets = [{ label: 'Series', data: [3, 4] }];
      await lateTruncated.updateComplete;
      expect(announcementTexts().slice(beforeLate)).to.deep.equal(['Sampled later.']);

      lateTruncated.labels = sampledLabels;
      lateTruncated.datasets = [{ label: 'Series', data: sampledValues }];
      await lateTruncated.updateComplete;
      expect(announcementTexts().slice(beforeLate)).to.deep.equal(['Sampled later.', 'Sampled later.']);
    } finally {
      lateTruncated.remove();
    }

    // 3. Renderer reload (loading true -> false after first display) still announces newly appearing truncation.
    const beforeReload = announcementTexts().length;
    const reloaded = document.createElement(TOGGLE_TAG) as LyraChart & { builtin: boolean };
    reloaded.builtin = false;
    reloaded.type = 'bar';
    reloaded.withoutAnimation = true;
    reloaded.withoutLegend = true;
    reloaded.strings = { chartDataSampled: 'Sampled after reload.' };
    reloaded.labels = ['A', 'B'];
    reloaded.datasets = [{ label: 'Series', data: [1, 2] }];
    document.body.append(reloaded);
    try {
      await waitUntil(() => reloaded.chart !== undefined, 'toggle chart ready', { timeout: 5000 });
      await reloaded.updateComplete;
      expect(announcementTexts().slice(beforeReload)).to.deep.equal([]);

      reloaded.builtin = true;
      reloaded.requestUpdate();
      await reloaded.updateComplete;

      reloaded.labels = sampledLabels;
      reloaded.datasets = [{ label: 'Series', data: sampledValues }];
      reloaded.builtin = false;
      reloaded.requestUpdate();
      await waitUntil(() => reloaded.chart !== undefined, 'reloaded chart ready', { timeout: 5000 });
      await reloaded.updateComplete;
      expect(announcementTexts().slice(beforeReload)).to.deep.equal(['Sampled after reload.']);
    } finally {
      reloaded.remove();
    }
  });
});
