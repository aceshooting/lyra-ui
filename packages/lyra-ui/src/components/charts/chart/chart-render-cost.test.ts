import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-line-chart.js';
import '../../lr-histogram.js';
import '../../lr-box-plot.js';
import type { LyraChart } from './chart.class.js';
import type { LyraBoxPlot } from './box-plot.class.js';
import type { LyraHistogram } from './histogram.class.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';
import { ChartTokenCache } from './chart-token-cache.js';

interface RuntimeProbe {
  render(): void;
  getDatasetMeta(index: number): { data: { x: number; y: number }[] };
}
type TooltipFilter = (item: { datasetIndex: number; dataIndex: number }) => boolean;

const labelsOf = (length: number): string[] => Array.from({ length }, (_, index) => `t${index}`);
const seriesOf = (count: number, length: number) =>
  Array.from({ length: count }, (_, series) => ({
    label: `S${series}`,
    data: Array.from({ length }, (_, index) => series * 10 + (index % 7)),
  }));

function peer(el: LyraChart): RuntimeProbe | undefined {
  return (el as unknown as { chart?: RuntimeProbe }).chart;
}

/** Counts own-descriptor reads -- the unit of work of the chart's data projection. */
function countDescriptorReads(body: () => void): number {
  const original = Object.getOwnPropertyDescriptor;
  let count = 0;
  Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
    count += 1;
    return original(target, key);
  }) as typeof Object.getOwnPropertyDescriptor;
  try {
    body();
  } finally {
    Object.getOwnPropertyDescriptor = original;
  }
  return count;
}

function countUpdates(runtime: RuntimeProbe): { readonly count: number; readonly modes: readonly (string | undefined)[] } {
  const counter = { count: 0, modes: [] as (string | undefined)[] };
  const probe = runtime as unknown as { update(mode?: string): void };
  const original = probe.update.bind(probe);
  probe.update = (mode?: string) => {
    counter.count += 1;
    counter.modes.push(mode);
    original(mode);
  };
  return counter;
}

function countRenders(runtime: RuntimeProbe): { readonly count: number } {
  const counter = { count: 0 };
  const original = runtime.render.bind(runtime);
  runtime.render = () => {
    counter.count += 1;
    original();
  };
  return counter;
}

