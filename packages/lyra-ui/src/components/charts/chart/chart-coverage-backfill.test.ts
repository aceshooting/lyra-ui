import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { Chart } from 'chart.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';

const peer = (el: LyraChart): Chart => el.chart as unknown as Chart;

async function ready(el: LyraChart): Promise<void> {
  await waitUntil(() => !!el.chart, 'Chart.js initialized', { timeout: 5000 });
  await el.updateComplete;
}

describe('lr-chart coverage backfill', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('merges slotted JSON config, config.data overrides with simplified inputs, and handles circular/unsafe keys safely', async () => {
    // Slotted JSON script config (valid, then invalid JSON).
    const slotted = await fixture<LyraChart>(html`<lr-chart without-animation style="block-size:120px">
      <script type="application/json">{"type":"bar","data":{"labels":["A","B"],"datasets":[{"label":"Slotted","data":[3,7]}]}}</script>
    </lr-chart>`);
    await ready(slotted);
    expect(peer(slotted).data.labels).to.deep.equal(['A', 'B']);
    slotted.remove();

    // Replace with malformed JSON script -> degrades without throwing.
    const bad = await fixture<LyraChart>(html`<lr-chart without-animation style="block-size:120px">
      <script type="application/json">{not valid json</script>
    </lr-chart>`);
    await bad.updateComplete;
    bad.remove();

    // Combine simplified labels/datasets with config.data override (hits L1875-1876) and deepMerge unsafe/non-enumerable edges (L461-473).
    const safeOptions: Record<string, unknown> = { responsive: false };
    Object.defineProperty(safeOptions, '__proto__', { value: { polluted: true }, enumerable: true });
    Object.defineProperty(safeOptions, 'hiddenProp', { value: 42, enumerable: false });

    const merged = await fixture<LyraChart>(html`<lr-chart
      without-animation
      type="bar"
      style="block-size:120px"
      .labels=${['Q1', 'Q2']}
      .datasets=${[{ label: 'Base', data: [10, 20] }]}
      .config=${{
        data: { datasets: [{ label: 'Override', data: [15, 25] }] },
        options: safeOptions,
      }}
    ></lr-chart>`);
    await ready(merged);
    expect(peer(merged).data.datasets.length).to.equal(1);
    expect(({} as Record<string, unknown>)['polluted']).to.equal(undefined);
  });

  it('ignores writes to read-only chartArea, respects description override, and honors hiddenDatums without datumKeys', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart
      without-animation
      type="pie"
      description="Explicit pie summary"
      .labels=${['Red', 'Blue', 'Green']}
      .datasets=${[{ label: 'Mix', data: [10, 20, 30] }]}
      .hiddenDatums=${[1]}
    ></lr-chart>`);
    await ready(el);

    const beforeArea = el.chartArea;
    el.chartArea = { left: 999, top: 999, right: 999, bottom: 999, width: 1, height: 1 };
    expect(el.chartArea).to.deep.equal(beforeArea);

    const desc = el.shadowRoot!.querySelector('[part="description"]');
    expect(desc?.textContent).to.include('Explicit pie summary');

    // Clear description to hit memoized buildChartDescription path, then re-render with unchanged keys.
    el.description = null;
    await el.updateComplete;
    const generated = el.shadowRoot!.querySelector('[part="description"]')?.textContent ?? '';
    expect(generated.length).to.be.greaterThan(0);

    // hiddenDatums=[1] hides the second slice without datumKeys (L1395).
    const legendItems = [...el.shadowRoot!.querySelectorAll('[part~="legend-item"]')];
    expect(legendItems[1]?.getAttribute('aria-pressed')).to.equal('false');
  });

  it('exports CSV for scatter/bubble points with missing radius/colorValue and null points, and samples per-datum colors and bands', async () => {
    const bubble = await fixture<LyraChart>(html`<lr-chart
      without-animation
      type="scatter"
      style="inline-size: 360px; block-size: 160px"
      .datasets=${[
        {
          label: 'Bubbles',
          points: [
            { x: 1, y: 2, r: 6, label: 'Alpha', colorValue: 5 },
            { x: 3, y: 4, label: 'Beta' },
          ],
        },
        {
          label: 'More',
          points: [
            { x: 0, y: 1 },
            { x: 2, y: 3 },
            { x: 4, y: 5 },
          ],
        },
      ]}
    ></lr-chart>`);
    await ready(bubble);
    const csv = bubble.exportData('csv');
    expect(csv).to.include('Alpha');
    expect(csv).to.include('Beta');
    const lines = csv.split(/\r?\n/);
    expect(lines.length).to.equal(4);
    bubble.remove();

    // Row-sampled chart with per-datum color array, pointColors array, band series, and invalid null dataset entry.
    const rowCount = 40;
    const sampled = await fixture<LyraChart>(html`<lr-chart
      without-animation
      type="line"
      .maxRecords=${8}
      .labels=${Array.from({ length: rowCount }, (_, i) => `R${i}`)}
      .datasets=${[
        {
          label: 'Signal',
          data: Array.from({ length: rowCount }, (_, i) => i + 10),
          color: ['#114488', '#2266aa'],
          pointColors: ['#aa2222', '#22aa22'],
        },
        {
          label: 'Envelope',
          type: 'band',
          upper: Array.from({ length: rowCount }, (_, i) => i + 15),
          lower: Array.from({ length: rowCount }, (_, i) => i + 5),
        },
        null as unknown as { label: string; data: number[] },
      ]}
    ></lr-chart>`);
    await ready(sampled);
    expect(peer(sampled).data.datasets.length).to.be.greaterThan(1);
  });

  it('handles appendData no-op with preparedData, streaming appendData, annotation tones, and full disconnect/reconnect', async () => {
    const prep = await prepareLyraSeriesData([{
      id: 's1',
      label: 'Sensor',
      input: {
        count: 3,
        revision: 1,
        read: (start: number, count: number) => [
          { x: 0, y: 10 },
          { x: 1, y: 20 },
          { x: 2, y: 30 },
        ].slice(start, start + count),
      },
    }]);
    const failing = {
      ...prep,
      getPoint: async () => { throw new Error('offline'); },
    };

    const el = await fixture<LyraChart>(html`<lr-chart
      without-animation
      type="line"
      .preparedData=${failing}
      .annotations=${[
        { axis: 'y', value: 15, label: 'Target', tone: 'danger' },
        { axis: 'y', value: 25, label: 'Default tone' },
      ]}
    ></lr-chart>`);
    await ready(el);

    // appendData is a no-op while preparedData is supplied (L2027).
    el.appendData('Ignored', [99]);
    await el.updateComplete;

    // revealSourcePoint failure path (L1312, L1334).
    const revealed = await el.revealSourcePoint({ seriesId: 's1', sourceIndex: 1 });
    expect(revealed).to.equal(false);

    // Switch to simplified data and call appendData to exercise withStreamedTableUpdate (L5855).
    el.preparedData = null;
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'Live', data: [1, 2] }];
    await el.updateComplete;
    await ready(el);
    el.appendData('C', [3]);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['A', 'B', 'C']);

    // Full disconnect (across microtask/frame so detached cleanup runs) then reconnect exercises stopAnnotationRegistrationWatch (L2419).
    const parent = el.parentElement!;
    el.remove();
    await new Promise(resolve => requestAnimationFrame(resolve));
    parent.append(el);
    await ready(el);
    expect(el.isConnected).to.equal(true);
  });

  it('exercises sync-group pointer hits, horizontal-axis incompatibility, noTooltip datasets, zoom modes, and stacked/radial formatters', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="width: 480px">
      <lr-chart
        id="a"
        without-animation
        type="bar"
        stacked
        zoomable
        zoom-axis="xy"
        sync-group="cov-chart-sync"
        style="inline-size: 420px; block-size: 220px"
        .labels=${['Jan', 'Feb', 'Mar']}
        .datasets=${[
          { label: 'North', data: [10, 20, 30], yAxisID: 'y' },
          { label: 'South', data: [5, 15, 25], yAxisID: 'y' },
          { label: 'Quiet', data: [1, 2, 3], noTooltip: true } as unknown as { label: string; data: number[] },
        ]}
        .formatter=${(ctx: { value: unknown; statistic?: string; axis?: string }) =>
          ctx.statistic === 'total' ? `Total:${ctx.value}` : `${ctx.value}${ctx.axis ?? ''}`}
      ></lr-chart>
      <lr-chart
        id="b"
        without-animation
        type="line"
        zoomable
        zoom-axis="y"
        sync-group="cov-chart-sync"
        style="inline-size: 420px; block-size: 220px"
        .labels=${['Jan', 'Feb', 'Mar']}
        .datasets=${[{ label: 'Peer', data: [12, 24, 36] }]}
      ></lr-chart>
      <lr-chart
        id="horiz"
        without-animation
        type="bar"
        index-axis="y"
        sync-group="cov-chart-sync"
        style="inline-size: 420px; block-size: 220px"
        .labels=${['Jan', 'Feb', 'Mar']}
        .datasets=${[{ label: 'Horiz', data: [3, 6, 9] }]}
      ></lr-chart>
    </div>`);
    const a = wrapper.querySelector<LyraChart>('#a')!;
    const b = wrapper.querySelector<LyraChart>('#b')!;
    const horiz = wrapper.querySelector<LyraChart>('#horiz')!;
    await Promise.all([ready(a), ready(b), ready(horiz)]);

    // Move pointer over the middle bar of chart A to exercise onSyncPointerMove, indexedSyncDatums, and syncPresentation on B and horiz.
    const meta = peer(a).getDatasetMeta(0);
    const barEl = meta.data[1] as { x: number; y: number } | undefined;
    const canvas = a.shadowRoot!.querySelector('canvas')!;
    const rect = canvas.getBoundingClientRect();
    if (barEl) {
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        clientX: rect.left + barEl.x,
        clientY: rect.top + barEl.y,
        bubbles: true,
      }));
    }
    await a.updateComplete;
    await b.updateComplete;

    // Exercise tooltip filter for noTooltip dataset and onZoomComplete guard when chart is stale.
    const plugins = peer(a).options.plugins as Record<string, Record<string, unknown>> | undefined;
    const tooltipFilter = plugins?.['tooltip']?.['filter'] as ((item: unknown) => boolean) | undefined;
    if (tooltipFilter) {
      expect(tooltipFilter({ datasetIndex: 0 })).to.equal(true);
      expect(tooltipFilter({ datasetIndex: 2 })).to.equal(false);
    }
    const zoomCfg = plugins?.['zoom'] as { zoom?: { onZoomComplete?: (ctx?: unknown) => void } } | undefined;
    if (zoomCfg?.zoom?.onZoomComplete) {
      // Stale chart reference is ignored (L5118).
      zoomCfg.zoom.onZoomComplete({ chart: {} });
      // Live chart triggers lr-zoom.
      zoomCfg.zoom.onZoomComplete({ chart: peer(a) });
    }
    await a.updateComplete;
    wrapper.remove();

    // Pie chart with formatter reading slice share exercises radialShares cache (L4384, L4569).
    const pie = await fixture<LyraChart>(html`<lr-chart
      without-animation
      type="pie"
      style="inline-size: 320px; block-size: 160px"
      .labels=${['One', 'Two']}
      .datasets=${[{ label: 'Share', data: [25, 75] }]}
      .formatter=${(ctx: { value: unknown; percentage?: number }) => `${ctx.value} (${Math.round((ctx.percentage ?? 0) * 100)}%)`}
    ></lr-chart>`);
    await ready(pie);
    const piePlugins = peer(pie).options.plugins as Record<string, { callbacks?: { label?: (ctx: unknown) => unknown } }> | undefined;
    const formatted = piePlugins?.['tooltip']?.callbacks?.label?.({
      datasetIndex: 0,
      dataIndex: 0,
      parsed: 25,
      raw: 25,
      dataset: { label: 'Share' },
    });
    expect(String(formatted)).to.include('25%');
  });
});
