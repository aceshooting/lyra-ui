import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { Chart, PointElement } from 'chart.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-chart.js';
import '../../lr-bar-chart.js';
import '../../lr-line-chart.js';
import '../../lr-pie-chart.js';
import '../../lr-doughnut-chart.js';
import '../../lr-scatter-chart.js';
import '../../lr-bubble-chart.js';
import '../../lr-radar-chart.js';
import '../../lr-polar-area-chart.js';
import '../../lr-histogram.js';
import '../../lr-box-plot.js';
import '../../lr-lite-chart.js';
import type { LyraChart } from './chart.class.js';
import type { LyraHistogram } from './histogram.class.js';
import type { LyraBoxPlot } from './box-plot.class.js';
import type { LyraLiteChart, LyraLiteChartSeries } from './lite-chart.class.js';

const chartTags = [
  'lr-chart', 'lr-bar-chart', 'lr-line-chart', 'lr-pie-chart', 'lr-doughnut-chart',
  'lr-scatter-chart', 'lr-bubble-chart', 'lr-radar-chart', 'lr-polar-area-chart',
  'lr-histogram', 'lr-box-plot',
];
const mounted: HTMLElement[] = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.remove()); });
function mountChart(tag: string): LyraChart | LyraBoxPlot {
  const el = document.createElement(tag) as LyraChart | LyraBoxPlot;
  if ('withoutAnimation' in el) el.withoutAnimation = true;
  el.style.cssText = 'inline-size: 600px; block-size: 300px';
  mounted.push(el);
  document.body.append(el);
  return el;
}
function peer(el: LyraChart | LyraBoxPlot): Chart | undefined {
  return (el as unknown as { chart?: Chart }).chart;
}
async function liveChart(el: LyraChart | LyraBoxPlot): Promise<Chart> {
  await waitUntil(() => peer(el) !== undefined, `${el.localName} did not initialize`, { timeout: 5000 });
  await el.updateComplete;
  return peer(el)!;
}
function tooltipLines(chart: Chart): string[] {
  chart.tooltip!.setActiveElements([{ datasetIndex: 0, index: 1 }], { x: 0, y: 0 });
  chart.update('none');
  return chart.tooltip!.body.flatMap((item) => item.lines);
}

for (const tag of ['lr-chart', 'lr-bar-chart', 'lr-histogram']) {
  for (const formatter of ['legacy', 'structured']) {
    for (const orientation of ['vertical', 'horizontal', 'raw-horizontal']) {
      it(`${tag} ${formatter} tooltips format ${orientation} bar values`, async () => {
        const el = mountChart(tag) as LyraChart;
        if (tag === 'lr-chart') el.type = 'bar';
        const expected = tag === 'lr-histogram' ? 4 : 60;
        if (tag === 'lr-histogram') {
          const histogram = el as LyraHistogram;
          histogram.bins = 2;
          histogram.values = [0, 0, 1, 1, 1, 1];
          histogram.seriesLabel = 'Revenue';
        } else {
          el.labels = ['A', 'B'];
          el.datasets = [{ label: 'Revenue', data: [30, 60] }];
        }
        const values: number[] = [];
        if (formatter === 'legacy') el.valueFormatter = (value, surface) => {
          if (surface === 'tooltip') values.push(value);
          return `$${value}`;
        };
        else el.formatter = ({ value, surface }) => {
          if (surface === 'tooltip') values.push(value);
          return `$${value}`;
        };
        if (orientation === 'horizontal') el.indexAxis = 'y';
        if (orientation === 'raw-horizontal') el.config = { options: {
          indexAxis: 'y', scales: { x: { type: 'linear' }, y: { type: 'category' } },
        } };
        await el.updateComplete;
        expect(tooltipLines(await liveChart(el))).to.deep.equal([`Revenue: $${expected}`]);
        expect(values.length).to.be.greaterThan(0);
        expect(values.every((value) => value === expected)).to.be.true;
      });
    }
  }
}
for (const tag of ['lr-pie-chart', 'lr-radar-chart', 'lr-scatter-chart', 'lr-bubble-chart']) {
  it(`${tag} keeps scalar, radial and structured-point tooltip values`, async () => {
    const el = mountChart(tag) as LyraChart;
    el.labels = ['A', 'B'];
    el.datasets = tag === 'lr-scatter-chart' || tag === 'lr-bubble-chart'
      ? [{ label: 'Revenue', points: [{ x: 3, y: 30, r: 4 }, { x: 6, y: 60, r: 5 }] }]
      : [{ label: 'Revenue', data: [30, 60] }];
    el.valueFormatter = (value) => `$${value}`;
    await el.updateComplete;
    expect(tooltipLines(await liveChart(el))).to.deep.equal(['Revenue: $60']);
  });
}