describe('lr-chart derived-data reuse', () => {
  it('recomputes custom ticks when just the host width changes', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" without-animation
      style="width: 420px" .labels=${labelsOf(10)} .datasets=${seriesOf(1, 10)}></lr-chart>`);
    await waitUntil(() => !!el.chart, 'initial bars');
    const plot = el.shadowRoot!.querySelector<HTMLElement>('[part="plot"]')!;
    plot.style.width = '300px';
    const widths = new Set<number>();
    el.valueFormatter = (value, context) => {
      if (context === 'tick') widths.add(el.clientWidth);
      return String(value);
    };
    await waitUntil(() => widths.has(420) && el.shadowRoot!.querySelector('canvas')?.clientWidth === 300, 'fixed plot');
    el.style.width = '380px';
    await waitUntil(() => widths.has(380), 'updated tick labels');
    el.y2ValueFormatter = el.valueFormatter;
    el.valueFormatter = undefined;
    el.datasets = [...seriesOf(1, 10), { label: 'Second', axis: 'y2', data: [1, 4, 8] }];
    widths.clear();
    await waitUntil(() => widths.has(380), 'secondary ticks');
    el.style.width = '400px';
    await waitUntil(() => widths.has(400), 'updated secondary ticks');
  });

  it('lets the peer resize settled animated bars with idle tooltip formatters', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" style="width: 420px"
      .labels=${labelsOf(10)} .datasets=${seriesOf(3, 10)}
      .tooltipTitleFormatter=${() => 'Details'} .tooltipFooterFormatter=${() => 'End'}></lr-chart>`);
    const allocation = el as unknown as {
      samplingWidth: number;
      chartJsModule?: { animator: { has(chart: object): boolean } };
    };
    await waitUntil(() => allocation.samplingWidth === 420 && !!el.chart &&
      allocation.chartJsModule?.animator.has(el.chart) === false, 'initial animation settled', { timeout: 5000 });
    expect(el.withoutAnimation).to.equal(false);
    const chart = el.chart!;
    const original = chart.data;
    const runtime = peer(el)!;
    const x = runtime.getDatasetMeta(2).data[9]!.x;
    const updates = countUpdates(runtime);
    el.style.width = '380px';
    await waitUntil(() => allocation.samplingWidth === 380 && runtime.getDatasetMeta(2).data[9]!.x < x, 'resized third series');
    await el.updateComplete;
    expect(updates.modes.filter(mode => mode === 'none'), 'settled bars').to.have.length(0);
    expect(chart.data === original).to.equal(true);

    el.withoutAnimation = true;
    await el.updateComplete;
    const before = updates.count;
    const tooltip = (chart as unknown as {
      tooltip: { setActiveElements(elements: { datasetIndex: number; index: number }[], point: { x: number; y: number }): void };
    }).tooltip;
    tooltip.setActiveElements([{ datasetIndex: 2, index: 9 }], runtime.getDatasetMeta(2).data[9]!);
    el.style.width = '400px';
    await waitUntil(() => allocation.samplingWidth === 400 && updates.modes.slice(before).includes('none'), 'open tooltip redraw');
  });

  it('keeps the normal redraw when animation work is queued or the peer cannot confirm it is idle', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" style="width: 420px"
      .labels=${labelsOf(10)} .datasets=${seriesOf(2, 10)}></lr-chart>`);
    const allocation = el as unknown as {
      samplingWidth: number;
      canvasTokens: ChartTokenCache;
      chartJsModule: { animator?: { has(chart: object): boolean } };
    };
    await waitUntil(() => allocation.samplingWidth === 420 && !!el.chart, 'initial bars');
    const original = allocation.chartJsModule;
    const updates = countUpdates(peer(el)!);
    const cache = allocation.canvasTokens;
    const check = cache.hasThemeChanged;
    let probes = 0;
    let queried = false;
    try {
      cache.hasThemeChanged = (resized) => {
        if (resized) probes += 1;
        return check.call(cache, resized);
      };
      allocation.chartJsModule = { ...original, animator: { has: () => { queried = true; return true; } } };
      el.style.width = '380px';
      await waitUntil(() => allocation.samplingWidth === 380 && updates.modes.includes('none'), 'queued redraw');
      expect(queried).to.equal(true);
      expect(probes, 'no theme comparison before a required redraw').to.equal(0);
      const before = updates.count;
      allocation.chartJsModule = { ...original };
      delete allocation.chartJsModule.animator;
      el.style.width = '400px';
      await waitUntil(() => allocation.samplingWidth === 400 && updates.modes.slice(before).includes('none'), 'unknown activity');
    } finally {
      cache.hasThemeChanged = check;
      allocation.chartJsModule = original;
    }
  });


  it('lets the peer resize unchanged bars and resamples at the row budget and on replacement', async () => {
    const labels = labelsOf(600);
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" without-animation max-records="720"
      style="width: 420px" .labels=${labels} .datasets=${seriesOf(2, 600)}></lr-chart>`);
    const allocation = el as unknown as { samplingWidth: number };
    await waitUntil(() => allocation.samplingWidth === 420 && el.chart?.data.labels?.length === 360, 'initial bars');
    const chart = el.chart!;
    const original = chart.data;
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const initialWidth = canvas.width;
    const updates = countUpdates(peer(el)!);
    el.style.width = '380px';
    await waitUntil(() => allocation.samplingWidth === 380 && canvas.width < initialWidth, 'peer resized');
    await el.updateComplete;
    expect(updates.modes.filter(mode => mode === 'none'), 'same sample').to.have.length(0);
    expect(chart.data === original).to.equal(true);

    el.style.width = '320px';
    await waitUntil(() => chart.data.labels?.length === 320, 'narrow sample');
    el.style.width = '400px';
    await waitUntil(() => chart.data.labels?.length === 360, 'restored sample');
    el.datasets = [];
    el.labels = [];
    await el.updateComplete;
    expect(chart.data.datasets).to.have.length(0);
    el.style.width = '390px';
    await waitUntil(() => allocation.samplingWidth === 390, 'empty chart resized');
    el.labels = labels;
    el.datasets = seriesOf(1, 600);
    await el.updateComplete;
    expect(chart.data.labels).to.have.length(390);
    expect(chart.data.labels?.at(-1)).to.equal('t599');
  });

  it('restores controlled and default bar visibility even when a resize keeps every row', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" without-animation style="width: 420px"
      .labels=${labelsOf(10)} .datasets=${seriesOf(1, 10)} .hiddenDatasets=${[0]}></lr-chart>`);
    const allocation = el as unknown as { samplingWidth: number };
    await waitUntil(() => allocation.samplingWidth === 420 && el.chart?.isDatasetVisible(0) === false, 'initial mask');
    const chart = el.chart!;
    chart.setDatasetVisibility(0, true);
    el.style.width = '380px';
    await waitUntil(() => allocation.samplingWidth === 380 && !chart.isDatasetVisible(0), 'mask restored');
    el.hiddenDatasets = undefined;
    await waitUntil(() => chart.isDatasetVisible(0), 'mask removed');
    chart.setDatasetVisibility(0, false);
    el.style.width = '400px';
    await waitUntil(() => allocation.samplingWidth === 400 && chart.isDatasetVisible(0), 'default restored');
  });

  it('resizes controlled prepared lines without rebuilding the same points and reconciles later draws', async () => {
    const prepare = (shift: number) => prepareLyraSeriesData(['A', 'B'].map(id => ({
      id, label: id, input: {
        revision: String(shift), count: 4,
        read: (start: number, count: number) => Array.from({ length: count }, (_, i) =>
          ({ x: start + i, y: start + i === 2 ? null : start + i + shift })),
      },
    })));
    const [initial, first, latest] = await Promise.all([prepare(0), prepare(2), prepare(9)]);
    const el = await fixture<LyraChart>(html`<lr-chart type="line" area without-animation style="width: 420px"
      .preparedData=${initial} .hiddenDatasets=${[0]}></lr-chart>`);
    const allocation = el as unknown as { samplingWidth: number };
    await waitUntil(() => allocation.samplingWidth === 420 && !!el.chart, 'initial lines');
    const chart = el.chart!;
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const width = canvas.width;
    const updates = countUpdates(peer(el)!);
    el.style.width = '380px';
    await waitUntil(() => allocation.samplingWidth === 380 && canvas.width < width, 'lines resized');
    await el.updateComplete;
    expect(updates.modes.filter(mode => mode === 'none'), 'same prepared lines').to.have.length(0);
    expect(chart.isDatasetVisible(0)).to.equal(false);

    chart.setDatasetVisibility(0, true);
    el.style.width = '400px';
    await waitUntil(() => allocation.samplingWidth === 400 && !chart.isDatasetVisible(0), 'mask restored');
    el.hiddenDatasets = undefined;
    await el.updateComplete;
    el.preparedData = first;
    await el.updateComplete;
    el.preparedData = latest;
    await el.updateComplete;
    el.hiddenDatasets = [1];
    el.style.width = '360px';
    await waitUntil(() => allocation.samplingWidth === 360 && !chart.isDatasetVisible(1), 'new source and mask');
    expect(chart.data.datasets[0]!.data?.at(-1)).to.deep.equal({ x: 3, y: 12, label: '3' });
  });

  it('answers repeated tooltip filter calls without re-projecting the data', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation
      .labels=${labelsOf(600)} .datasets=${seriesOf(3, 600)}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    const config = (el as unknown as {
      buildConfig(): { options: { plugins: { tooltip: { filter: TooltipFilter } } } };
    }).buildConfig();
    const filter = config.options.plugins.tooltip.filter;
    filter({ datasetIndex: 0, dataIndex: 0 });
    const reads = countDescriptorReads(() => {
      for (let index = 0; index < 50; index += 1) filter({ datasetIndex: index % 2, dataIndex: index });
    });
    expect(reads).to.be.lessThan(500);
  });

  it('serves repeated keyboard navigation without rebuilding the datum model per key', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation
      .labels=${labelsOf(600)} .datasets=${seriesOf(3, 600)}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const reads = countDescriptorReads(() => {
      for (let index = 0; index < 20; index += 1)
        canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(reads).to.be.lessThan(2_000);
  });
});

/** Counts color/length probe insertions into `root` while `body` runs. */
async function countProbes(root: ShadowRoot, body: () => Promise<void>): Promise<number> {
  let count = 0;
  const original = root.append;
  root.append = function append(this: ShadowRoot, ...nodes: (Node | string)[]) {
    count += 1;
    original.apply(this, nodes);
  };
  try {
    await body();
  } finally {
    delete (root as Partial<ShadowRoot>).append;
  }
  return count;
}

describe('canvas color resolution', () => {
  it('retires obsolete cached colors as a streamed palette changes', async () => {
    const scope = await fixture<HTMLElement>(html`<div></div>`);
    const cache = new ChartTokenCache(scope);
    for (let draw = 0; draw < 20; draw += 1) {
      cache.beginThemeDraw();
      cache.resolveMany(Array.from({ length: 16 }, (_, index) => `rgb(${index}, ${draw}, 1)`), 'transparent');
      cache.rememberTheme();
      expect((cache as unknown as { values: Map<string, unknown> }).values.size).to.equal(16);
    }
    const root = scope.attachShadow({ mode: 'open' });
    const probes = await countProbes(root, async () => {
      cache.beginThemeDraw();
      cache.resolveMany(Array.from({ length: 16 }, (_, index) => `rgb(${index}, 19, 1)`), 'transparent');
      cache.rememberTheme();
    });
    expect(probes).to.equal(0);
  });

  it('resolves a token color once per draw', async () => {
    const scope = await fixture<HTMLElement>(html`<div></div>`);
    const root = scope.attachShadow({ mode: 'open' });
    const cache = new ChartTokenCache(scope);
    for (const color of ['rgb(1, 2, 3)', 'rgb(4, 5, 6)']) {
      scope.style.setProperty('--dot', color);
      const resolved: string[] = [];
      const probes = await countProbes(root, async () => {
        cache.beginThemeDraw();
        for (let index = 0; index < 50; index += 1) resolved.push(cache.resolve('var(--dot)', 'transparent'));
        cache.rememberTheme();
      });
      expect(probes).to.be.lessThan(2);
      expect(new Set(resolved)).to.deep.equal(new Set([color]));
    }
  });

  it('needs no probe for tokens that hold literal colors, in any draw', async () => {
    const scope = await fixture<HTMLElement>(html`<div style="--a: #0E006E; --b: var(--missing, rgb(4, 5, 6)); --c: light-dark(red, blue)"></div>`);
    const root = scope.attachShadow({ mode: 'open' });
    const cache = new ChartTokenCache(scope);
    const draw = (...colors: string[]): string[] => {
      cache.beginThemeDraw();
      const resolved = colors.map((color) => cache.resolve(color, 'transparent'));
      cache.rememberTheme();
      return resolved;
    };
    const probes = await countProbes(root, async () => {
      for (let index = 0; index < 2; index += 1) expect(draw('var(--a)', 'var( --b )')).to.deep.equal(['rgb(14, 0, 110)', 'rgb(4, 5, 6)']);
      scope.style.setProperty('--a', '#fff');
      expect(draw('var(--a)')).to.deep.equal(['rgb(255, 255, 255)']);
    });
    expect(probes).to.equal(0);
    expect(draw('var(--c)', 'var(--missing)')).to.deep.equal(['rgb(255, 0, 0)', 'transparent']);
    expect(draw('var(--missing, var(--c))', 'var(--missing, var(--missing))')).to.deep.equal(['rgb(255, 0, 0)', 'transparent']);

    const series = Array.from({ length: 8 }, (_, index) => index + 1);
    for (const index of series) scope.style.setProperty(`--lr-color-chart-${index}`, `#00000${index}`);
    scope.style.setProperty('--lr-chart-color-2', '#ffffff');
    const palette = series.map((index) => `var(--lr-chart-color-${index}, var(--lr-color-chart-${index}))`);
    const expected = series.map((index) => index === 2 ? 'rgb(255, 255, 255)' : `rgb(0, 0, ${index})`);
    for (const time of ['first', 'second']) {
      const seriesProbes = await countProbes(root, async () => {
        expect(draw(...palette), `${time} draw`).to.deep.equal(expected);
      });
      expect(seriesProbes, `${time} draw of the default series colors`).to.equal(0);
    }
  });

  it('automatically refreshes array series, point and segment colors when their inherited variables change', async () => {
    const host = await fixture<HTMLElement>(html`<div style="--series-tint: rgb(10, 20, 30); --point-tint: rgb(40, 50, 60); --segment-tint: rgb(70, 80, 90)">
      <lr-line-chart without-animation without-legend .labels=${['A', 'B']}
        .datasets=${[{ label: 'S', data: [1, 2], color: ['var(--series-tint)'],
          pointColors: ['var(--point-tint)'], segmentColors: ['var(--segment-tint)'] }]}></lr-line-chart>
    </div>`);
    const el = host.querySelector<LyraChart>('lr-line-chart')!;
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;
    const dataset = () => (peer(el) as unknown as { data: { datasets: {
      backgroundColor: string[]; pointBackgroundColor: string[];
      segment: { borderColor(context: { p0DataIndex: number }): string };
    }[] } }).data.datasets[0]!;
    expect(dataset().backgroundColor[0]).to.equal('rgb(10, 20, 30)');
    expect(dataset().pointBackgroundColor[0]).to.equal('rgb(40, 50, 60)');
    expect(dataset().segment.borderColor({ p0DataIndex: 0 })).to.equal('rgb(70, 80, 90)');
    host.style.setProperty('--series-tint', 'rgb(11, 21, 31)');
    await waitUntil(() => dataset().backgroundColor[0] === 'rgb(11, 21, 31)', 'series array color did not refresh');
    host.style.setProperty('--point-tint', 'rgb(41, 51, 61)');
    await waitUntil(() => dataset().pointBackgroundColor[0] === 'rgb(41, 51, 61)', 'point array color did not refresh');
    host.style.setProperty('--segment-tint', 'rgb(71, 81, 91)');
    await waitUntil(() => dataset().segment.borderColor({ p0DataIndex: 0 }) === 'rgb(71, 81, 91)', 'segment array color did not refresh');
  });

  it('reuses literal array color probes on data-only updates', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation without-legend
      .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [1, 2],
        color: ['red', 'blue'], pointColors: ['green', 'green'], segmentColors: ['purple'] }]}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;
    const probes = await countProbes(el.shadowRoot!, async () => {
      el.appendData('C', [3]);
      await el.updateComplete;
    });
    expect(probes).to.equal(0);
  });

  it('checks container-relative tick sizes on resize until a draw replaces them', async () => {
    const scope = await fixture<HTMLElement>(html`<div style="container-type: inline-size; inline-size: 400px"></div>`);
    const cache = new ChartTokenCache(scope);
    const draw = (length: string) => {
      cache.beginThemeDraw();
      const size = cache.resolveNumberValue('--lr-chart-tick-font-size', undefined, length, 1);
      cache.rememberTheme();
      return size;
    };
    expect(draw('3cqi')).to.be.closeTo(12, 0.1);
    scope.style.inlineSize = '500px';
    expect(cache.hasThemeChanged()).to.equal(false);
    expect(cache.hasThemeChanged(true)).to.equal(true);
    expect(draw('3cqi')).to.be.closeTo(15, 0.1);
    expect(draw('12px')).to.equal(12);
    expect(cache.hasThemeChanged(true)).to.equal(false);
  });

  it('tracks currentColor, authored CSS variables, and root rem context across theme notifications', async () => {
    const scope = await fixture<HTMLElement>(html`<div style="color: rgb(1, 2, 3); --chart-accent: rgb(4, 5, 6)"></div>`);
    const cache = new ChartTokenCache(scope);
    cache.resolve('currentColor', 'transparent');
    cache.resolve('var(--chart-accent)', 'transparent');
    cache.rememberTheme();
    scope.style.setProperty('--unrelated-layout-size', '42px');
    expect(cache.hasThemeChanged()).to.equal(false);

    scope.style.color = 'rgb(7, 8, 9)';
    expect(cache.hasThemeChanged()).to.equal(true);
    cache.rememberTheme();
    scope.style.setProperty('--chart-accent', 'rgb(10, 11, 12)');
    expect(cache.hasThemeChanged()).to.equal(true);
    cache.rememberTheme();

    cache.beginThemeDraw();
    cache.resolve('currentColor', 'transparent');
    cache.rememberTheme();
    scope.style.setProperty('--chart-accent', 'rgb(13, 14, 15)');
    expect(cache.hasThemeChanged(), 'retired color variables leave the draw dependency set').to.equal(false);

    cache.beginThemeDraw();
    cache.resolve('var(--missing-accent, var(--chart-accent))', 'transparent');
    cache.rememberTheme();
    scope.style.setProperty('--chart-accent', 'rgb(16, 17, 18)');
    expect(cache.hasThemeChanged(), 'a fallback variable remains a live dependency').to.equal(true);
    cache.rememberTheme();

    const root = document.documentElement;
    const previousFontSize = root.style.fontSize;
    try {
      root.style.fontSize = '18px';
      cache.rememberTheme();
      root.style.fontSize = '19px';
      expect(cache.hasThemeChanged()).to.equal(true);
    } finally {
      root.style.fontSize = previousFontSize;
    }
  });

  it('skips a chart rebuild for ancestor style and class writes with unchanged theme inputs', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <style>.retinted lr-line-chart { --lr-chart-tooltip-bg: rgb(9, 8, 7); }</style>
      <lr-line-chart without-animation .labels=${['A', 'B']}
        .datasets=${[{ label: 'x', data: [1, 2] }]}></lr-line-chart>
    </div>`);
    const chart = host.querySelector<LyraChart>('lr-line-chart')!;
    await waitUntil(() => peer(chart) !== undefined, 'chart did not initialize', { timeout: 5000 });
    // Wait for allocation and a frame so sampling and native resize work cannot affect the theme-only measurement.
    await new Promise<void>(resolve => {
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        requestAnimationFrame(() => resolve());
      });
      observer.observe(chart);
    });
    await chart.updateComplete;
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await chart.updateComplete;
    const updates = countUpdates(peer(chart)!);

    host.style.setProperty('--unrelated-layout-size', '42px');
    host.classList.add('unrelated-layout');
    await aTimeout(0);
    expect(updates.count, `unrelated mutation update modes: ${JSON.stringify(updates.modes)}`).to.equal(0);

    host.classList.add('retinted');
    await aTimeout(0);
    expect(updates.count, `theme mutation update modes: ${JSON.stringify(updates.modes)}`).to.equal(1);
    const tooltip = (peer(chart) as unknown as {
      options: { plugins: { tooltip: { backgroundColor: string } } };
    }).options.plugins.tooltip;
    expect(tooltip.backgroundColor).to.equal('rgb(9, 8, 7)');
  });

  it('skips a box-plot rebuild for unrelated ancestor writes but redraws on a theme token', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <style>.retinted lr-box-plot { --lr-chart-tooltip-bg: rgb(7, 8, 9); }</style>
      <lr-box-plot .datasets=${[{ label: 'x', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }]}></lr-box-plot>
    </div>`);
    const plot = host.querySelector<LyraBoxPlot>('lr-box-plot')!;
    const runtime = () => (plot as unknown as { chart?: RuntimeProbe }).chart;
    await waitUntil(() => runtime() !== undefined, 'box plot did not initialize', { timeout: 5000 });
    await aTimeout(0);
    const updates = countUpdates(runtime()!);

    host.style.setProperty('--unrelated-layout-size', '42px');
    host.classList.add('unrelated-layout');
    await aTimeout(0);
    expect(updates.count).to.equal(0);

    host.classList.add('retinted');
    await aTimeout(0);
    expect(updates.count).to.equal(1);
  });

  it('does not re-probe theme colors on a data-only lr-chart redraw', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation area
      .labels=${labelsOf(5)} .datasets=${seriesOf(3, 5)}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;
    const runtime = peer(el) as unknown as { data: { labels: unknown[] } };
    const probes = await countProbes(el.shadowRoot!, async () => {
      el.appendData('t5', [1, 2, 3]);
      await el.updateComplete;
      await waitUntil(() => runtime.data.labels.length === 6, 'redraw');
    });
    expect(probes).to.equal(0);
  });

  it('re-resolves a light-dark() token after a theme refresh', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation
      style="color-scheme: light; --lr-chart-grid-color: light-dark(rgb(0, 0, 1), rgb(0, 0, 2))"
      .labels=${labelsOf(3)} .datasets=${seriesOf(1, 3)}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    const grid = () => (peer(el) as unknown as { options: { scales: { y: { grid: { color: string } } } } })
      .options.scales.y.grid.color;
    await waitUntil(() => grid() === 'rgb(0, 0, 1)', 'light grid');
    el.style.colorScheme = 'dark';
    el.refreshTheme();
    await waitUntil(() => grid() === 'rgb(0, 0, 2)', 'dark grid');
  });

  it('does not re-probe theme colors on a data-only lr-box-plot redraw', async () => {
    const box = (offset: number) => ({ min: offset, q1: offset + 1, median: offset + 2, q3: offset + 3, max: offset + 4 });
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot .labels=${['a', 'b']}
      .datasets=${[{ label: 'A', data: [box(0), box(1)] }, { label: 'B', data: [box(2), box(3)] }]}></lr-box-plot>`);
    await waitUntil(() => (el as unknown as { chart?: unknown }).chart !== undefined, 'box plot', { timeout: 5000 });
    await el.updateComplete;
    const runtime = (el as unknown as { chart: { data: { labels: unknown[] } } }).chart;
    const probes = await countProbes(el.shadowRoot!, async () => {
      el.labels = ['a', 'b', 'c'];
      el.datasets = [{ label: 'A', data: [box(0), box(1), box(2)] }, { label: 'B', data: [box(2), box(3), box(4)] }];
      await el.updateComplete;
      await waitUntil(() => runtime.data.labels.length === 3, 'redraw');
    });
    expect(probes).to.equal(0);
  });
});

describe('accessible-text-only updates', () => {
  it('updates lr-chart label and description without rebuilding the canvas', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation
      .labels=${labelsOf(5)} .datasets=${seriesOf(2, 5)}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;
    const updates = countUpdates(peer(el)!);
    el.label = 'Weekly visits';
    el.description = 'Visits rose all week.';
    await el.updateComplete;
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-label')).to.contain('Weekly visits');
    expect(el.shadowRoot!.textContent).to.contain('Visits rose all week.');
    expect(updates.count).to.equal(0);
  });

  it('updates lr-box-plot label and description without rebuilding the canvas', async () => {
    const box = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot .labels=${['a']}
      .datasets=${[{ label: 'A', data: [box] }]}></lr-box-plot>`);
    await waitUntil(() => (el as unknown as { chart?: unknown }).chart !== undefined, 'box plot', { timeout: 5000 });
    await el.updateComplete;
    const updates = countUpdates((el as unknown as { chart: RuntimeProbe }).chart);
    el.label = 'Latency';
    el.description = 'Latency is stable.';
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.contain('Latency is stable.');
    expect(updates.count).to.equal(0);
  });
});

