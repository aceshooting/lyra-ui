import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-chart.js';
import '../../lr-lite-chart.js';
import '../../lr-histogram.js';
import type { LyraChart } from './chart.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraHistogram } from './histogram.class.js';
import { ChartSyncController, type ChartSyncPresentation } from './chart-sync.js';
import { LazyChartSyncController } from './chart-sync-lazy.js';
import { adoptChartSyncStyles } from './chart-sync-style-adoption.js';
import { preloadCharts } from './chart-preload.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, hoverUntilMatched, sendMouse } from '../../../../test/wtr-mouse.js';
import { twoFrames } from '../../../../test/frames.js';

type SyncChart = LyraChart | LyraLiteChart;
function hasSyncStyles(root: ShadowRoot): boolean {
  return [...(root.adoptedStyleSheets ?? [])].some((sheet) =>
    [...sheet.cssRules].some((rule) => rule.cssText.includes('sync-crosshair'))
  ) || [...root.querySelectorAll('style')].some((style) => style.textContent?.includes('sync-crosshair'));
}
function tooltip(chart: SyncChart): string {
  if (chart.localName === 'lr-lite-chart') return chart.shadowRoot!.querySelector('[part="sync-tooltip"]')?.textContent ?? '';
  const runtime = (chart as LyraChart).chart as unknown as {
    options: { plugins: { tooltip: { enabled: boolean } } };
    tooltip?: { title?: string[]; body?: { lines?: string[] }[]; footer?: string[]; getActiveElements(): unknown[] };
  } | undefined;
  if (!runtime?.options.plugins.tooltip.enabled || !runtime.tooltip?.getActiveElements().length) return '';
  return [...(runtime.tooltip.title ?? []), ...(runtime.tooltip.body ?? []).flatMap((body) => body.lines ?? []), ...(runtime.tooltip.footer ?? [])].join('\n');
}
function crosshair(chart: SyncChart): boolean { return !!chart.shadowRoot!.querySelector('[part="sync-crosshair"]'); }
async function ready(chart: SyncChart): Promise<void> {
  await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="bar"], [part="point"], canvas').length > 0);
  if (chart.localName !== 'lr-lite-chart') {
    const core = chart as LyraChart;
    const allocation = core as unknown as {
      lastObservedInlineSize?: number;
      samplingWidth: number;
      resizeDraw: { readonly pending: boolean };
    };
    // Initial allocation changes invalidate synchronization ownership, so settle them before interaction.
    await waitUntil(() => {
      const width = allocation.lastObservedInlineSize;
      const area = core.chartArea;
      return !!core.chart && width !== undefined && Number.isFinite(width) && width > 0 &&
        allocation.samplingWidth === Math.floor(width) && !allocation.resizeDraw.pending &&
        !!area && area.width > 0 && area.height > 0;
    }, 'core chart allocation is ready for interaction');
  }
  if (typeof chart.syncGroup === 'string' && chart.syncGroup.trim() &&
      (chart.localName === 'lr-lite-chart' || (chart as any).interaction.syncCompatible()))
    await waitUntil(() => (chart as any).chartSync.enabled);
  await chart.updateComplete;
}
async function hoverMark(chart: LyraLiteChart, index: number): Promise<void> {
  const mark = chart.shadowRoot!.querySelector<SVGGraphicsElement>(`[data-index="${index}"]`)!;
  await hoverUntilMatched(mark, 'hover chart mark');
}