class HeldIntersectionObserver implements IntersectionObserver {
  static instances: HeldIntersectionObserver[] = [];
  readonly root = null;
  readonly rootMargin = '0px';
  readonly scrollMargin = '0px';
  readonly thresholds = [0];
  target?: Element;
  constructor(private readonly callback: IntersectionObserverCallback) {
    HeldIntersectionObserver.instances.push(this);
  }
  observe(target: Element): void { this.target = target; }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] { return []; }
  deliver(...visibility: boolean[]): void {
    const target = this.target!;
    const rect = target.getBoundingClientRect();
    this.callback(visibility.map(visible => ({
      target, time: performance.now(), isIntersecting: visible,
      intersectionRatio: visible ? 1 : 0,
      boundingClientRect: rect, intersectionRect: rect, rootBounds: null,
    })), this);
  }
}
it('lr-chart waits for the replacement canvas when visibility arrives before the adoption update', async () => {
  const el = mountChart('lr-chart') as LyraChart;
  el.withDataTable = true;
  el.labels = ['South'];
  el.datasets = [{ label: 'Revenue', data: [20] }];
  await liveChart(el);
  const windowless = document.implementation.createHTMLDocument();
  windowless.body.append(windowless.adoptNode(el));
  await el.updateComplete;
  await waitUntil(() => !!el.shadowRoot?.querySelector('canvas'), 'windowless canvas did not render', { timeout: 5000 });

  const original = window.IntersectionObserver;
  HeldIntersectionObserver.instances = [];
  window.IntersectionObserver = HeldIntersectionObserver;
  try {
    document.body.append(document.adoptNode(el));
    HeldIntersectionObserver.instances.find((item) => item.target === el)!.deliver(true);
    expect(peer(el) === undefined, 'the previous canvas is about to be removed').to.be.true;
    const chart = await liveChart(el);
    expect(chart.canvas === el.shadowRoot!.querySelector('canvas')).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="data-table"]')?.textContent).to.include('South');
  } finally {
    el.remove();
    window.IntersectionObserver = original;
  }
});

for (const tag of chartTags) {
  it(`${tag} waits for observer delivery on first mount and reconnect`, async () => {
    const original = window.IntersectionObserver;
    HeldIntersectionObserver.instances = [];
    window.IntersectionObserver = HeldIntersectionObserver;
    let el: LyraChart | LyraBoxPlot | undefined;
    try {
      el = mountChart(tag);
      const current = el;
      const ready = () => (current as unknown as { chartJsModule?: unknown }).chartJsModule !== undefined;
      await waitUntil(ready, `${tag} peer did not load`, { timeout: 5000 });
      await current.updateComplete;
      expect(peer(current) === undefined, 'no construction before the first visibility decision').to.be.true;
      const observer = HeldIntersectionObserver.instances.find((item) => item.target === current)!;
      observer.deliver(false);
      current.requestUpdate();
      await current.updateComplete;
      expect(peer(current) === undefined, 'offscreen chart stays unconstructed').to.be.true;
      observer.deliver(false, true);
      await liveChart(current);
      current.remove();
      // A genuine disconnect (not a same-task move, which keeps the drawn chart).
      await aTimeout(0);
      document.body.append(current);
      await waitUntil(ready, `${tag} peer did not reload`, { timeout: 5000 });
      await current.updateComplete;
      observer.deliver(true);
      expect(peer(current) === undefined, 'stale delivery cannot draw a reconnected chart').to.be.true;
      HeldIntersectionObserver.instances.filter((item) => item.target === current).at(-1)!.deliver();
      await liveChart(current);
    } finally {
      el?.remove();
      window.IntersectionObserver = original;
    }
  });
}
for (const tag of ['lr-chart', 'lr-box-plot']) {
  it(`${tag} draws immediately without IntersectionObserver`, async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver')!;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    let el: LyraChart | LyraBoxPlot | undefined;
    try { el = mountChart(tag); await liveChart(el); }
    finally { el?.remove(); Object.defineProperty(window, 'IntersectionObserver', original); }
  });
}