describe('same-reference rebinds', () => {
  it('ignores rebinding lr-chart hiddenDatums and config to their current values', async () => {
    const el = document.createElement('lr-line-chart') as LyraChart;
    document.body.append(el);
    try {
      const hidden = [1];
      el.hiddenDatums = hidden;
      el.config = { options: { plugins: { title: { display: true, text: 'T' } } } };
      await el.updateComplete;
      el.hiddenDatums = hidden;
      expect(el.isUpdatePending, 'same hiddenDatums source').to.equal(false);
      el.hiddenDatums = el.hiddenDatums;
      expect(el.isUpdatePending, 'hiddenDatums getter round trip').to.equal(false);
      el.config = el.config;
      expect(el.isUpdatePending, 'config getter round trip').to.equal(false);
      el.hiddenDatums = [0];
      expect(el.isUpdatePending, 'a new array still updates').to.equal(true);
    } finally {
      el.remove();
    }
  });
});

describe('lr-histogram derived series', () => {
  it('keeps one labels/datasets identity per bucketing and refreshes on change', () => {
    const el = document.createElement('lr-histogram') as LyraHistogram;
    el.values = [1, 2, 2, 3, 3, 3];
    el.bins = 3;
    const labels = el.labels;
    const datasets = el.datasets;
    expect(el.labels === labels).to.equal(true);
    expect(el.datasets === datasets).to.equal(true);
    expect(Object.isFrozen(datasets[0]!.data)).to.equal(true);
    el.seriesLabel = 'Samples';
    expect(el.datasets === datasets).to.equal(false);
    expect(el.datasets[0]!.label).to.equal('Samples');
    el.values = [1, 2];
    expect(el.labels === labels).to.equal(false);
  });
});