describe('chart synchronization', () => {
  afterEach(async () => { await resetMouse(); });

  it('keeps sync chrome styled with the owner nonce when stylesheet adoption is rejected', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    const view = frame.contentWindow!;
    const nonceDescriptor = Object.getOwnPropertyDescriptor(view, 'litNonce');
    const host = doc.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const crosshair = doc.createElement('div');
    crosshair.setAttribute('part', 'sync-crosshair');
    root.append(crosshair);
    doc.body.append(host);
    let rejected = 0;
    Object.defineProperty(root, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => { rejected += 1; throw new TypeError('stylesheet adoption unavailable'); },
    });
    Object.defineProperty(view, 'litNonce', { configurable: true, value: 'chart-style-nonce' });
    let release: (() => void) | undefined;
    try {
      release = adoptChartSyncStyles(host);
      expect(rejected).to.equal(1);
      expect(root.querySelectorAll('style').length).to.equal(1);
      expect(root.querySelector('style')!.nonce).to.equal('chart-style-nonce');
      expect(view.getComputedStyle(crosshair).position).to.equal('absolute');
      expect(view.getComputedStyle(crosshair).pointerEvents).to.equal('none');
      release();
      expect(root.querySelectorAll('style').length).to.equal(0);
      expect(view.getComputedStyle(crosshair).position).to.equal('static');
    } finally {
      release?.();
      Reflect.deleteProperty(root, 'adoptedStyleSheets');
      if (nonceDescriptor) Object.defineProperty(view, 'litNonce', nonceDescriptor);
      else Reflect.deleteProperty(view, 'litNonce');
      host.remove();
    }
  });

  it('loads sync styles only for a group and rebinds them after adoption', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart
      .labels=${['A']} .datasets=${[{ label: 'Series', data: [1] }]}
    ></lr-lite-chart>`);
    expect(hasSyncStyles(chart.shadowRoot!)).to.equal(false);
    chart.syncGroup = 'styles';
    await ready(chart);
    expect(hasSyncStyles(chart.shadowRoot!)).to.equal(true);
    frame.contentDocument!.body.appendChild(frame.contentDocument!.adoptNode(chart));
    await chart.updateComplete;
    await waitUntil(() => (chart as any).chartSync.enabled);
    expect(hasSyncStyles(chart.shadowRoot!)).to.equal(true);
    chart.syncGroup = '';
    await chart.updateComplete;
    expect(hasSyncStyles(chart.shadowRoot!)).to.equal(false);
  });

  for (const retry of ['update', 'pointerenter', 'focusin']) it(`can retry a rejected controller import on ${retry}`, async () => {
    const host = document.createElement('div');
    document.body.append(host);
    let attempts = 0;
    const controller = new LazyChartSyncController(
      host,
      () => undefined,
      undefined,
      undefined,
      undefined,
      () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error('temporary module failure'))
          : import('./chart-sync.js');
      },
    );
    try {
      controller.update('shared', true);
      await waitUntil(() => attempts === 1);
      await aTimeout(0);
      if (retry === 'update') controller.update('shared', true);
      else host.dispatchEvent(new Event(retry));
      await waitUntil(() => controller.enabled);
      host.dispatchEvent(new Event('pointerenter'));
      expect(attempts).to.equal(2);
      controller.disconnect();
      expect(controller.enabled).to.equal(false);
    } finally {
      controller.disconnect();
      host.remove();
    }
  });

  it('uses the latest group after asynchronous controller attachment', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" .labels=${['A']} .datasets=${[{ label: 'Source', data: [1] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="latest" .labels=${['A']} .datasets=${[{ label: 'Peer', data: [2] }]}></lr-lite-chart>
    </div>`);
    const [source, peer] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    source!.syncGroup = 'obsolete';
    source!.syncGroup = 'latest';
    await ready(source!);
    await ready(peer!);
    await hoverMark(source!, 0);
    await waitUntil(() => crosshair(peer!));
    source!.syncGroup = '';
    await source!.updateComplete;
    await waitUntil(() => !crosshair(peer!));
  });

  it('notifies the renderer when synchronization enables, disables or reconnects', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    let updates = 0;
    const controller = new LazyChartSyncController(host, () => undefined, undefined,
      undefined, () => { updates += 1; });
    try {
      controller.update('render', true);
      await waitUntil(() => controller.enabled);
      expect(updates).to.equal(1);
      controller.update('render', true);
      expect(updates).to.equal(1);
      controller.update('', true);
      expect(controller.enabled).to.equal(false);
      expect(updates).to.equal(2);
      controller.disconnect();
      expect(updates).to.equal(2);
      controller.update('render', true);
      expect(controller.enabled).to.equal(true);
      expect(updates).to.equal(3);
    } finally {
      controller.disconnect();
    }
  });

  it('renders inherited histogram synchronization with a styled crosshair inside its plot', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-histogram height="8rem" bins="2" sync-group="histogram" without-animation
        style="--lr-chart-sync-crosshair-width:3px;--lr-chart-sync-crosshair-color:rgb(10,20,30)"
        .values=${[0, 1, 2, 3]}></lr-histogram>
      <lr-lite-chart height="8rem" sync-group="histogram" .datasets=${[{ label: 'Peer', data: [11, 22] }]}></lr-lite-chart>
    </div>`);
    const histogram = host.querySelector<LyraHistogram>('lr-histogram')!;
    const peer = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(histogram);
    peer.labels = histogram.labels;
    await ready(peer);
    const canvas = histogram.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await waitUntil(() => tooltip(peer).includes('11'));
    const line = histogram.shadowRoot!.querySelector<HTMLElement>('[part="sync-crosshair"]')!;
    const style = getComputedStyle(line);
    expect(style.position).to.equal('absolute');
    expect(style.borderInlineStartStyle).to.equal('solid');
    expect(style.borderInlineStartWidth).to.equal('3px');
    expect(style.borderInlineStartColor).to.equal('rgb(10, 20, 30)');
    expect(Math.abs(line.getBoundingClientRect().height - histogram.chartArea!.height)).to.be.lessThan(1);
    expect(Math.abs(line.getBoundingClientRect().top - canvas.getBoundingClientRect().top - histogram.chartArea!.top)).to.be.lessThan(1);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !crosshair(peer));
    await hoverMark(peer, 1);
    await waitUntil(() => crosshair(histogram));
    expect(tooltip(histogram)).to.contain(histogram.labels[1]);
  });

  it('clears histogram owner synchronization when derived bucket inputs change', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-histogram height="8rem" bins="2" sync-group="buckets" without-animation .values=${[0, 1, 2, 3]}></lr-histogram>
      <lr-lite-chart height="8rem" sync-group="buckets" .datasets=${[{ label: 'Peer', data: [11, 22] }]}></lr-lite-chart>
    </div>`);
    const histogram = host.querySelector<LyraHistogram>('lr-histogram')!;
    const peer = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(histogram); peer.labels = histogram.labels; await ready(peer);
    await focusByKeyboard(histogram.shadowRoot!.querySelector('canvas')!);
    await waitUntil(() => crosshair(peer));
    histogram.values = [100, 101, 102, 103];
    await histogram.updateComplete;
    await waitUntil(() => !crosshair(peer), 'derived histogram data clears its owned category');
    expect(tooltip(peer)).to.equal('');
  });

  it('syncs both ways with a builtin histogram and preserves tooltip suppression', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-histogram renderer="builtin" sync-group="builtin-buckets" without-tooltip
        height="8rem" bins="2" .values=${[0, 1, 2, 3]}></lr-histogram>
      <lr-lite-chart sync-group="builtin-buckets" height="8rem"
        .datasets=${[{ label: 'Peer', data: [11, 22] }]}></lr-lite-chart>
    </div>`);
    const histogram = host.querySelector('lr-histogram')!;
    const child = histogram.shadowRoot!.querySelector('lr-lite-chart')!;
    const peer = host.querySelector('lr-lite-chart')!;
    peer.labels = histogram.labels;
    await ready(child);
    await ready(peer);
    await hoverMark(child, 0);
    await waitUntil(() => crosshair(peer) && tooltip(peer).includes('11'));
    await hoverMark(peer, 1);
    await waitUntil(() => crosshair(child));
    expect(tooltip(child)).to.equal('');
  });

  it('shows peer values and a crosshair at its reordered category across lite renderers', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group=" metrics " .labels=${['A', 'B']} .datasets=${[{ label: 'Source', data: [2, 8] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" type="line" sync-group="metrics" .labels=${['B', 'A']} .datasets=${[{ label: 'Peer', data: [70, 30] }, { label: 'Other', data: [40, 20] }]}></lr-lite-chart>
    </div>`);
    const [source, peer] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    await ready(source!); await ready(peer!);
    await hoverMark(source!, 1);
    await waitUntil(() => crosshair(peer!), 'peer crosshair');
    expect(tooltip(peer!)).to.contain('Peer'); expect(tooltip(peer!)).to.contain('70');
    expect(tooltip(peer!)).to.contain('Other'); expect(tooltip(peer!)).to.contain('40');
    const line = peer!.shadowRoot!.querySelector<HTMLElement>('[part="sync-crosshair"]')!;
    const point = peer!.shadowRoot!.querySelector<SVGGraphicsElement>('[data-index="0"]')!;
    expect(Math.abs(line.getBoundingClientRect().x - point.getBoundingClientRect().x - point.getBoundingClientRect().width / 2)).to.be.lessThan(3);
    const axisLabels = [...peer!.shadowRoot!.querySelectorAll('[part="axis-label"]')];
    const lowestLabelTop = Math.max(...axisLabels.map((label) => label.getBoundingClientRect().top));
    expect(line.getBoundingClientRect().bottom).to.be.lessThan(lowestLabelTop);
  });

  it('synchronizes keyboard navigation between core and lite without peer activation or focus', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-chart height="8rem" sync-group="keys" .labels=${['A', 'B']} .datasets=${[{ label: 'Core', data: [2, 8] }]}></lr-chart>
      <lr-lite-chart height="8rem" sync-group="keys" .labels=${['B', 'A']} .datasets=${[{ label: 'Lite', data: [70, 30] }]}></lr-lite-chart>
    </div>`);
    const core = host.querySelector<LyraChart>('lr-chart')!;
    const lite = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(core); await ready(lite);
    let activated = 0; lite.addEventListener('lr-datum-activate', () => activated++);
    const canvas = core.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => tooltip(lite).includes('70'));
    expect(crosshair(core)).to.equal(true);
    expect(activated).to.equal(0); expect(lite.selectedIndices).to.deep.equal([]);
    expect(core.shadowRoot!.activeElement === canvas).to.equal(true);
    const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    handled.preventDefault();
    canvas.dispatchEvent(handled);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true, cancelable: true }));
    expect(crosshair(lite), 'a handled or composing Escape keeps the shared cue').to.equal(true);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !crosshair(lite));
  });

  it('preserves ungrouped SVG titles and does not publish between ungrouped charts', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" .labels=${['A']} .datasets=${[{ label: 'S', data: [2] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" .labels=${['A']} .datasets=${[{ label: 'P', data: [4] }]}></lr-lite-chart>
    </div>`);
    const [source, peer] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    await ready(source!); await ready(peer!); await hoverMark(source!, 0);
    expect(crosshair(source!)).to.equal(false); expect(crosshair(peer!)).to.equal(false);
    expect(source!.shadowRoot!.querySelectorAll('[part="bar"] title').length).to.equal(1);
  });

  it('synchronizes real pointer interaction core to core and lite to core with recipient formatting', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-chart height="8rem" sync-group="all" .config=${{ options: { animation: false } }} .labels=${['A', 'B']} .datasets=${[{ label: 'Source', data: [2, 8] }]}></lr-chart>
      <lr-chart height="8rem" type="line" sync-group="all" .config=${{ options: { animation: false } }} .labels=${['B', 'A']} .datasets=${[{ label: 'Peer', data: [70, 30] }]}
        .valueFormatter=${(value: number) => `unit ${value}`}></lr-chart>
      <lr-lite-chart height="8rem" sync-group="all" .labels=${['A', 'B']} .datasets=${[{ label: 'Lite', data: [4, 9] }]}></lr-lite-chart>
    </div>`);
    const [source, peer] = [...host.querySelectorAll<LyraChart>('lr-chart')];
    const lite = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(source!); await ready(peer!); await ready(lite);
    const meta = source!.chart!.getDatasetMeta!(0) as unknown as { data: { x: number; y: number; base: number }[] };
    const point = meta.data[1]!;
    const canvas = source!.shadowRoot!.querySelector('canvas')!;
    await hoverUntilMatched(canvas, 'hover core chart mark', (bounds) => [bounds.left + point.x, bounds.top + (point.y + point.base) / 2]);
    await waitUntil(() => tooltip(peer!).includes('unit 70'));
    expect(tooltip(peer!)).to.contain('Peer');
    await hoverMark(lite, 0);
    await waitUntil(() => tooltip(peer!).includes('unit 30'));
    expect(tooltip(source!)).to.contain('2');
  });

  it('honors raw effective data, tooltip callbacks/filter and suppression including title-only tooltips', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="raw" .labels=${['B']} .datasets=${[{ label: 'Source', data: [4] }]}></lr-lite-chart>
      <lr-chart height="8rem" sync-group="raw" .labels=${['ignored']} .datasets=${[{ label: 'Ignored', data: [99] }]}
        .config=${{ type: 'line', data: { labels: ['B'], datasets: [{ label: 'Raw', data: [12] }, { label: 'Filtered', data: [33] }] },
          options: { plugins: { tooltip: { filter: (item: { datasetIndex: number }) => item.datasetIndex === 0,
            callbacks: { title: () => ['First title', 'Second title'], label: () => [], footer: () => ['Footer'] } } } } }}></lr-chart>
      <lr-chart height="8rem" sync-group="raw" without-tooltip .labels=${['B']} .datasets=${[{ label: 'Suppressed', data: [5] }]}></lr-chart>
      <lr-chart height="8rem" sync-group="raw" .labels=${['B']} .datasets=${[{ label: 'Configured', data: [6] }]}
        .config=${{ options: { plugins: { tooltip: { enabled: false } } } }}></lr-chart>
    </div>`);
    const lite = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    const [raw, suppressed, configured] = [...host.querySelectorAll<LyraChart>('lr-chart')];
    for (const chart of [lite, raw!, suppressed!, configured!]) await ready(chart);
    await hoverMark(lite, 0);
    await waitUntil(() => crosshair(raw!));
    expect(tooltip(raw!)).to.contain('First title'); expect(tooltip(raw!)).to.contain('Second title'); expect(tooltip(raw!)).to.contain('Footer');
    expect(tooltip(raw!)).to.not.contain('Ignored'); expect(tooltip(raw!)).to.not.contain('Filtered');
    const model = raw!.chart as unknown as { tooltip: { title: string[] } };
    expect(model.tooltip.title).to.deep.equal(['First title', 'Second title']);
    expect(crosshair(suppressed!)).to.equal(true); expect(tooltip(suppressed!)).to.equal('');
    expect(crosshair(configured!)).to.equal(true); expect(tooltip(configured!)).to.equal('');
  });

  it('uses exact labels, first eligible duplicates and retains the source duplicate', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="duplicates" .labels=${['Same', 'Same', '']} .datasets=${[{ label: 'S', data: [1, 9, 8] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="duplicates" skip-zero .labels=${['Same', 'Same', 'same']} .datasets=${[{ label: 'P', data: [0, 7, 4] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="duplicates" .labels=${['same']} .datasets=${[{ label: 'Case', data: [2] }]}></lr-lite-chart>
    </div>`);
    const [source, peer, mismatch] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    for (const chart of [source!, peer!, mismatch!]) await ready(chart);
    await hoverMark(source!, 1);
    await waitUntil(() => crosshair(peer!));
    expect(tooltip(source!)).to.contain('9'); expect(tooltip(peer!)).to.contain('7');
    expect(crosshair(mismatch!)).to.equal(false);
    expect(source!.shadowRoot!.querySelectorAll('[part="bar"] title').length).to.equal(0);
    await hoverMark(source!, 2);
    await waitUntil(() => !crosshair(peer!));
  });

  it('selects the lowest eligible line category without sorting and preserves explicit source indices', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" height="8rem"
      .labels=${['Tie', 'Same', 'Same']}
      .datasets=${[
        { label: 'First', data: [1, null, 3] },
        { label: 'Second', data: [2, 4, 5] },
      ]}></lr-lite-chart>`);
    await ready(chart);
    const svg = chart.shadowRoot!.querySelector('svg')!;
    const querySelector = svg.querySelector.bind(svg);
    const selected: string[] = [];
    Object.defineProperty(svg, 'querySelector', {
      configurable: true,
      value: (selector: string) => {
        selected.push(selector);
        return querySelector(selector);
      },
    });
    const present = (label: string, sourceIndex?: number) =>
      (chart as unknown as { plot: { syncPresentation(label: string, sourceIndex?: number): unknown } })
        .plot.syncPresentation(label, sourceIndex);
    const originalSort = Array.prototype.sort;
    let sorts = 0;
    try {
      Array.prototype.sort = function (compare) {
        sorts++;
        return originalSort.call(this, compare);
      };
      present('Same');
      expect(selected.at(-1)).to.equal('[data-dataset-index="1"][data-index="1"]');
      expect(sorts).to.equal(0);
    } finally {
      Array.prototype.sort = originalSort;
      Reflect.deleteProperty(svg, 'querySelector');
    }

    const selectedAfter = chart.shadowRoot!.querySelector('svg')!;
    const originalQuery = selectedAfter.querySelector.bind(selectedAfter);
    const explicit: string[] = [];
    Object.defineProperty(selectedAfter, 'querySelector', {
      configurable: true,
      value: (selector: string) => {
        explicit.push(selector);
        return originalQuery(selector);
      },
    });
    try {
      present('Tie');
      expect(explicit.at(-1)).to.equal('[data-dataset-index="0"][data-index="0"]');
      present('Tie', 0);
      expect(explicit.at(-1)).to.equal('[data-dataset-index="0"][data-index="0"]');
      present('Same', null as unknown as number);
      expect(explicit.at(-1)).to.equal('[data-dataset-index="1"][data-index="1"]');
      present('Same', 2);
      expect(explicit.at(-1)).to.equal('[data-dataset-index="0"][data-index="2"]');
    } finally {
      Reflect.deleteProperty(selectedAfter, 'querySelector');
    }
  });

  it('isolates group names and clears missing/nonfinite categories', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="G" .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [1, 2] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="G" .labels=${['A', 'B']} .datasets=${[{ label: 'P', data: [4, null] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="g" .labels=${['A', 'B']} .datasets=${[{ label: 'O', data: [7, 8] }]}></lr-lite-chart>
    </div>`);
    const [source, peer, other] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    for (const chart of [source!, peer!, other!]) await ready(chart);
    await hoverMark(source!, 0); await waitUntil(() => crosshair(peer!));
    expect(crosshair(other!)).to.equal(false);
    await hoverMark(source!, 1); await waitUntil(() => !crosshair(peer!));
  });

  it('does not admit horizontal, noncategorical or unsupported effective core configurations', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="types" .labels=${['A']} .datasets=${[{ label: 'S', data: [1] }]}></lr-lite-chart>
      <lr-chart height="8rem" sync-group="types" index-axis="y" .labels=${['A']} .datasets=${[{ label: 'H', data: [2] }]}></lr-chart>
      <lr-chart height="8rem" sync-group="types" .config=${{ type: 'pie', data: { labels: ['A'], datasets: [{ label: 'Pie', data: [3] }] } }}></lr-chart>
      <lr-chart height="8rem" sync-group="types" .labels=${['A']} .datasets=${[{ label: 'Linear', data: [4] }]}
        .config=${{ options: { scales: { x: { type: 'linear' } } } }}></lr-chart>
    </div>`);
    const source = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    const peers = [...host.querySelectorAll<LyraChart>('lr-chart')];
    await ready(source); for (const peer of peers) await ready(peer);
    await hoverMark(source, 0); await waitUntil(() => crosshair(source));
    expect(peers.map(crosshair)).to.deep.equal([false, false, false]);
  });

  it('clears owner dataset replacement and immediately recomputes recipient data', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-chart height="8rem" sync-group="data" .labels=${['A']} .datasets=${[{ label: 'Owner', data: [1] }]}></lr-chart>
      <lr-lite-chart height="8rem" sync-group="data" .labels=${['A']} .datasets=${[{ label: 'P', data: [4] }]}></lr-lite-chart>
    </div>`);
    const owner = host.querySelector<LyraChart>('lr-chart')!; const peer = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(owner); await ready(peer);
    await focusByKeyboard(owner.shadowRoot!.querySelector('canvas')!);
    await waitUntil(() => tooltip(peer).includes('4'));
    peer.datasets = [{ label: 'Updated', data: [17] }]; await peer.updateComplete;
    await waitUntil(() => tooltip(peer).includes('17'));
    owner.datasets = [{ label: 'New owner', data: [9] }]; await owner.updateComplete;
    await waitUntil(() => !crosshair(peer));
  });

  it('clears when keyboard navigation reaches a missing category label', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-chart height="8rem" sync-group="missing" .labels=${['A']} .datasets=${[{ label: 'S', data: [1, 2] }]}></lr-chart>
      <lr-lite-chart height="8rem" sync-group="missing" .labels=${['A']} .datasets=${[{ label: 'P', data: [7] }]}></lr-lite-chart>
    </div>`);
    const owner = host.querySelector<LyraChart>('lr-chart')!; const peer = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(owner); await ready(peer); await focusByKeyboard(owner.shadowRoot!.querySelector('canvas')!);
    await waitUntil(() => crosshair(peer)); await sendKeys({ press: 'End' }); await waitUntil(() => !crosshair(peer));
  });

  it('filters hidden core datasets and clears the state of an owner without visible marks', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-chart height="8rem" sync-group="hidden" .labels=${['A', 'B']} .hiddenDatasets=${[1]}
        .datasets=${[{ label: 'Visible', data: [1, null] }, { label: 'Hidden', data: [4, 9] }]}></lr-chart>
      <lr-lite-chart height="8rem" sync-group="hidden" .labels=${['A', 'B']} .datasets=${[{ label: 'P', data: [7, 8] }]}></lr-lite-chart>
    </div>`);
    const owner = host.querySelector<LyraChart>('lr-chart')!; const peer = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(owner); await ready(peer); await focusByKeyboard(owner.shadowRoot!.querySelector('canvas')!);
    await waitUntil(() => tooltip(peer).includes('7'));
    expect(tooltip(owner)).to.not.contain('Hidden');
    await sendKeys({ press: 'End' });
    await waitUntil(() => tooltip(peer).includes('7'), 'the last visible mark is in the first category');
    owner.hiddenDatasets = [0, 1]; await owner.updateComplete; await waitUntil(() => !crosshair(peer));
  });

  it('clears on group removal, restores native titles and resets remote Chart.js active tooltip', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="remove" .labels=${['A']} .datasets=${[{ label: 'Owner', data: [1] }]}></lr-lite-chart>
      <lr-chart height="8rem" sync-group="remove" .labels=${['A']} .datasets=${[{ label: 'P', data: [4] }]}></lr-chart>
    </div>`);
    const owner = host.querySelector<LyraLiteChart>('lr-lite-chart')!; const peer = host.querySelector<LyraChart>('lr-chart')!;
    await ready(owner); await ready(peer); await hoverMark(owner, 0); await waitUntil(() => crosshair(peer));
    peer.removeAttribute('sync-group'); await peer.updateComplete;
    const runtime = peer.chart as unknown as { tooltip: { getActiveElements(): unknown[] } };
    expect(crosshair(peer)).to.equal(false); expect(runtime.tooltip.getActiveElements().length).to.equal(0);
    owner.removeAttribute('sync-group'); await owner.updateComplete;
    await waitUntil(() => owner.shadowRoot!.querySelectorAll('[part="bar"] title').length === 1,
      'native SVG titles return after leaving synchronization');
    expect(crosshair(owner)).to.equal(false); expect(owner.shadowRoot!.querySelectorAll('[part="bar"] title').length).to.equal(1);
  });

  it('preserves a newer owner against stale leaves and clears pointer cancellation', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="owner" .labels=${['A']} .datasets=${[{ label: 'First', data: [1] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="owner" .labels=${['A']} .datasets=${[{ label: 'Second', data: [2] }]}></lr-lite-chart>
    </div>`);
    const [first, second] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    await ready(first!); await ready(second!); await hoverMark(first!, 0); await hoverMark(second!, 0);
    first!.dispatchEvent(new PointerEvent('pointerleave')); await first!.updateComplete;
    expect(crosshair(second!)).to.equal(true);
    second!.dispatchEvent(new PointerEvent('pointercancel')); expect(crosshair(first!)).to.equal(false);
  });

  it('clears when keyboard focus leaves marks for same-chart chrome while marks remain navigable', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="blur" data-table-toggle .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [1, 2] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="blur" .labels=${['A', 'B']} .datasets=${[{ label: 'P', data: [4, 5] }]}></lr-lite-chart>
    </div>`);
    const [owner, peer] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    await ready(owner!); await ready(peer!);
    await focusByKeyboard(owner!.shadowRoot!.querySelector('[data-mark-index="0"]') as unknown as HTMLElement);
    await sendKeys({ press: 'ArrowRight' }); await waitUntil(() => tooltip(peer!).includes('5'));
    await sendKeys({ press: 'Tab' }); await waitUntil(() => !crosshair(peer!));
  });

  it('joins across arbitrary shadow roots and clears scrolling inside a shadow ancestor', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px"><div id="left"></div><div id="right"></div></div>`);
    const left = host.querySelector('#left')!.attachShadow({ mode: 'open' });
    const right = host.querySelector('#right')!.attachShadow({ mode: 'open' });
    const scroller = document.createElement('div'); scroller.style.cssText = 'height:200px;overflow:auto;'; left.append(scroller);
    const source = document.createElement('lr-lite-chart') as LyraLiteChart;
    const peer = document.createElement('lr-lite-chart') as LyraLiteChart;
    for (const chart of [source, peer]) { chart.syncGroup = 'shadow'; chart.labels = ['A']; chart.datasets = [{ label: 'S', data: [4] }]; }
    source.height = '128px';
    const spacer = document.createElement('div'); spacer.style.height = '200px';
    scroller.append(source, spacer); right.append(peer); await ready(source); await ready(peer);
    expect(scroller.scrollHeight - scroller.clientHeight).to.be.at.least(50);
    const mark = source.shadowRoot!.querySelector('[data-mark-index="0"]') as unknown as HTMLElement;
    const markRect = mark.getBoundingClientRect(); const scrollRect = scroller.getBoundingClientRect();
    expect(markRect.top).to.be.at.least(scrollRect.top);
    expect(markRect.bottom).to.be.at.most(scrollRect.bottom);
    expect(scroller.scrollTop).to.equal(0);
    await focusByKeyboard(mark);
    await waitUntil(() => crosshair(peer));
    expect(scroller.scrollTop).to.equal(0);
    scroller.scrollTop = 50;
    await waitUntil(() => scroller.scrollTop === 50);
    await waitUntil(() => !crosshair(peer));
  });

  it('isolates documents, clears adoption ownership and leaves reconnect transient state empty', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="document" .labels=${['A']} .datasets=${[{ label: 'S', data: [4] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="document" .labels=${['A']} .datasets=${[{ label: 'P', data: [7] }]}></lr-lite-chart><iframe></iframe>
    </div>`);
    const [source, peer] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    await ready(source!); await ready(peer!); await hoverMark(source!, 0); await waitUntil(() => crosshair(peer!));
    const doc = host.querySelector('iframe')!.contentDocument!;
    doc.body.append(doc.adoptNode(source!)); await ready(source!);
    expect(crosshair(peer!)).to.equal(false); expect(crosshair(source!)).to.equal(false);
    await hoverMark(peer!, 0); await waitUntil(() => crosshair(peer!)); expect(crosshair(source!)).to.equal(false);
    source!.remove(); host.prepend(source!); await ready(source!);
    peer!.remove(); await peer!.updateComplete; expect(crosshair(source!)).to.equal(false);
    host.append(peer!); await ready(peer!); expect(crosshair(peer!)).to.equal(false);
  });

  it('reprojects resized recipient geometry and keeps scroll-layout tooltip inside its visible allocation', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="geometry" .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'S', data: [1, 2, 3] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="geometry" .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'P', data: [4, 5, 6] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="geometry" layout="scroll" bar-width="300" .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'Scroll', data: [7, 8, 9] }]}></lr-lite-chart>
    </div>`);
    const [source, peer, scroll] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    for (const chart of [source!, peer!, scroll!]) await ready(chart);
    await focusByKeyboard(source!.shadowRoot!.querySelector('[data-mark-index="2"]') as unknown as HTMLElement);
    await waitUntil(() => crosshair(peer!)); const before = peer!.shadowRoot!.querySelector('[part="sync-crosshair"]')!.getBoundingClientRect().x;
    peer!.style.width = '320px';
    await waitUntil(() => Math.abs(peer!.shadowRoot!.querySelector('[part="sync-crosshair"]')!.getBoundingClientRect().x - before) > 20);
    const mark = peer!.shadowRoot!.querySelector('[data-index="2"]')!.getBoundingClientRect();
    const hair = peer!.shadowRoot!.querySelector('[part="sync-crosshair"]')!.getBoundingClientRect();
    expect(Math.abs(hair.x - mark.x - mark.width / 2)).to.be.lessThan(3);
    const base = scroll!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!; base.scrollLeft = 300;
    await aTimeout(80);
    const tip = scroll!.shadowRoot!.querySelector('[part="sync-tooltip"]')!.getBoundingClientRect();
    const bounds = base.getBoundingClientRect(); expect(tip.left).to.be.at.least(bounds.left - 1); expect(tip.right).to.be.at.most(bounds.right + 1);
  });

  it('preserves RTL keyboard navigation, localized lite formatting and silent peer announcements', async () => {
    const host = await fixture<HTMLDivElement>(html`<div dir="rtl" style="width:600px">
      <lr-lite-chart height="8rem" sync-group="rtl" .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [1, 2] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="rtl" .labels=${['A', 'B']} .datasets=${[{ label: 'P', data: [4, 5] }]}
        .strings=${{ liteChartBarLabel: '{series} custom {label} {value}' }}></lr-lite-chart>
    </div>`);
    const [owner, peer] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    await ready(owner!); await ready(peer!);
    let announcements = 0;
    const region = peer!.shadowRoot!.querySelector('lr-live-region') as unknown as { announce: (...args: unknown[]) => void };
    const original = region.announce; region.announce = () => { announcements++; };
    try {
      await focusByKeyboard(owner!.shadowRoot!.querySelector('[data-mark-index="0"]') as unknown as HTMLElement);
      // Category plots are not mirrored under RTL, so ArrowRight reaches the mark on the right.
      await sendKeys({ press: 'ArrowRight' }); await waitUntil(() => tooltip(peer!).includes('custom B 5'));
      expect(announcements).to.equal(0); expect(peer!.shadowRoot!.activeElement === null).to.equal(true);
    } finally { region.announce = original; }
  });


  it('renders the native animated core tooltip with configured visual callbacks and clears its pixels', async () => {
    let colorCalls = 0;
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="native" .labels=${['A']} .datasets=${[{ label: 'S', data: [1] }]}></lr-lite-chart>
      <lr-chart height="12rem" sync-group="native" .labels=${['A']} .datasets=${[{ label: 'P', data: [7] }]}
        .config=${{ options: { plugins: { tooltip: { backgroundColor: 'rgb(10, 20, 30)', usePointStyle: true,
          bodyFont: { size: 18 }, padding: 10, callbacks: {
            labelColor: () => { colorCalls++; return { backgroundColor: 'rgb(200, 30, 10)', borderColor: 'rgb(30, 10, 200)' }; },
            labelTextColor: () => 'rgb(40, 180, 60)', labelPointStyle: () => ({ pointStyle: 'triangle', rotation: 30 }),
          } } } } }}></lr-chart>
    </div>`);
    const owner = host.querySelector<LyraLiteChart>('lr-lite-chart')!; const peer = host.querySelector<LyraChart>('lr-chart')!;
    await ready(owner); await ready(peer);
    await focusByKeyboard(owner.shadowRoot!.querySelector('[data-mark-index="0"]') as unknown as HTMLElement);
    const runtime = peer.chart as unknown as { tooltip: {
      opacity: number; x: number; y: number; width: number; height: number;
      options: { bodyFont: { size: number }; padding: number };
      labelColors: { backgroundColor: string }[]; labelTextColors: string[]; labelPointStyles: { pointStyle: string }[];
    } };
    await waitUntil(() => runtime.tooltip.opacity > 0.95, 'animated native tooltip becomes visible', { timeout: 2000 });
    expect(colorCalls).to.be.greaterThan(0); expect(runtime.tooltip.options.bodyFont.size).to.equal(18);
    expect(runtime.tooltip.options.padding).to.equal(10); expect(runtime.tooltip.labelColors[0]!.backgroundColor).to.equal('rgb(200, 30, 10)');
    expect(runtime.tooltip.labelTextColors[0]).to.equal('rgb(40, 180, 60)'); expect(runtime.tooltip.labelPointStyles[0]!.pointStyle).to.equal('triangle');
    const canvas = peer.shadowRoot!.querySelector('canvas')!; const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const pixel = () => [...canvas.getContext('2d')!.getImageData(Math.round((runtime.tooltip.x + runtime.tooltip.width / 2) * ratio), Math.round((runtime.tooltip.y + runtime.tooltip.height - 3) * ratio), 1, 1).data].slice(0, 3);
    await waitUntil(() => pixel().join() === '10,20,30', 'native tooltip actually paints the configured background', { timeout: 2000 });
    await sendKeys({ press: 'Escape' }); await waitUntil(() => runtime.tooltip.opacity === 0, 'native tooltip disappears', { timeout: 2000 });
    expect(crosshair(peer)).to.equal(false);
  });


  it('places grouped bar crosshairs at their category centers in both renderers', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-lite-chart height="8rem" sync-group="center" .labels=${['B']} .datasets=${[{ label: 'Source', data: [1] }]}></lr-lite-chart>
      <lr-lite-chart height="8rem" sync-group="center" .labels=${['A', 'B']}
        .datasets=${[{ label: 'One', data: [2, 3] }, { label: 'Two', data: [4, 5] }]}></lr-lite-chart>
      <lr-chart height="8rem" sync-group="center" .labels=${['B', 'A']}
        .config=${{ options: { animation: false } }}
        .datasets=${[{ label: 'One', data: [2, 3] }, { label: 'Two', data: [4, 5] }]}></lr-chart>
    </div>`);
    const [source, lite] = [...host.querySelectorAll<LyraLiteChart>('lr-lite-chart')]; const core = host.querySelector<LyraChart>('lr-chart')!;
    await ready(source!); await ready(lite!); await ready(core); await hoverMark(source!, 0); await waitUntil(() => crosshair(core));
    const label = lite!.shadowRoot!.querySelector<SVGTextElement>('[part="axis-label"][data-full-label="B"]')!;
    const matrix = label.getScreenCTM()!;
    const categoryX = matrix.a * label.x.baseVal[0]!.value + matrix.c * label.y.baseVal[0]!.value + matrix.e;
    const liteHair = lite!.shadowRoot!.querySelector('[part="sync-crosshair"]')!.getBoundingClientRect();
    expect(Math.abs(liteHair.x - categoryX)).to.be.lessThan(3);
    const runtime = core.chart as unknown as { scales: { x: { getPixelForValue(index: number): number } } };
    const coreHair = core.shadowRoot!.querySelector('[part="sync-crosshair"]')!.getBoundingClientRect();
    const canvas = core.shadowRoot!.querySelector('canvas')!.getBoundingClientRect();
    expect(Math.abs(coreHair.x - canvas.x - runtime.scales.x.getPixelForValue(0))).to.be.lessThan(3);
  });

});