for (const tag of ['lr-chart', 'lr-line-chart']) {
  for (const rowCount of [10, 1001, 2001]) {
    for (const palette of [[], ['red'], ['red', 'blue', 'green']]) {
      it(`${tag} preserves ${palette.length} cyclic colors across ${rowCount} source rows`, async () => {
        const el = mountChart(tag) as LyraChart;
        if (tag === 'lr-chart') el.type = 'line';
        el.labels = Array.from({ length: rowCount }, (_, index) => String(index));
        el.datasets = [{ label: 'Series', data: el.labels.map((_, index) => index), segmentColors: palette }];
        await el.updateComplete;
        const chart = await liveChart(el);
        if (!palette.length) {
          expect(Object.hasOwn(chart.data.datasets[0]!, 'segment')).to.be.false;
          return;
        }
        const line = chart.getDatasetMeta(0).dataset as unknown as {
          segments: { start: number; end: number; style: { borderColor: string } }[];
        };
        const ctx = document.createElement('canvas').getContext('2d')!;
        const colors = palette.map((color) => { ctx.fillStyle = color; return ctx.fillStyle; });
        expect(line.segments.length).to.be.greaterThan(0);
        let represented = 0;
        for (const segment of line.segments) {
          for (let index = segment.start; index < segment.end; index++) {
            const source = Number(chart.data.labels![index]);
            ctx.fillStyle = segment.style.borderColor;
            expect(ctx.fillStyle, `segment from source row ${source}`).to.equal(colors[source % colors.length]);
            represented += 1;
          }
        }
        expect(represented).to.equal(chart.data.labels!.length - 1);
      });
    }
  }
}

it('retains a primitive scatter id on real pointer, keyboard, table, and family activation paths', async () => {
  const el = mountChart('lr-chart') as LyraChart;
  el.type = 'scatter';
  el.withDataTable = true;
  el.config = { options: { devicePixelRatio: 2 } };
  el.datasets = [{
    label: 'Listings',
    points: [
      { x: 1, y: 2, id: 'listing-7', label: 'Listing 7' },
      { x: 3, y: 4, id: 23, label: 'Listing 23' },
      { x: 5, y: 6, id: { unsafe: true } as never, label: 'Invalid id' },
    ],
  }];
  const chart = await liveChart(el);
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  const point = chart.getDatasetMeta(0).data[0]! as PointElement;
  expect(canvas.width, 'the fixture must use a double-density backing store').to.equal(chart.width * 2);
  const center = point.getCenterPoint();
  const rect = canvas.getBoundingClientRect();
  const activations: Array<{ event: string; detail: unknown }> = [];
  const receive = (event: Event) => {
    activations.push({
      event: event.type,
      detail: (event as CustomEvent).detail,
    });
  };
  el.addEventListener('lr-datum-activate', receive);

  try {
    await sendMouse({
      type: 'click',
      position: [
        Math.round(rect.left + center.x * rect.width / chart.width),
        Math.round(rect.top + center.y * rect.height / chart.height),
      ],
    });
    await waitUntil(() => activations.length === 1, 'the native pointer click should activate the point');
    const canvasElement = canvas as HTMLCanvasElement;
    await focusByKeyboard(canvasElement);
    canvasElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    canvasElement.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    const tableButtons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part="data-table"] tbody button',
    );
    tableButtons[0]!.click();
    tableButtons[1]!.click();
    tableButtons[2]!.click();
  } finally {
    el.removeEventListener('lr-datum-activate', receive);
    await resetMouse();
  }

  expect(activations.map(({ event }) => event)).to.deep.equal([
    'lr-datum-activate', 'lr-datum-activate', 'lr-datum-activate',
    'lr-datum-activate', 'lr-datum-activate', 'lr-datum-activate',
  ]);
  expect(activations.map(({ detail }) => (detail as { value: unknown }).value)).to.deep.equal([
    { x: 1, y: 2, id: 'listing-7', label: 'Listing 7' },
    { x: 1, y: 2, id: 'listing-7', label: 'Listing 7' },
    { x: 1, y: 2, id: 'listing-7', label: 'Listing 7' },
    { x: 1, y: 2, id: 'listing-7', label: 'Listing 7' },
    { x: 3, y: 4, id: 23, label: 'Listing 23' },
    { x: 5, y: 6, label: 'Invalid id' },
  ]);
  expect(activations.every(({ detail }) =>
    (detail as { kind: unknown }).kind === 'point')).to.be.true;
});

it('does not evaluate or expose accessor-backed and structured ids from admitted scatter data', async () => {
  const el = mountChart('lr-chart') as LyraChart;
  el.type = 'scatter';
  el.withDataTable = true;
  let getterCalls = 0;
  const largeMetadata = Object.fromEntries(
    Array.from({ length: 100 }, (_, index) => [`field${index}`, `value${index}`]),
  );
  const point = { x: 11, y: 12, label: 'Descriptor safe' } as Record<string, unknown>;
  Object.defineProperty(point, 'id', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return largeMetadata;
    },
  });
  el.config = {
    type: 'scatter',
    data: { datasets: [{ label: 'Listings', data: [point] }] },
  } as never;
  const chart = await liveChart(el);
  expect(getterCalls).to.equal(0);

  const details: unknown[] = [];
  el.addEventListener('lr-datum-activate', (event) => details.push((event as CustomEvent).detail));
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table"] tbody button')!.click();

  expect(getterCalls).to.equal(0);
  expect(details.map((detail) => (detail as { value: unknown }).value)).to.deep.equal([
    { x: 11, y: 12, label: 'Descriptor safe' },
  ]);
  expect(details.some((detail) => JSON.stringify(detail).includes('field99'))).to.be.false;
  expect(chart.data.datasets[0]!.data).to.deep.equal([{ x: 11, y: 12, label: 'Descriptor safe' }]);
});