describe('chart synchronization idle cost', () => {
  it('keeps duplicate-category eligibility live and refreshes its index after data replacement', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation
      .labels=${['Same', 'Same']} .datasets=${[{ label: 'S', data: [1, 2] }]}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;
    const runtime = peer(el)! as RuntimeProbe & {
      tooltip: { getActiveElements(): { index: number }[] };
    };
    const present = () => (el as unknown as { interaction: { syncPresentation(label: string): unknown } }).interaction.syncPresentation('Same');
    present();
    expect(runtime.tooltip.getActiveElements().map((hit) => hit.index)).to.deep.equal([0]);
    const first = runtime.getDatasetMeta(0).data[0]! as { x: number; y: number; skip: boolean };
    first.skip = true;
    present();
    expect(runtime.tooltip.getActiveElements().map((hit) => hit.index)).to.deep.equal([1]);
    el.labels = ['Other', 'Same'];
    el.datasets = [{ label: 'S', data: [3, 4] }];
    await el.updateComplete;
    present();
    expect(runtime.tooltip.getActiveElements().map((hit) => hit.index)).to.deep.equal([1]);
  });

  it('checks only the hit datum during repeated pointer moves over one category', async () => {
    const el = await fixture<LyraChart>(html`<lr-line-chart without-animation sync-group="bounded-hit"
      .labels=${labelsOf(1000)} .datasets=${seriesOf(1, 1000)}></lr-line-chart>`);
    await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
    await waitUntil(() => (el as unknown as { chartSync: { enabled: boolean } }).chartSync.enabled, 'sync did not initialize');
    await el.updateComplete;
    const runtime = peer(el)! as RuntimeProbe & {
      getElementsAtEventForMode(): { datasetIndex: number; index: number }[];
    };
    const hitTest = runtime.getElementsAtEventForMode;
    const getMeta = runtime.getDatasetMeta;
    let reads = 0;
    const move = () => (el as unknown as { interaction: { onSyncPointerMove(event: PointerEvent): void } })
      .interaction.onSyncPointerMove(new PointerEvent('pointermove'));
    try {
      runtime.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 500 }];
      move();
      runtime.getDatasetMeta = function (index) { reads += 1; return getMeta.call(this, index); };
      for (let index = 0; index < 20; index += 1) move();
      expect(reads).to.be.at.most(40);
    } finally {
      runtime.getElementsAtEventForMode = hitTest;
      runtime.getDatasetMeta = getMeta;
    }
  });

  it('does not repaint idle synchronized canvases on scroll', async () => {
    const host = await fixture<HTMLElement>(html`<div style="inline-size: 480px">
      <lr-line-chart without-animation sync-group="idle" .labels=${labelsOf(5)}
        .datasets=${seriesOf(1, 5)}></lr-line-chart>
      <lr-line-chart without-animation sync-group="idle" .labels=${labelsOf(5)}
        .datasets=${seriesOf(1, 5)}></lr-line-chart>
    </div>`);
    const charts = [...host.querySelectorAll<LyraChart>('lr-line-chart')];
    await waitUntil(() => charts.every((chart) => peer(chart) !== undefined), 'charts', { timeout: 5000 });
    await Promise.all(charts.map((chart) => chart.updateComplete));
    const counters = charts.map((chart) => countRenders(peer(chart)!));
    for (let index = 0; index < 10; index += 1) document.dispatchEvent(new Event('scroll'));
    expect(counters.map((counter) => counter.count)).to.deep.equal([0, 0]);
  });

  it('repaints a recipient once while the pointer stays on one category', async () => {
    const host = await fixture<HTMLElement>(html`<div style="inline-size: 480px">
      <lr-line-chart without-animation sync-group="same" .labels=${labelsOf(5)}
        .datasets=${seriesOf(1, 5)}></lr-line-chart>
      <lr-line-chart without-animation sync-group="same" .labels=${labelsOf(5)}
        .datasets=${seriesOf(1, 5)}></lr-line-chart>
    </div>`);
    const [owner, recipient] = [...host.querySelectorAll<LyraChart>('lr-line-chart')];
    await waitUntil(() => peer(owner!) !== undefined && peer(recipient!) !== undefined, 'charts', {
      timeout: 5000,
    });
    await waitUntil(
      () => [owner!, recipient!].every(chart => {
        const allocation = chart as unknown as {
          chartSync: { enabled: boolean };
          lastObservedInlineSize?: number;
          samplingWidth: number;
          resizeDraw: { readonly pending: boolean };
        };
        const width = allocation.lastObservedInlineSize;
        if (!allocation.chartSync.enabled || chart.isUpdatePending ||
          typeof width !== 'number' || !Number.isFinite(width) || width <= 0 ||
          allocation.samplingWidth !== Math.floor(width) || allocation.resizeDraw.pending) return false;
        // Initial sampling updates can clear a published category; wait before the single move.
        const runtime = peer(chart) as (RuntimeProbe & {
          width: number;
          height: number;
          chartArea?: { width: number; height: number };
        }) | undefined;
        const bounds = chart.shadowRoot?.querySelector('canvas')?.getBoundingClientRect();
        const point = runtime?.getDatasetMeta(0).data[2] as { x: number; y: number; skip?: boolean } | undefined;
        const area = runtime?.chartArea;
        return !!runtime && !!bounds && !!point && !!area && !point.skip &&
          [bounds.width, bounds.height, runtime.width, runtime.height, area.width, area.height]
            .every(value => Number.isFinite(value) && value > 0) &&
          Number.isFinite(point.x) && Number.isFinite(point.y) &&
          point.x >= 0 && point.x <= runtime.width && point.y >= 0 && point.y <= runtime.height;
      }),
      'Chart synchronization and initial allocation should settle',
      { timeout: 5000 },
    );
    await Promise.all([owner!.updateComplete, recipient!.updateComplete]);
    const point = peer(owner!)!.getDatasetMeta(0).data[2]!;
    const canvas = owner!.shadowRoot!.querySelector('canvas')!;
    const bounds = canvas.getBoundingClientRect();
    const move = () => canvas.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      composed: true,
      clientX: bounds.left + point.x,
      clientY: bounds.top + point.y,
    }));
    move();
    await waitUntil(() => !!recipient!.shadowRoot!.querySelector('[part="sync-crosshair"]'), 'crosshair');
    const counter = countRenders(peer(recipient!)!);
    for (let index = 0; index < 5; index += 1) move();
    expect(counter.count).to.equal(0);
  });
});


