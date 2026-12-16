import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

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
  return prepareLyraSeriesData(sources.map(({ id, points }) => ({ id, label: id, input: {
    count: points.length, revision: 1,
    read: (start: number, count: number) => points.slice(start, start + count).map(([x, y]) => ({ x: x * HOUR, y })),
  } })));
}

// Must stay first: the value-axis measuring context is created once per module.
it('estimates value-axis labels per glyph when the canvas measuring context is unavailable', async () => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function getContext() { throw new Error('Canvas disabled'); } as typeof original;
  try {
    const gutter = async (glyph: string) => {
      const chart = await mount(html`<lr-lite-chart style="width: 480px" .labels=${['A']}
        .datasets=${[{ label: 'Count', data: [4] }]} .tickFormat=${() => glyph.repeat(10)}></lr-lite-chart>`);
      return Number(chart.shadowRoot!.querySelector('[part="axis-label"][data-axis="y"]')!.getAttribute('x'));
    };
    const wide = await gutter('値');
    const narrow = await gutter('a');
    // A CJK-range glyph is estimated at a full em, any other glyph at 0.6em.
    expect(narrow / wide).to.be.closeTo(0.6, 0.03);
  } finally {
    HTMLCanvasElement.prototype.getContext = original;
  }
});

it('reads the time comparison by pointer in RTL, clears it outside the plot and reports gaps as no data', async () => {
  const data = await prepared([
    { id: 'observed', points: [[0, 1], [5, null], [6, 6], [10, 10]] },
    { id: 'lower', points: [[0, 0], [10, 2]] },
    { id: 'upper', points: [[0, 3], [10, 12]] },
  ]);
  const chart = await mount(html`<lr-lite-chart dir="rtl" type="line" time-axis="hour" lang="en" max-labels="3"
    style="width: 600px" .preparedData=${data}
    .timeComparison=${{ series: { observed: { tolerance: 0 } }, bands: [{ lower: 'lower', upper: 'upper', label: 'Range' }] }}>
  </lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const band = root.querySelector('[part="time-band"]')!;
  const points = (dataset: number) => [...root.querySelectorAll<SVGCircleElement>(`[part="point"][data-dataset-index="${dataset}"]`)]
    .map(point => Number(point.getAttribute('cx')));
  // Mirrored: the earliest sample sits at the inline start, which is the right edge in RTL.
  const lower = points(1);
  expect(lower[0]!).to.be.greaterThan(lower[1]!);
  const starts = [...band.getAttribute('d')!.matchAll(/M([^,]+),/g)].map(match => Number(match[1]));
  expect(starts[0]).to.be.closeTo(lower[0]!, 0.5);
  // max-labels bounds the calendar ticks.
  expect(root.querySelectorAll('[part="axis-label"][data-axis="x"]').length).to.be.within(1, 3);

  const readout = root.querySelector<HTMLOutputElement>('[part="time-readout"]')!;
  const svg = root.querySelector('svg')!;
  const box = svg.getBoundingClientRect();
  const [right, left] = [lower[0]!, lower[1]!];
  const matrix = svg.getScreenCTM()!;
  const screenX = (x: number) => Math.round(matrix.a * x + matrix.e);
  const y = Math.round(box.top + box.height / 2);
  try {
    // Hour 5 lies halfway between the RTL plot edges; the observed series has no sample within 0ms there.
    await sendMouse({ type: 'move', position: [screenX((right + left) / 2), y] });
    await waitUntil(() => readout.textContent?.includes('observed') === true, 'pointer reading');
    expect(readout.textContent).to.include('No data');
    expect(readout.textContent).to.include('lower');
    // Outside the plot along x clears the reading.
    await sendMouse({ type: 'move', position: [Math.round(box.left) + 1, y] });
    await waitUntil(() => readout.textContent === '', 'reading cleared outside the plot');
  } finally {
    await resetMouse();
  }
});

it('places a single-instant calendar tick at the centre of the time axis', async () => {
  const data = await prepared([{ id: 'only', points: [[24, 3]] }]);
  const chart = await mount(html`<lr-lite-chart type="line" time-axis="day" lang="en" style="width: 400px"
    .preparedData=${data}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const ticks = [...root.querySelectorAll('[part="axis-label"][data-axis="x"]')];
  expect(ticks.length).to.equal(1);
  expect(ticks[0]!.getAttribute('text-anchor')).to.equal('middle');
  const point = root.querySelector('[part="point"]')!;
  expect(Number(ticks[0]!.getAttribute('x'))).to.be.closeTo(Number(point.getAttribute('cx')), 0.5);
});

it('moves numeric missing categories, category bands and x annotations with their categories when appendData drops the oldest', async () => {
  const chart = await mount(html`<lr-lite-chart style="width: 480px" .labels=${['A', 'B', 'C', 'D']}
    .datasets=${[{ label: 'Count', data: [1, 2, 3, 4] }]} .missingCategories=${[0, 2, 'D']}
    .categoryBands=${[
      { start: 1, end: 2, label: 'Middle' },
      { start: 'A', end: 3, label: 'Named start' },
      { start: 0, end: 0, label: 'Dropped' },
      { start: 'B', end: 'C', label: 'By label' },
      { start: 2, end: 'D', label: 'Open end' },
    ]}
    .annotations=${[
      { axis: 'x', from: 1, to: 3, label: 'Window' },
      { axis: 'x', from: 0, to: 0, label: 'Gone range' },
      { axis: 'x', value: 2, label: 'Marker' },
      { axis: 'y', value: 2, label: 'Target' },
    ]}></lr-lite-chart>`);
  chart.appendData('E', [5], 4);
  await chart.updateComplete;
  expect(chart.labels).to.deep.equal(['B', 'C', 'D', 'E']);
  expect(chart.missingCategories).to.deep.equal([1, 'D']);
  expect(chart.categoryBands.map(band => [band.label, band.start, band.end])).to.deep.equal([
    ['Middle', 0, 1], ['Named start', 'A', 2], ['By label', 'B', 'C'], ['Open end', 1, 'D'],
  ]);
  expect(chart.annotations.map(annotation => [annotation.label, annotation.from, annotation.to, annotation.value])).to.deep.equal([
    ['Window', 0, 2, undefined], ['Marker', undefined, undefined, 1], ['Target', undefined, undefined, 2],
  ]);
});

it('fits a blank category label without a text node next to a truncated one', async () => {
  const long = 'An exceptionally long category label that cannot fit';
  const chart = await mount(html`<lr-lite-chart style="width: 300px" .labels=${['', long, 'C']}
    .datasets=${[{ label: 'Count', data: [1, 2, 3] }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const ticks = () => [...root.querySelectorAll<SVGTextElement>('[part="axis-label"][data-full-label]')];
  await waitUntil(() => ticks()[1]?.textContent?.trim().endsWith('…') === true, 'long label truncated');
  expect(ticks()[0]!.textContent!.trim()).to.equal('');
  expect(ticks()[1]!.getAttribute('aria-label')).to.equal(long);
});

for (const type of ['bar', 'line'] as const) {
  it(`marks a missing ${type} category past the last label`, async () => {
    const chart = await mount(html`<lr-lite-chart style="width: 420px" .type=${type} .labels=${['A', 'B']}
      .missingCategories=${[2]} .datasets=${[{ label: 'Count', data: [1, 2, null] }]}></lr-lite-chart>`);
    const gap = chart.shadowRoot!.querySelector('[part="category-gap"]');
    expect(gap?.getAttribute('data-index')).to.equal('2');
  });
}

it('names an unlabelled legend series with the localized fallback', async () => {
  const chart = await mount(html`<lr-lite-chart with-legend style="width: 320px" .labels=${['A']}
    .datasets=${[{ label: '  ', data: [1] }]}></lr-lite-chart>`);
  expect(chart.shadowRoot!.querySelector('[part~="legend-item"]')?.textContent?.trim()).to.equal('Series');
  chart.strings = { chartSeriesLabel: 'Reihe' };
  await chart.updateComplete;
  expect(chart.shadowRoot!.querySelector('[part~="legend-item"]')?.textContent?.trim()).to.equal('Reihe');
});

it('keeps the palette when seriesColors is null or its iteration throws', async () => {
  const data = await prepared([{ id: 'a', points: [[0, 1], [1, 2]] }, { id: 'b', points: [[0, 2], [1, 3]] }]);
  const chart = await mount(html`<lr-lite-chart type="line" style="width: 400px" .preparedData=${data}></lr-lite-chart>`);
  const strokes = () => [...chart.shadowRoot!.querySelectorAll('[part="line"]')].map(line => getComputedStyle(line).stroke);
  const defaults = strokes();
  chart.seriesColors = [['b', 'rgb(1, 2, 3)']];
  await waitUntil(() => strokes()[1] === 'rgb(1, 2, 3)');
  chart.seriesColors = null as unknown as typeof chart.seriesColors;
  await waitUntil(() => strokes()[1] === defaults[1]);
  // A caller iterable that fails part-way applies none of its entries rather than a partial set.
  chart.seriesColors = (function* failing() {
    yield ['a', 'rgb(4, 5, 6)'] as const;
    throw new Error('color source failed');
  })() as unknown as typeof chart.seriesColors;
  await chart.updateComplete;
  expect(strokes()).to.deep.equal(defaults);
});

it('forgets synchronization positions of categories removed from a synchronized chart', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-lite-chart layout="scroll" sync-group="shrink" .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'Owner', data: [1, 2, 3] }]}></lr-lite-chart>
    <lr-lite-chart layout="scroll" sync-group="shrink" .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'Peer', data: [4, 5, 6] }]}></lr-lite-chart></div>`);
  const [owner, peer] = [...wrapper.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
  const a = owner!.shadowRoot!;
  const b = peer!.shadowRoot!;
  // Native titles give way once the lazily loaded synchronization controller is ready.
  await waitUntil(() => !!a.querySelector('[part="bar"]') && !a.querySelector('[part="bar"] title') && !b.querySelector('[part="bar"] title'));
  owner!.labels = ['A', 'B'];
  owner!.datasets = [{ label: 'Owner', data: [1, 2] }];
  await owner!.updateComplete;
  expect(a.querySelector('[part="bar"][data-index="2"]') === null, 'the removed category bar is gone').to.equal(true);
  const tooltip = () => a.querySelector('[part="sync-tooltip"]')?.textContent ?? '';
  await focusByKeyboard(b.querySelector<SVGGraphicsElement>('[part="bar"][data-index="1"]')!);
  await waitUntil(() => tooltip().includes('Owner'), 'the surviving category synchronizes');
  await focusByKeyboard(b.querySelector<SVGGraphicsElement>('[part="bar"][data-index="2"]')!);
  await waitUntil(() => !tooltip().includes('Owner'), 'the removed category no longer synchronizes');
});

it('measures axis labels with its own document and recovers from a first refusal', async () => {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'inline-size: 640px; block-size: 400px';
  document.body.append(frame);
  const owner = frame.contentDocument!;
  const FrameCanvas = (frame.contentWindow as unknown as typeof globalThis).HTMLCanvasElement;
  const original = FrameCanvas.prototype.getContext;
  let measured = 0;
  let refuse = true;
  FrameCanvas.prototype.getContext = function getContext(this: HTMLCanvasElement, ...args: unknown[]) {
    measured += 1;
    return refuse ? null : (original as (...input: unknown[]) => unknown).apply(this, args);
  } as typeof original;
  try {
    const chart = document.createElement('lr-lite-chart');
    chart.labels = ['A', 'B'];
    chart.datasets = [{ label: 'One', data: [1, 2] }];
    owner.body.append(chart);
    await chart.updateComplete;
    await waitUntil(() => measured > 0, 'the frame canvas is asked to measure');
    refuse = false;
    const refused = measured;
    chart.datasets = [{ label: 'One', data: [1000, 2000] }];
    await chart.updateComplete;
    await waitUntil(() => measured > refused, 'a refused context is asked for again');
  } finally {
    FrameCanvas.prototype.getContext = original;
    frame.remove();
  }
});