async function liteChart(datasets: LyraLiteChartSeries[], options: { gap?: number; scale?: string; floor?: number; stacked?: boolean } = {}) {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="bar" scale-type=${options.scale ?? 'linear'} .stacked=${options.stacked ?? false}
    .barGapRatio=${options.gap} .minBarHeight=${options.floor}
    style="inline-size: 600px; block-size: 300px"
    .labels=${Array.from({ length: datasets[0]!.data.length }, (_, index) => String(index))} .datasets=${datasets}
  ></lr-lite-chart>`);
  await waitUntil(() => (el as unknown as { plotWidth: number }).plotWidth > 0, 'SVG plot was not measured');
  await el.updateComplete;
  return el;
}
function bars(el: LyraLiteChart) {
  return Array.from(el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')).map((bar) => ({
    x: bar.x.baseVal.value, y: bar.y.baseVal.value,
    width: bar.width.baseVal.value, height: bar.height.baseVal.value,
  }));
}
for (const [count, gap] of [[4, 0.2], [12, 0.2], [4, 0.8], [40, 0.99], [4, 1]] as const) {
  it(`grouped SVG bars keep width for ${count} series and gap ${gap}`, async () => {
    const el = await liteChart(Array.from({ length: count }, (_, index) => ({ label: String(index), data: [1, 1] })), { gap });
    const marks = bars(el);
    expect(marks.length).to.equal(count * 2);
    for (let index = 0; index < marks.length; index++) {
      const mark = marks[index]!;
      if (gap === 1) expect(mark.width).to.equal(0);
      else expect(mark.width).to.be.greaterThan(0);
      if (index > 0) expect(mark.x).to.be.at.least(marks[index - 1]!.x + marks[index - 1]!.width - 0.001);
    }
    if (gap === 1) return;
    const slot = marks[count]!.x - marks[0]!.x;
    expect(marks[count - 1]!.x + marks[count - 1]!.width - marks[0]!.x).to.be.closeTo(slot * (1 - gap), 0.01);
    if (count === 4 && gap === 0.2) expect(marks[0]!.width).to.be.closeTo(slot * (0.8 - 0.08 * 3) / 4, 0.01);
  });
}
it('logarithmic stacks map positive totals once and partition their extent by raw shares', async () => {
  const el = await liteChart([
    { label: 'First', data: [1, 10] }, { label: 'Second', data: [1, 30] },
    { label: 'Zero', data: [0, 0] }, { label: 'Negative', data: [-2, -20] },
  ], { stacked: true, scale: 'logarithmic' });
  const marks = bars(el);
  const grid = Array.from(el.shadowRoot!.querySelectorAll<SVGLineElement>('[part="grid-line"]')).map((line) => line.y1.baseVal.value);
  const top = Math.min(...grid);
  const baseline = Math.max(...grid);
  expect(el.minBarHeight).to.equal(undefined);
  for (const mark of marks) {
    expect(mark.y).to.be.at.least(top - 0.001);
    expect(mark.y + mark.height).to.be.at.most(baseline + 0.001);
  }
  expect(marks[0]!.height).to.be.greaterThan(0);
  expect(marks[0]!.height).to.be.closeTo(marks[1]!.height, 0.01);
  expect(marks[1]!.y + marks[1]!.height).to.be.closeTo(marks[0]!.y, 0.01);
  expect(marks[4]!.height / marks[5]!.height).to.be.closeTo(1 / 3, 0.001);
  expect(marks[5]!.y).to.be.closeTo(top, 0.01);
  // The floor is one decade below 1. A total of 2 occupies log(2 / 0.1) / log(40 / 0.1) of the height.
  expect(marks[0]!.height + marks[1]!.height).to.be.closeTo((baseline - top) * Math.log(2 / 0.1) / Math.log(40 / 0.1), 0.01);
  for (const index of [2, 3, 6, 7]) expect(marks[index]!.height).to.equal(0);
});
for (const scale of ['linear', 'sqrt', 'logarithmic']) {
  it(`${scale} retains authored minimum-height overflow`, async () => {
    const el = await liteChart([{ label: 'First', data: [1] }, { label: 'Second', data: [10] }], { stacked: true, scale, floor: 1000 });
    const marks = bars(el);
    expect(marks.every((mark) => mark.height >= 999.99)).to.be.true;
    expect(Math.min(...marks.map((mark) => mark.y))).to.be.lessThan(0);
    if (scale !== 'sqrt') expect(marks[1]!.y + marks[1]!.height).to.be.closeTo(marks[0]!.y, 0.01);
  });
}

it('keeps finite saturated logarithmic totals inside the plot with proportional segments', async () => {
  const el = await liteChart([
    { label: 'First', data: [1, Number.MAX_VALUE] },
    { label: 'Second', data: [1, Number.MAX_VALUE / 2] },
  ], { stacked: true, scale: 'logarithmic' });
  const marks = bars(el);
  const grid = Array.from(el.shadowRoot!.querySelectorAll<SVGLineElement>('[part="grid-line"]')).map((line) => line.y1.baseVal.value);
  expect(marks.every((mark) => Number.isFinite(mark.height) && Number.isFinite(mark.y))).to.be.true;
  expect(marks[3]!.y).to.be.closeTo(Math.min(...grid), 0.01);
  expect(marks[2]!.height / marks[3]!.height).to.be.closeTo(2, 0.001);
});

it('logarithmic negative minimum-height segments retain their downward floor and push', async () => {
  const el = await liteChart([
    { label: 'First', data: [-1] }, { label: 'Second', data: [-2] },
    { label: 'Positive', data: [10] },
  ], { stacked: true, scale: 'logarithmic', floor: 1000 });
  const marks = bars(el);
  expect(marks[1]!.y).to.be.closeTo(marks[0]!.y + marks[0]!.height, 0.01);
  expect(marks[0]!.height).to.be.closeTo(1000, 0.01);
  expect(marks[1]!.height).to.be.closeTo(1000, 0.01);
});

it('horizontal structured bar points retain their y-value formatter contract', async () => {
  const el = mountChart('lr-bar-chart') as LyraChart;
  el.indexAxis = 'y';
  el.labels = ['A', 'B'];
  el.datasets = [{ label: 'Points', points: [{ x: 30, y: 0 }, { x: 60, y: 1 }] }];
  el.valueFormatter = (value) => `$${value}`;
  await el.updateComplete;
  expect(tooltipLines(await liveChart(el))).to.deep.equal(['Points: $1']);
});

// Axis titles use the same public strings at every allocation; only their visible text may shorten.
for (const direction of ['ltr', 'rtl']) {
  it(`fits long lite-chart axis titles and preserves their complete names in ${direction}`, async () => {
    const fullTitle = 'Latency in milliseconds, logarithmic scale';
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
      dir=${direction} height="16rem" x-label="Scenario" y-label=${fullTitle}
      style="inline-size: 352px" scale-type="logarithmic"
      .labels=${['1 ms', '10 ms', '100 ms', '1,000 ms']}
      .datasets=${[{ label: 'Latency', data: [1, 10, 100, 1000] }]}
    ></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="axis-title"]').length === 2);
    await el.updateComplete;
    const title = el.shadowRoot!.querySelector<SVGTextElement>('[part="axis-title"]')!;
    const svg = el.shadowRoot!.querySelector('svg')!;
    await waitUntil(() => title.getBoundingClientRect().top >= svg.getBoundingClientRect().top - 1);
    expect(title.getBoundingClientRect().bottom).to.be.at.most(svg.getBoundingClientRect().bottom + 1);
    expect(title.textContent).to.match(/…$/u);
    expect(title.getAttribute('aria-label')).to.equal(fullTitle);
    expect(el.yLabel).to.equal(fullTitle);

    el.yLabel = 'Count';
    await el.updateComplete;
    expect(title.textContent).to.equal('Count');
    expect(title.getAttribute('aria-label')).to.equal('Count');
    el.yLabel = '';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="axis-title"]').length).to.equal(1);
  });

  it(`refits wide lite-chart glyphs through font, resize and reconnect changes in ${direction}`, async () => {
    const original = 'W'.repeat(100);
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
      dir=${direction} height="16rem" x-label=${original} y-label=${original}
      style="inline-size: 192px"
      .labels=${['A', 'B']} .datasets=${[{ label: 'Values', data: [1, 2] }]}
    ></lr-lite-chart>`);
    const titlesFit = (): boolean => {
      const titles = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-title"]')];
      if (titles.length !== 2) return false;
      const svg = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
      return titles.every((title, index) => {
        const box = title.getBoundingClientRect();
        return index === 0
          ? box.top >= svg.top - 1 && box.bottom <= svg.bottom + 1
          : box.left >= svg.left - 1 && box.right <= svg.right + 1;
      });
    };
    await waitUntil(titlesFit);
    const title = el.shadowRoot!.querySelector<SVGTextElement>('[part="axis-title"]')!;
    const beforeFont = title.textContent!.length;
    el.style.setProperty('--lr-font-size-xs', '24px');
    await waitUntil(() => title.textContent!.length < beforeFont && titlesFit());
    expect(title.getAttribute('aria-label')).to.equal(original);

    const beforeResize = title.textContent!.length;
    el.height = '10rem';
    el.style.inlineSize = '160px';
    await waitUntil(() => title.textContent!.length < beforeResize && titlesFit());
    const beforeReconnect = title.textContent!.length;
    const parent = el.parentElement!;
    el.remove();
    el.style.setProperty('--lr-font-size-xs', '12px');
    parent.append(el);
    await waitUntil(() => title.textContent!.length > beforeReconnect && titlesFit());
    expect(el.xLabel).to.equal(original);
    expect(el.yLabel).to.equal(original);
    expect([...el.shadowRoot!.querySelectorAll('[part="axis-title"]')].map((node) => node.getAttribute('aria-label')))
      .to.deep.equal([original, original]);
  });
}