describe('dataset legend peer updates', () => {
  for (const replaceData of [false, true]) {
    it(`updates accepted visibility synchronously and preserves ${replaceData ? 'coalesced data' : 'the settled projection'}`, async () => {
      const el = await fixture<LyraChart>(html`<lr-line-chart without-animation
        .labels=${['A', 'B']} .datasets=${seriesOf(2, 2)}></lr-line-chart>`);
      await waitUntil(() => peer(el) !== undefined, 'chart did not initialize', { timeout: 5000 });
      await el.updateComplete;
      // wait-reason: Allow native observer/task delivery before measuring or rejecting a deferred peer update.
      await aTimeout(100);
      const runtime = peer(el)! as RuntimeProbe & {
        update(mode?: string): void;
        isDatasetVisible(index: number): boolean;
        data: { datasets: { data: unknown[] }[] };
      };
      const originalUpdate = runtime.update;
      const originalData = runtime.data;
      let calls = 0;
      const committed: unknown[] = [];
      runtime.update = function (mode?: string) {
        calls++;
        originalUpdate.call(this, mode);
      };
      el.addEventListener('lr-legend-visibility-change', (event) => {
        committed.push({
          calls,
          visible: runtime.isDatasetVisible(0),
          hiddenDatasets: el.hiddenDatasets === undefined ? undefined : [...el.hiddenDatasets],
          detail: (event as CustomEvent).detail,
        });
        if (replaceData) el.datasets = [{ label: 'New', data: [90, 91] }];
      }, { once: true });
      try {
        el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!.click();
        expect(committed).to.deep.equal([{
          calls: 1, visible: false, hiddenDatasets: [0],
          detail: { datasetIndex: 0, visible: false, hiddenDatasets: [0] },
        }]);
        await el.updateComplete;
        // wait-reason: Allow native observer/task delivery before measuring or rejecting a deferred peer update.
        await aTimeout(100);
        expect(calls).to.equal(replaceData ? 2 : 1);
        expect(runtime.isDatasetVisible(0)).to.equal(false);
        if (replaceData) expect(runtime.data.datasets[0]!.data).to.deep.equal([90, 91]);
        else expect(runtime.data === originalData).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part~="legend-item"]')!.getAttribute('aria-pressed')).to.equal('false');
        expect(el.shadowRoot!.querySelectorAll('table').length).to.equal(1);
      } finally {
        runtime.update = originalUpdate;
      }
    });
  }
});