it('clears active synchronization when an accepted dataset legend action hides its owner series', async () => {
  // Finish the cold import before timing allocation and synchronization.
  expect((await preloadCharts()).core).to.equal(true);
  const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
    <lr-chart without-animation height="8rem" sync-group="legend-owner" .labels=${['A']}
      .datasets=${[{ label: 'Owner', data: [1] }]}></lr-chart>
    <lr-lite-chart height="8rem" sync-group="legend-owner" .labels=${['A']}
      .datasets=${[{ label: 'Recipient', data: [4] }]}></lr-lite-chart>
  </div>`);
  const owner = host.querySelector<LyraChart>('lr-chart')!;
  const recipient = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await ready(owner); await ready(recipient);
  await focusByKeyboard(owner.shadowRoot!.querySelector('canvas')!);
  await waitUntil(() => tooltip(recipient).includes('4'));
  owner.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!.click();
  await owner.updateComplete;
  await waitUntil(() => !crosshair(recipient));
  expect(tooltip(recipient)).to.equal('');
  expect(owner.hiddenDatasets).to.deep.equal([0]);
});

describe('chart synchronization controller boundaries', () => {
  function stage(): { host: HTMLElement; container: HTMLElement; release(): void } {
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    container.style.cssText = 'position:relative;inline-size:200px;block-size:100px';
    host.shadowRoot!.append(container);
    document.body.append(host);
    return { host, container, release: () => host.remove() };
  }
  const parts = (container: HTMLElement, part: string): number => container.querySelectorAll(`[part="${part}"]`).length;

  it('leaves its group when the name is cleared, the chart becomes incompatible or the host detaches', () => {
    const { host, container, release } = stage();
    const controller = new ChartSyncController(host, () => ({ container, x: 10, top: 0, height: 50 }));
    try {
      controller.update('  ', true);
      expect(controller.enabled).to.equal(false);
      controller.update('leave-group', false);
      expect(controller.enabled).to.equal(false);
      controller.update('leave-group', true);
      expect(controller.enabled).to.equal(true);
      controller.update('', true);
      expect(controller.enabled).to.equal(false);
      controller.update(' leave-group ', true);
      expect(controller.enabled).to.equal(true);
      controller.update(42, true);
      expect(controller.enabled).to.equal(false);
      controller.update('leave-group', true);
      expect(controller.enabled).to.equal(true);
      release();
      controller.update('leave-group', true);
      expect(controller.enabled).to.equal(false);
    } finally {
      controller.disconnect();
      release();
    }
  });

  it('cancels a pending presentation when the active category is cleared within the same frame', async () => {
    const { host, container, release } = stage();
    const projected: string[] = [];
    const controller = new ChartSyncController(host, (label) => {
      projected.push(label);
      return { container, x: 10, top: 0, height: 50 };
    });
    try {
      controller.update('cancel-group', true);
      controller.publish('Q1', 0);
      controller.clear();
      await twoFrames();
      expect(projected).to.deep.equal([]);
      expect(parts(container, 'sync-crosshair')).to.equal(0);
      controller.publish('Q2', 1);
      await waitUntil(() => parts(container, 'sync-crosshair') === 1, 'a later category presents normally');
      expect(projected).to.deep.equal(['Q2']);
    } finally {
      controller.disconnect();
      release();
    }
  });

  it('dismisses a shown presentation with Escape while focus is elsewhere, in every peer', async () => {
    const first = stage();
    const second = stage();
    const a = new ChartSyncController(first.host, () => ({ container: first.container, x: 10, top: 0, height: 50 }));
    const b = new ChartSyncController(second.host, () => ({ container: second.container, x: 10, top: 0, height: 50 }));
    try {
      a.update('escape-group', true);
      b.update('escape-group', true);
      a.publish('Q1', 0);
      await waitUntil(() => parts(second.container, 'sync-crosshair') === 1, 'the peer presents');
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
      expect(parts(first.container, 'sync-crosshair')).to.equal(0);
      expect(parts(second.container, 'sync-crosshair')).to.equal(0);
      a.publish('Q2', 1);
      await waitUntil(() => parts(second.container, 'sync-crosshair') === 1, 'a later category presents again');
    } finally {
      a.disconnect();
      b.disconnect();
      first.release();
      second.release();
    }
  });

  it('draws no overlay when the projected geometry cannot be placed', async () => {
    const { host, container, release } = stage();
    let presentation: ChartSyncPresentation = { container, x: 10, top: 0, height: 50 };
    const controller = new ChartSyncController(host, () => presentation);
    try {
      controller.update('unplaceable-group', true);
      const attempts: [string, ChartSyncPresentation][] = [
        ['non-finite x', { container, x: Number.NaN, top: 0, height: 50 }],
        ['non-finite top', { container, x: 10, top: Number.POSITIVE_INFINITY, height: 50 }],
        ['empty height', { container, x: 10, top: 0, height: 0 }],
      ];
      for (const [name, candidate] of attempts) {
        presentation = candidate;
        controller.publish(name, 0);
        await twoFrames();
        expect(parts(container, 'sync-crosshair'), name).to.equal(0);
      }
      container.style.inlineSize = '0px';
      presentation = { container, x: 10, top: 0, height: 50 };
      controller.publish('collapsed', 0);
      await twoFrames();
      expect(parts(container, 'sync-crosshair'), 'collapsed container').to.equal(0);
      container.style.inlineSize = '200px';
      controller.publish('placeable', 0);
      await waitUntil(() => parts(container, 'sync-crosshair') === 1, 'a placeable geometry draws the crosshair');
    } finally {
      controller.disconnect();
      release();
    }
  });

  it('renders only the non-empty lines of a synchronized tooltip', async () => {
    const { host, container, release } = stage();
    let tooltip: ChartSyncPresentation['tooltip'] = { title: '', rows: ['first', 'second'] };
    const controller = new ChartSyncController(host, () => ({ container, x: 10, top: 0, height: 50, tooltip }));
    const lines = (): string => [...container.querySelectorAll('[part="sync-tooltip"] bdi')].map((line) => line.textContent).join('|');
    try {
      controller.update('lines-group', true);
      controller.publish('A', 0);
      await waitUntil(() => lines() === 'first|second', 'rows without a title');
      tooltip = { title: 'Only title', rows: [] };
      controller.publish('B', 1);
      await waitUntil(() => lines() === 'Only title', 'a title without rows');
      tooltip = { title: '', rows: [] };
      controller.publish('C', 2);
      await waitUntil(() => parts(container, 'sync-tooltip') === 0, 'an empty tooltip is not drawn');
      expect(parts(container, 'sync-crosshair')).to.equal(1);
    } finally {
      controller.disconnect();
      release();
    }
  });
});

describe('lazy chart synchronization loading boundaries', () => {
  it('creates no controller when the owner leaves or the host detaches while the module is loading', async () => {
    const module = await import('./chart-sync.js');
    for (const leave of ['disconnect', 'detach'] as const) {
      const host = document.createElement('div');
      document.body.append(host);
      let finish!: (value: typeof module) => void;
      const loading = new Promise<typeof module>((resolve) => { finish = resolve; });
      let ready = 0;
      const controller = new LazyChartSyncController(host, () => undefined, undefined, undefined, () => { ready += 1; }, () => loading);
      try {
        controller.update('loading-group', true);
        if (leave === 'disconnect') controller.disconnect();
        else host.remove();
        finish(module);
        await aTimeout(20);
        expect(controller.enabled, leave).to.equal(false);
        expect(ready, leave).to.equal(0);
      } finally {
        controller.disconnect();
        host.remove();
      }
    }
  });
});

describe('chart synchronization style nonce', () => {
  it('uses the page nonce when the owner window has none and omits it when neither exists', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    const host = doc.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    doc.body.append(host);
    Object.defineProperty(root, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => { throw new TypeError('stylesheet adoption unavailable'); },
    });
    const pageNonce = Object.getOwnPropertyDescriptor(globalThis, 'litNonce');
    let release: (() => void) | undefined;
    try {
      Reflect.deleteProperty(globalThis, 'litNonce');
      release = adoptChartSyncStyles(host);
      expect(root.querySelectorAll('style').length).to.equal(1);
      expect(root.querySelector('style')!.hasAttribute('nonce')).to.equal(false);
      release();
      Object.defineProperty(globalThis, 'litNonce', { configurable: true, value: 'page-nonce' });
      release = adoptChartSyncStyles(host);
      expect(root.querySelector('style')!.nonce).to.equal('page-nonce');
    } finally {
      release?.();
      Reflect.deleteProperty(root, 'adoptedStyleSheets');
      if (pageNonce) Object.defineProperty(globalThis, 'litNonce', pageNonce);
      else Reflect.deleteProperty(globalThis, 'litNonce');
      host.remove();
    }
  });
});

describe('chart synchronization pointer focus, reentrancy and same-task moves', () => {
  afterEach(async () => { await resetMouse(); });

  it('does not publish datum 0 on pointer focus while preserving keyboard focus sync', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
      <lr-chart height="8rem" sync-group="pointer-focus" without-animation
        .labels=${['A', 'B']} .datasets=${[{ label: 'Core', data: [2, 8] }]}></lr-chart>
      <lr-lite-chart height="8rem" sync-group="pointer-focus"
        .labels=${['A', 'B']} .datasets=${[{ label: 'Lite', data: [10, 20] }]}></lr-lite-chart>
    </div>`);
    const core = host.querySelector<LyraChart>('lr-chart')!;
    const lite = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await ready(core);
    await ready(lite);

    const canvas = core.shadowRoot!.querySelector('canvas')!;
    await focusAfterPointer(canvas);
    await twoFrames();
    expect(crosshair(lite)).to.equal(false);

    canvas.blur();
    const meta = core.chart!.getDatasetMeta!(0) as unknown as { data: { x: number; y: number; base: number }[] };
    const bar = meta.data[1]!;
    await hoverUntilMatched(canvas, 'hover second bar', (bounds) => [
      bounds.left + bar.x,
      bounds.top + (bar.y + bar.base) / 2,
    ]);
    await waitUntil(() => tooltip(lite).includes('20'));
    const bounds = canvas.getBoundingClientRect();
    await sendMouse({
      type: 'click',
      position: [Math.round(bounds.left + bar.x), Math.round(bounds.top + (bar.y + bar.base) / 2)],
    });
    await twoFrames();
    expect(tooltip(lite)).to.contain('20');
    expect(tooltip(lite)).not.to.contain('10');

    await resetMouse();
    canvas.blur();
    await waitUntil(() => !crosshair(lite));
    await focusByKeyboard(canvas);
    await waitUntil(() => crosshair(lite));
  });

  it('aborts reentrant publish disconnects without leaking Escape overlays', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const view = frame.contentWindow!;
    const doc = frame.contentDocument!;
    const requestFrame = view.requestAnimationFrame;
    const cancelFrame = view.cancelAnimationFrame;
    const queued = new Map<number, FrameRequestCallback>();
    let nextId = 0;
    view.requestAnimationFrame = (callback) => {
      const id = ++nextId;
      queued.set(id, callback);
      return id;
    };
    view.cancelAnimationFrame = (id) => { queued.delete(id); };
    const tick = () => {
      const callbacks = [...queued.values()];
      queued.clear();
      for (const callback of callbacks) callback(0);
    };
    const makeHost = () => {
      const host = doc.createElement('div');
      const root = host.attachShadow({ mode: 'open' });
      const container = doc.createElement('div');
      container.style.cssText = 'position:relative;inline-size:200px;block-size:100px';
      root.append(container);
      doc.body.append(host);
      return { host, container };
    };
    const aStage = makeHost();
    const bStage = makeHost();
    const cStage = makeHost();
    const resets: string[] = [];
    let controllerA!: ChartSyncController;
    let controllerB!: ChartSyncController;
    let controllerC!: ChartSyncController;
    let disconnectOwnerInB = true;
    let disconnectBInC = false;
    controllerA = new ChartSyncController(
      aStage.host,
      () => ({ container: aStage.container, x: 10, top: 0, height: 50 }),
      () => { resets.push('a'); },
    );
    controllerB = new ChartSyncController(
      bStage.host,
      () => {
        if (disconnectOwnerInB) {
          disconnectOwnerInB = false;
          controllerA.disconnect();
        }
        return { container: bStage.container, x: 10, top: 0, height: 50 };
      },
      () => { resets.push('b'); },
    );
    controllerC = new ChartSyncController(
      cStage.host,
      () => {
        if (disconnectBInC) {
          disconnectBInC = false;
          controllerB.disconnect();
        }
        return { container: cStage.container, x: 10, top: 0, height: 50 };
      },
      () => { resets.push('c'); },
    );
    try {
      controllerA.update('reentrant-owner', true);
      controllerB.update('reentrant-owner', true);
      controllerA.publish('Q1', 0);
      tick();
      expect(aStage.container.querySelectorAll('[part="sync-crosshair"]').length).to.equal(0);
      expect(bStage.container.querySelectorAll('[part="sync-crosshair"]').length).to.equal(0);
      expect(resets).to.deep.equal(['a', 'b']);
      const escapeAfterOwner = new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
      doc.body.dispatchEvent(escapeAfterOwner);
      expect(escapeAfterOwner.defaultPrevented).to.equal(false);

      resets.length = 0;
      disconnectBInC = true;
      controllerA.update('reentrant-peer', true);
      controllerB.update('reentrant-peer', true);
      controllerC.update('reentrant-peer', true);
      controllerA.publish('Q2', 1);
      tick();
      expect(aStage.container.querySelectorAll('[part="sync-crosshair"]').length).to.equal(1);
      expect(bStage.container.querySelectorAll('[part="sync-crosshair"]').length).to.equal(0);
      expect(cStage.container.querySelectorAll('[part="sync-crosshair"]').length).to.equal(1);
      expect(resets).to.deep.equal(['b']);
      controllerA.clear();
      const escapeAfterPeer = new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
      doc.body.dispatchEvent(escapeAfterPeer);
      expect(escapeAfterPeer.defaultPrevented).to.equal(false);
    } finally {
      controllerA.disconnect();
      controllerB.disconnect();
      controllerC.disconnect();
      view.requestAnimationFrame = requestFrame;
      view.cancelAnimationFrame = cancelFrame;
    }
  });

  it('rebinds scroll targets when a synchronized core chart moves across shadow roots in the same task', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px"><div id="from"></div><div id="to"></div></div>`);
    const fromRoot = host.querySelector('#from')!.attachShadow({ mode: 'open' });
    const toRoot = host.querySelector('#to')!.attachShadow({ mode: 'open' });
    const fromScroller = document.createElement('div');
    fromScroller.style.cssText = 'height:240px;overflow:auto;';
    const fromSpacer = document.createElement('div');
    fromSpacer.style.height = '400px';
    fromRoot.append(fromScroller);
    const toScroller = document.createElement('div');
    toScroller.style.cssText = 'height:240px;overflow:auto;';
    const toSpacer = document.createElement('div');
    toSpacer.style.height = '400px';
    toRoot.append(toScroller);

    const core = document.createElement('lr-chart') as LyraChart;
    core.syncGroup = 'same-task-shadow';
    core.withoutAnimation = true;
    core.height = '120px';
    core.labels = ['A', 'B'];
    core.datasets = [{ label: 'Core', data: [2, 8] }];
    fromScroller.append(core, fromSpacer);
    toScroller.append(toSpacer);

    const peer = document.createElement('lr-lite-chart') as LyraLiteChart;
    peer.syncGroup = 'same-task-shadow';
    peer.height = '8rem';
    peer.labels = ['A', 'B'];
    peer.datasets = [{ label: 'Peer', data: [4, 9] }];
    host.append(peer);

    await ready(core);
    await ready(peer);
    const originalChart = core.chart;
    toScroller.prepend(core);
    expect(core.chart === originalChart).to.equal(true);

    await focusByKeyboard(core.shadowRoot!.querySelector('canvas')!);
    await waitUntil(() => crosshair(peer), 'peer shows crosshair after same-task shadow move');

    fromScroller.scrollTop = 50;
    await waitUntil(() => fromScroller.scrollTop === 50);
    await twoFrames();
    expect(crosshair(peer)).to.equal(true);

    toScroller.scrollTop = 50;
    await waitUntil(() => toScroller.scrollTop === 50);
    await waitUntil(() => !crosshair(peer), 'scrolling the new shadow ancestor clears sync');
  });

  for (const tag of ['lr-lite-chart', 'lr-chart'] as const) {
    it(`moves the active synchronized tooltip's overlay ownership with a receiving ${tag}`, async () => {
      const group = `moving-receiver-${tag}`;
      const host = await fixture<HTMLDivElement>(html`<div style="width:600px">
        <lr-lite-chart height="8rem" sync-group=${group} .labels=${['May', 'June']}
          .datasets=${[{ label: 'Source', data: [2, 8] }]}></lr-lite-chart>
        <div></div><div></div>
      </div>`);
      const source = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
      const from = host.children[1]!;
      const to = host.children[2]!;
      const first = from.attachShadow({ mode: 'open' });
      const second = to.attachShadow({ mode: 'closed' });
      const receiver = document.createElement(tag) as SyncChart;
      if (tag === 'lr-chart') (receiver as LyraChart).withoutAnimation = true;
      receiver.syncGroup = group;
      receiver.height = '120px';
      receiver.labels = ['May', 'June'];
      receiver.datasets = [{ label: 'Receiver', data: [41, 79] }];
      first.append(receiver);
      await ready(source);
      await ready(receiver);
      const marker = 'data-lr-open-overlay-descendant';
      const boundaries = () => [from.getAttribute(marker), to.getAttribute(marker)];
      const showingMay = () => crosshair(source) && crosshair(receiver) && tooltip(receiver).includes('41');
      await waitUntil(() => {
        source.shadowRoot!.querySelector('[data-mark-index="0"]')!
          .dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true }));
        return showingMay();
      }, 'the receiver shows its value for May');
      await twoFrames();
      expect(boundaries()).to.deep.equal(['open', null]);

      second.append(receiver);
      await receiver.updateComplete;
      await twoFrames();
      expect(showingMay(), 'the active category survives without another pointer move').to.equal(true);
      const moved = boundaries();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
      await waitUntil(() => !crosshair(source) && !crosshair(receiver), 'Escape dismisses both presentations');
      expect(boundaries(), 'both boundaries are released on dismissal').to.deep.equal([null, null]);
      expect(receiver.hasAttribute(marker)).to.equal(false);
      expect(moved, 'only the new shadow host owns the open overlay').to.deep.equal([null, 'open']);
    });
  }

  it('rebinds scroll targets when a synchronized lite chart moves across shadow roots in the same task', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="width:600px"><div></div><div></div></div>`);
    const [from, to] = [...host.children].map((element) => {
      const scroller = document.createElement('div');
      scroller.style.cssText = 'height:240px;overflow:auto;';
      const spacer = document.createElement('div');
      spacer.style.height = '400px';
      scroller.append(spacer);
      element.attachShadow({ mode: 'open' }).append(scroller);
      return scroller;
    }) as [HTMLDivElement, HTMLDivElement];
    const lite = (): LyraLiteChart => {
      const chart = document.createElement('lr-lite-chart') as LyraLiteChart;
      chart.syncGroup = 'same-task-shadow-lite';
      chart.height = '8rem';
      chart.labels = ['A', 'B'];
      chart.datasets = [{ label: 'Value', data: [4, 9] }];
      return chart;
    };
    const moved = lite();
    const peer = lite();
    from.prepend(moved);
    host.append(peer);
    await ready(moved);
    await ready(peer);
    const point = (): void => {
      moved.shadowRoot!.querySelector('[data-mark-index="0"]')!
        .dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true }));
    };
    await waitUntil(() => { point(); return crosshair(peer); }, 'peer shows crosshair before the move');
    // Showing the crosshair re-renders the chart once. Let that settle: the move itself renders
    // nothing, so only the reconnect can rebind the roots.
    await twoFrames();
    await moved.updateComplete;

    to.prepend(moved);
    await twoFrames();
    expect(crosshair(peer), 'the move keeps the active category').to.equal(true);
    from.scrollTop = 50;
    await twoFrames();
    expect(crosshair(peer), 'the former ancestor no longer matters').to.equal(true);
    to.scrollTop = 50;
    await waitUntil(() => !crosshair(peer), 'scrolling the new shadow ancestor clears sync');
  });
});