for (const direction of ['ltr', 'rtl']) {
  it(`refits lite-chart titles after inherited font changes without resizing the SVG in ${direction}`, async () => {
    const original = 'W'.repeat(70);
    const parent = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-theme-font-size-xs: 12px"><lr-lite-chart
      dir=${direction} style="inline-size: 220px" height="16rem" x-label=${original} y-label=${original}
      .labels=${['A', 'B']} .datasets=${[{ label: 'Values', data: [1, 2] }]}
    ></lr-lite-chart></div>`);
    const el = parent.querySelector<LyraLiteChart>('lr-lite-chart')!;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="axis-title"]').length === 2);
    const titles = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-title"]')];
    const fits = (): boolean => titles.every((title) =>
      title.getComputedTextLength() <= Number(title.getAttribute('data-title-extent')) + 1);
    await waitUntil(fits);
    const before = titles.map((title) => title.textContent!.length);
    const allocation = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
    parent.setAttribute('data-lr-theme-scope', '');
    parent.style.setProperty('--lr-theme-font-size-xs', '24px');
    await waitUntil(() => titles.every((title, index) => title.textContent!.length < before[index]!) && fits());
    const after = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
    expect(after.width).to.equal(allocation.width);
    expect(after.height).to.equal(allocation.height);
    expect(titles.map((title) => title.getAttribute('aria-label'))).to.deep.equal([original, original]);
  });
}

it('restores an unpainted lite-chart axis title after its inherited font shrinks enough to fit', async () => {
  const original = 'W'.repeat(70);
  const parent = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-theme-font-size-xs: 64px"><lr-lite-chart
    style="inline-size: 90px" height="16rem" x-label=${original} y-label=${original}
    .labels=${['A', 'B']} .datasets=${[{ label: 'Values', data: [1, 2] }]}
  ></lr-lite-chart></div>`);
  const el = parent.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="axis-title"]').length === 2);
  const title = el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-title"]')[1]!;
  await waitUntil(() => getComputedStyle(title).opacity === '0');
  expect(title.getAttribute('aria-label')).to.equal(original);
  parent.style.setProperty('--lr-theme-font-size-xs', '12px');
  await waitUntil(() => getComputedStyle(title).opacity === '1' &&
    title.getComputedTextLength() <= Number(title.getAttribute('data-title-extent')) + 1);
  expect(title.textContent!.length).to.be.greaterThan(0);
  expect(el.xLabel).to.equal(original);
});