for (const replaceData of [false, true]) {
  it(`updates an accepted box-plot legend action once while preserving ${replaceData ? 'coalesced boxes' : 'the settled projection'}`, async () => {
    const box = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot with-legend .labels=${['A']}
      .datasets=${[{ label: 'Series', data: [box] }]}></lr-box-plot>`);
    const getPeer = () => (el as unknown as { chart?: RuntimeProbe & {
      update(mode?: string): void;
      isDatasetVisible(index: number): boolean;
      data: { datasets: { data: unknown[] }[] };
    } }).chart;
    await waitUntil(() => getPeer() !== undefined, 'box plot did not initialize', { timeout: 5000 });
    await el.updateComplete;
    // wait-reason: Allow native observer/task delivery before measuring or rejecting a deferred peer update.
    await aTimeout(100);
    const runtime = getPeer()!;
    const original = runtime.update;
    const data = runtime.data;
    let calls = 0;
    const observations: unknown[] = [];
    runtime.update = function (mode?: string) { calls++; original.call(this, mode); };
    el.addEventListener('lr-legend-visibility-change', (event) => {
      observations.push({ calls, visible: runtime.isDatasetVisible(0), detail: (event as CustomEvent).detail });
      if (replaceData) el.datasets = [{ label: 'Latest', data: [{ ...box, median: 3.5 }] }];
    }, { once: true });
    try {
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!.click();
      expect(observations).to.deep.equal([{
        calls: 1, visible: false, detail: { datasetIndex: 0, visible: false, hiddenDatasets: [0] },
      }]);
      await el.updateComplete;
      // wait-reason: Allow native observer/task delivery before measuring or rejecting a deferred peer update.
      await aTimeout(100);
      expect(calls).to.equal(replaceData ? 2 : 1);
      expect(runtime.isDatasetVisible(0)).to.equal(false);
      if (replaceData) expect(runtime.data.datasets[0]!.data).to.deep.equal([{ ...box, median: 3.5, whiskerMin: 1, whiskerMax: 5 }]);
      else expect(runtime.data === data).to.equal(true);
    } finally { runtime.update = original; }
  });
}