for (const direction of ['ltr', 'rtl']) {
  it(`renders readable positive logarithmic ticks at the original canary allocation in ${direction}`, async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
      dir=${direction} height="16rem" x-label="Scenario" y-label="Latency in milliseconds, logarithmic scale"
      style="inline-size: 352px" scale-type="logarithmic"
      .labels=${['1 ms', '10 ms', '100 ms', '1,000 ms']}
      .datasets=${[{ label: 'Latency', data: [1, 10, 100, 1000] }]}
    ></lr-lite-chart>`);
    const ticks = (): SVGTextElement[] => [...el.shadowRoot!.querySelectorAll<SVGTextElement>(
      '[part="axis-label"][dominant-baseline="middle"]')];
    await waitUntil(() => ticks().length > 1 && el.shadowRoot!.querySelectorAll('[part="bar"]').length === 4);
    // The floor is the decade below the smallest value, so the bar for 1 keeps a visible height.
    expect(ticks().map((tick) => tick.textContent!.trim())).to.deep.equal(['0.1', '1', '10', '100', '1,000']);
    const boxes = ticks().map((tick) => tick.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    for (let index = 1; index < boxes.length; index++) {
      expect(boxes[index]!.top).to.be.greaterThan(boxes[index - 1]!.bottom);
    }
    const grids = [...el.shadowRoot!.querySelectorAll<SVGLineElement>('[part="grid-line"]')];
    const marks = [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
    expect(grids.length).to.equal(marks.length + 1);
    // The 0.1 floor grid line is the bar baseline; each bar top meets the grid line of its value.
    for (const mark of marks) {
      expect(mark.height.baseVal.value).to.be.greaterThan(0);
      expect(mark.y.baseVal.value + mark.height.baseVal.value).to.be.closeTo(grids[0]!.y1.baseVal.value, 0.001);
    }
    marks.forEach((mark, index) => expect(grids[index + 1]!.y1.baseVal.value).to.be.closeTo(mark.y.baseVal.value, 0.001));
  });
}

for (const scale of ['linear', 'sqrt']) {
  it(`preserves the established ${scale} tick values`, async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart scale-type=${scale} style="inline-size: 352px" height="16rem"
      .labels=${['A', 'B', 'C', 'D']} .datasets=${[{ label: 'Values', data: [1, 10, 100, 1000] }]}
    ></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="grid-line"]').length > 1);
    expect([...el.shadowRoot!.querySelectorAll('[part="axis-label"][dominant-baseline="middle"]')]
      .map((tick) => tick.textContent!.trim())).to.deep.equal(['0', '200', '400', '600', '800', '1,000']);
  });
}

for (const values of [[1, 11], [7, 10], [0.01, 0.1, 1], [Number.MIN_VALUE, Number.MAX_VALUE], [-10, 0, 1, 100]]) {
  it(`bounds positive logarithmic ticks and preserves formatter values for ${values.join(',')}`, async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart scale-type="logarithmic" style="inline-size: 352px" height="16rem"
      .labels=${values.map((_, index) => String(index))} .datasets=${[{ label: 'Values', data: values }]}
      .tickFormat=${(value: number) => `Value ${value}`}
    ></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="grid-line"]').length > 1);
    const ticks = [...el.shadowRoot!.querySelectorAll('[part="axis-label"][dominant-baseline="middle"]')]
      .map((tick) => Number(tick.textContent!.trim().slice('Value '.length)));
    expect(ticks.length).to.be.at.most(7);
    expect(ticks.every((value, index) => Number.isFinite(value) && value > 0 &&
      (index === 0 || value > ticks[index - 1]!))).to.equal(true);
    const grids = [...el.shadowRoot!.querySelectorAll<SVGLineElement>('[part="grid-line"]')];
    expect(grids.every((grid) => Number.isFinite(grid.y1.baseVal.value))).to.equal(true);
    const tops = grids.map((grid) => grid.y1.baseVal.value);
    expect(Math.min(...tops)).to.equal(8);
  });
}

for (const tag of ['lr-chart', 'lr-box-plot']) for (const reconnect of [false, true]) {
  it(`${tag} preserves coalesced legend/data updates through ${reconnect ? 'disconnect and reconnect' : 'observer hide and reveal'}`, async () => {
    const original = window.IntersectionObserver;
    HeldIntersectionObserver.instances = [];
    window.IntersectionObserver = HeldIntersectionObserver;
    let el: LyraChart | LyraBoxPlot | undefined;
    try {
      el = mountChart(tag);
      const current = el;
      current.labels = tag === 'lr-chart' ? ['A', 'B'] : ['A'];
      const box = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
      if ('withLegend' in current) {
        current.withLegend = true;
        current.datasets = [{ label: 'Original', data: [box] }];
      } else current.datasets = [{ label: 'Original', data: [1, 2] }];
      await waitUntil(() => (current as unknown as { chartJsModule?: unknown }).chartJsModule !== undefined);
      const observer = HeldIntersectionObserver.instances.find((item) => item.target === current)!;
      observer.deliver(true);
      const previous = await liveChart(current);
      observer.deliver(false);
      current.addEventListener('lr-legend-visibility-change', () => {
        if ('withLegend' in current) current.datasets = [{ label: 'Latest', data: [{ ...box, median: 3.5 }] }];
        else current.datasets = [{ label: 'Latest', data: [90, 91] }];
        if (reconnect) current.remove();
      }, { once: true });
      current.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!.click();
      await current.updateComplete;
      if (reconnect) {
        expect(peer(current) === undefined).to.equal(true);
        document.body.append(current);
        await current.updateComplete;
        expect(peer(current) === undefined).to.equal(true);
        HeldIntersectionObserver.instances.filter((item) => item.target === current).at(-1)!.deliver(true);
      } else {
        expect(previous.data.datasets[0]!.label).to.equal('Original');
        observer.deliver(true);
      }
      const latest = await liveChart(current);
      expect(latest === previous).to.equal(!reconnect);
      expect(latest.data.datasets[0]!.label).to.equal('Latest');
      expect(latest.data.datasets[0]!.data).to.deep.equal(tag === 'lr-chart' ? [90, 91] : [{ ...box, median: 3.5, whiskerMin: 1, whiskerMax: 5 }]);
      expect(latest.isDatasetVisible(0)).to.equal(false);
    } finally {
      el?.remove();
      window.IntersectionObserver = original;
    }
  });
}

it('uses nearest interaction mode for bubble charts and preserves subclass ownChartPlugins with config.plugins', async () => {
  const bubble = mountChart('lr-bubble-chart') as LyraChart;
  bubble.datasets = [{ label: 'Bubbles', points: [{ x: 1, y: 2, r: 5 }] }];
  await bubble.updateComplete;
  const bubblePeer = await liveChart(bubble);
  expect((bubblePeer.options.interaction as { mode?: string } | undefined)?.mode).to.equal('nearest');

  const scatter = mountChart('lr-scatter-chart') as LyraChart;
  scatter.datasets = [{ label: 'Points', points: [{ x: 1, y: 2 }] }];
  scatter.config = { plugins: [] };
  await scatter.updateComplete;
  const scatterPeer = await liveChart(scatter);
  const plugins = (scatterPeer.config as unknown as { plugins?: { id?: string }[] }).plugins ?? [];
  expect(plugins.some(plugin => plugin.id === 'lrScatterPointRings')).to.equal(true);
});

it('detects theme changes on band opacity, focus ring and annotation tone tokens', async () => {
  const scope = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="width:400px; --lr-chart-band-opacity: 0.2; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-width: 2px; --lr-color-danger: rgb(200, 10, 10)">
    <lr-chart without-animation .labels=${['A', 'B']} .datasets=${[{ label: 'S', data: [1, 2] }]}
      .annotations=${[{ axis: 'y', value: 1.5, tone: 'danger' }]}></lr-chart>
  </div>`);
  const chart = scope.querySelector<LyraChart>('lr-chart')!;
  await liveChart(chart);
  const tokens = (chart as unknown as {
    canvasTokens: { hasThemeChanged(): boolean; rememberTheme(): void };
    paint: { annotationOptions(tick: string): Record<string, unknown>; };
  });
  tokens.paint.annotationOptions('rgb(0, 0, 0)');
  tokens.canvasTokens.rememberTheme();
  expect(tokens.canvasTokens.hasThemeChanged()).to.equal(false);

  scope.style.setProperty('--lr-chart-band-opacity', '0.5');
  expect(tokens.canvasTokens.hasThemeChanged()).to.equal(true);
  tokens.canvasTokens.rememberTheme();

  scope.style.setProperty('--lr-focus-ring-color', 'rgb(9, 8, 7)');
  expect(tokens.canvasTokens.hasThemeChanged()).to.equal(true);
  tokens.canvasTokens.rememberTheme();

  scope.style.setProperty('--lr-focus-ring-width', '4px');
  expect(tokens.canvasTokens.hasThemeChanged()).to.equal(true);
  tokens.canvasTokens.rememberTheme();

  scope.style.setProperty('--lr-color-danger', 'rgb(10, 200, 10)');
  expect(tokens.canvasTokens.hasThemeChanged()).to.equal(true);
});

it('tracks ancestor data-lr-motion changes after cross-document adoption without arming while detached', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const chart = document.createElement('lr-chart') as LyraChart;
  chart.labels = ['A'];
  chart.datasets = [{ label: 'S', data: [1] }];
  try {
    const doc = frame.contentDocument!;
    doc.adoptNode(chart);
    // Detached adoption must not arm before connection; connecting into the iframe observes its ancestors.
    const wrapper = doc.createElement('div');
    wrapper.append(chart);
    doc.body.append(wrapper);
    await waitUntil(() => peer(chart) !== undefined, 'adopted chart should initialize', { timeout: 5000 });
    await chart.updateComplete;
    wrapper.setAttribute('data-lr-motion', 'reduce');
    await waitUntil(() => peer(chart)?.options.animation === false, 'adopted chart should observe ancestor data-lr-motion', { timeout: 5000 });
  } finally {
    chart.remove();
    frame.remove();
  }
});
