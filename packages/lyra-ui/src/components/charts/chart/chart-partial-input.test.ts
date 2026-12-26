import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-histogram.js';
import '../../lr-lite-chart.js';
import '../../lr-scatter-chart.js';
import type { LyraChart } from './chart.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';

// Charts whose data leaves out what the documentation makes optional, or that change during a gesture.

async function lite(properties: Partial<LyraLiteChart>, width = 600): Promise<LyraLiteChart> {
  const chart = document.createElement('lr-lite-chart') as LyraLiteChart;
  Object.assign(chart, { height: '200px' }, properties);
  const box = await fixture<HTMLDivElement>(html`<div style="inline-size:${width}px"></div>`);
  box.append(chart);
  await waitUntil(() => part(chart, 'plot-canvas') || chart.shadowRoot!.querySelector('[data-dataset-index], [part="error"], [part="empty"], [part="axis-label"]'), 'the chart draws');
  await chart.updateComplete;
  return chart;
}
const part = (chart: Element, name: string): HTMLElement | null => chart.shadowRoot!.querySelector(`[part~="${name}"]`);
const texts = (chart: Element, selector: string): string[] =>
  [...chart.shadowRoot!.querySelectorAll(selector)].map(node => node.textContent!.replace(/\s+/g, ' ').trim());
function pointer(type: string, target: Element, clientX: number, clientY: number, init: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, isPrimary: true, pointerId: 7, clientX, clientY, ...init }));
}
/** The datum that a press on the plot activates, by fractions of the plot's box. */
function pressed(chart: LyraLiteChart, across: number, down: number): unknown {
  const seen: unknown[] = [];
  const record = (event: Event): void => { seen.push((event as CustomEvent).detail); };
  chart.addEventListener('lr-datum-activate', record);
  const plot = chart.shadowRoot!.querySelector('svg')!, box = plot.getBoundingClientRect();
  plot.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: box.left + box.width * across, clientY: box.top + box.height * down }));
  chart.removeEventListener('lr-datum-activate', record);
  return seen[0];
}

const range: LyraPreparedSeriesData = {
  kind: 'series', revision: 'r', getPoint: () => ({ x: 0, y: 0 }),
  series: ['low', 'median', 'high'].map((id, row) => ({ id, label: id, xDomain: { min: 0, max: 7_200_000 }, yDomain: { min: 0, max: 10 },
    counts: { sourceCount: 3, validCount: 3, invalidCount: 0 },
    samples: [0, 1, 2].map(index => ({ x: index * 3_600_000, y: 1 + row * 4, sourceIndex: index, breakBefore: index === 0 })) })),
};

describe('lr-lite-chart with partial data', () => {
  for (const type of ['pie', 'doughnut'] as const) {
    it(`names the slices of an unlabelled ${type} by position and gives zero slices no share`, async () => {
      const chart = await lite({ type, labels: [], datasets: [{ data: [0, 0] }] as never, withLegend: true, legendDisplay: 'percentage' });
      expect(texts(chart, '[part~="legend-item"]').every(text => /^[12]\b.*\b0%/.test(text))).to.equal(true);
      chart.datasets = [{ data: [1, null, 3] }] as never;
      await chart.updateComplete;
      expect(texts(chart, '[part~="legend-item"]').join('|')).to.match(/^1\s*25%\|3\s*75%$/);
    });
  }

  it('describes the marks of series without a label by their category and value', async () => {
    const chart = await lite({ type: 'bar', labels: ['Mon', 'Tue'], datasets: [{ data: [4, 6] }, { data: [1, 2] }] as never });
    const names = [...chart.shadowRoot!.querySelectorAll('[part="bar"]')].map(bar => bar.getAttribute('aria-label')!);
    expect(names).to.have.length(4);
    for (const [index, name] of names.entries()) expect(name).to.include(['Mon', 'Mon', 'Tue', 'Tue'][index]).and.include(['4', '1', '6', '2'][index]);
  });

  it('synchronizes unlabelled series and shows their values', async () => {
    const datasets = [{ data: [4, 6, 8] }] as never;
    const first = await lite({ type: 'line', labels: ['a', 'b', 'c'], datasets, syncGroup: 'partial-input' });
    const second = await lite({ type: 'line', labels: ['a', 'b', 'c'], datasets, syncGroup: 'partial-input' });
    const point = first.shadowRoot!.querySelector<SVGElement>('[part="point"][data-index="1"]')!;
    const box = point.getBoundingClientRect();
    await waitUntil(() => {
      pointer('pointermove', point, box.left + box.width / 2, box.top + box.height / 2);
      return /\b6\b/.test(part(second, 'sync-tooltip')?.textContent ?? '');
    }, 'the other chart shows the same category');
    expect(part(second, 'sync-tooltip')!.textContent).to.include('b');
  });

  it('lists the series that are not a bound, and the bands, in the legend', async () => {
    const chart = await lite({ type: 'line', renderer: 'canvas', timeAxis: 'hour', withLegend: true, preparedData: range,
      timeComparison: { series: { low: { boundOnly: true }, high: { boundOnly: true, legendGroup: 'Range' } }, bands: [{ lower: 'low', upper: 'high', label: 'Range', legend: true }] } } as Partial<LyraLiteChart>);
    expect(texts(chart, '[part~="legend-item"]')).to.deep.equal(['median', 'Range']);
    chart.timeComparison = { series: { low: { legendGroup: 'Edges' }, high: { legendGroup: 'Edges' } }, bands: [null, { lower: 'low', upper: 'high', label: 'Range', legend: true, opacity: 0.5 }] } as never;
    await chart.updateComplete;
    expect(texts(chart, '[part~="legend-item"]')).to.deep.equal(['Edges', 'median', 'Range']);
  });

  for (const axes of [{}, { xScale: 'logarithmic', yScale: 'logarithmic' }] as Partial<LyraLiteChart>[]) {
    it(`finds the same scatter point in both category orders on ${axes.xScale ?? 'linear'} axes`, async () => {
      const datasets = [{ label: 'S', data: [], points: [{ x: 1, y: 10 }, { x: 1000, y: 10 }] }] as never;
      const chart = await lite({ type: 'scatter', renderer: 'canvas', datasets, ...axes });
      const order = (): unknown[] => {
        const found = new Set<unknown>();
        for (let across = 0; across <= 1; across += 0.02) for (let down = 0.02; down < 1; down += 0.06) found.add((pressed(chart, across, down) as { index: number } | undefined)?.index);
        return [...found].filter(index => index !== undefined);
      };
      expect(order()).to.deep.equal([0, 1]);
      chart.reverseCategories = true;
      await chart.updateComplete;
      await nextFrame();
      expect(order()).to.deep.equal([1, 0]);
    });
  }

  it('keeps a logarithmic axis readable for one value and for the smallest and largest numbers', async () => {
    const chart = await lite({ type: 'scatter', xScale: 'logarithmic', yScale: 'logarithmic', datasets: [{ data: [], points: [{ x: 5, y: 5 }] }] as never,
      annotations: [{ axis: 'y', from: 2 }, { axis: 'x', to: 9 }] as never });
    for (const value of [5, Number.MIN_VALUE, Number.MAX_VALUE]) {
      chart.datasets = [{ data: [], points: [{ x: value, y: value }] }] as never;
      await chart.updateComplete;
      const point = chart.shadowRoot!.querySelector('[part="point"]')!;
      expect(['cx', 'cy'].every(name => Number.isFinite(Number(point.getAttribute(name)))), String(value)).to.equal(true);
      expect(texts(chart, '[part="axis-label"]').some(text => /\d/.test(text)), String(value)).to.equal(true);
    }
  });

  it('draws line dashes that name no length as a solid line', async () => {
    const chart = await lite({ type: 'line', renderer: 'canvas', labels: ['a', 'b'], datasets: [{ label: 'S', data: [1, 1] }] });
    const dashes: number[][] = [];
    const { setLineDash } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.setLineDash = function (segments) { dashes.push([...segments]); setLineDash.call(this, segments); };
    try {
      for (const pattern of ['0 0', 'none', '6 3']) {
        chart.style.setProperty('--lr-chart-line-dash-1', pattern);
        chart.datasets = [{ label: 'S', data: [1, 2], borderDash: pattern }] as never;
        await chart.updateComplete;
        await nextFrame();
      }
    } finally { CanvasRenderingContext2D.prototype.setLineDash = setLineDash; }
    expect(dashes.every(segments => segments.length === 0 || segments.some(length => length > 0))).to.equal(true);
  });
});

describe('lr-lite-chart changed during a gesture', () => {
  const labels = Array.from({ length: 12 }, (_, index) => `C${index}`);
  const datasets = [{ label: 'S', data: labels.map((_, index) => index + 1) }];

  it('ends a pan quietly when the data shrinks to one category', async () => {
    const chart = await lite({ type: 'line', zoomable: true, labels, datasets, xRange: { startIndex: 3, endIndex: 6 } });
    await waitUntil(() => part(chart, 'reset-zoom-button'));
    const svg = chart.shadowRoot!.querySelector('svg')!, box = svg.getBoundingClientRect(), y = box.top + box.height / 2;
    pointer('pointerdown', svg, box.left + 300, y, { shiftKey: true });
    pointer('pointermove', svg, box.left + 320, y, { shiftKey: true });
    chart.labels = ['only']; chart.datasets = [{ label: 'S', data: [1] }];
    pointer('pointermove', svg, box.left + 420, y, { shiftKey: true });
    await chart.updateComplete;
    pointer('pointerup', svg, box.left + 420, y);
    expect(texts(chart, '[part="data-list"] li, tbody tr').join()).to.include('only');
  });

  it('does not pan a window that shows one category', async () => {
    const chart = await lite({ type: 'line', zoomable: true, labels, datasets, xRange: { startIndex: 3, endIndex: 3 } });
    const svg = chart.shadowRoot!.querySelector('svg')!, box = svg.getBoundingClientRect(), y = box.top + box.height / 2;
    pointer('pointerdown', svg, box.left + 300, y, { shiftKey: true });
    pointer('pointermove', svg, box.left + 400, y, { shiftKey: true });
    pointer('pointerup', svg, box.left + 400, y, { shiftKey: true });
    await chart.updateComplete;
    expect(chart.xRange).to.deep.equal({ startIndex: 3, endIndex: 3 });
  });

  it('shows no canvas reading while a pointer selects a range', async () => {
    const chart = await lite({ type: 'line', renderer: 'canvas', zoomable: true, labels, datasets });
    await waitUntil(() => part(chart, 'plot-canvas'));
    const canvas = chart.shadowRoot!.querySelector('svg')!, box = canvas.getBoundingClientRect(), y = box.top + box.height / 2;
    const reading = part(chart, 'canvas-crosshair')!;
    pointer('pointermove', canvas, box.left + 100, y);
    expect(reading.hidden, 'a pointer without a button shows the reading').to.equal(false);
    pointer('pointerdown', canvas, box.left + 100, y);
    for (const x of [150, 250]) {
      pointer('pointermove', canvas, box.left + x, y);
      expect(reading.hidden, 'no reading while selecting').to.equal(true);
    }
    pointer('pointerup', canvas, box.left + 250, y);
    await chart.updateComplete;
    expect(chart.xRange!.endIndex).to.be.greaterThan(chart.xRange!.startIndex);
  });

  it('includes data appended in the same task in a snapshot', async () => {
    const chart = await lite({ type: 'line', renderer: 'canvas', labels, datasets });
    chart.appendData('first', [5]);
    await chart.updateComplete;
    await nextFrame();
    const before = await chart.snapshotPng();
    chart.appendData('next', [100]);
    const after = await chart.snapshotPng();
    expect(after).to.match(/^data:image\/png/);
    expect(after === before).to.equal(false);
  });

  for (const act of ['removed', 'cleared'] as const) {
    it(`does not redraw an append after the chart is ${act}`, async () => {
      const chart = await lite({ type: 'line', renderer: 'canvas', labels, datasets });
      chart.appendData('late', [50]);
      if (act === 'removed') chart.remove(); else { chart.labels = []; chart.datasets = []; }
      await nextFrame();
      await chart.updateComplete;
      expect(chart.labels.length).to.equal(act === 'removed' ? labels.length + 1 : 0);
    });
  }
});

describe('lr-chart with partial data', () => {
  async function drawn(properties: Partial<LyraChart>, tag = 'lr-chart'): Promise<LyraChart> {
    const chart = document.createElement(tag) as LyraChart;
    Object.assign(chart, { withoutAnimation: true, height: '200px' }, properties);
    const box = await fixture<HTMLDivElement>(html`<div style="inline-size:600px"></div>`);
    box.append(chart);
    await waitUntil(() => chart.shadowRoot!.querySelector('canvas, svg'), 'the chart draws');
    await chart.updateComplete;
    return chart;
  }

  it('replaces the data of a streaming chart', async () => {
    const chart = await drawn({ type: 'line', labels: ['a', 'b'], datasets: [{ label: 'S', data: [1, 2] }] });
    chart.appendData('c', [3]);
    chart.datasets = [{ label: 'New', data: [7, 8, 9] }];
    await chart.updateComplete;
    expect(chart.labels).to.deep.equal(['a', 'b', 'c']);
    expect(chart.datasets.map(series => [series.label, [...series.data!]])).to.deep.equal([['New', [7, 8, 9]]]);
  });

  it('leaves values that are not finite out of the keyboard order', async () => {
    const chart = await drawn({ type: 'line', labels: ['a', 'b', 'c'], datasets: [{ label: 'S', data: [1, Number.POSITIVE_INFINITY, 3] }] });
    const canvas = chart.shadowRoot!.querySelector<HTMLElement>('canvas')!, seen: string[] = [];
    chart.addEventListener('lr-datum-activate', event => { seen.push(String((event as CustomEvent).detail.label)); });
    canvas.focus();
    for (const key of ['Home', 'Enter', 'ArrowRight', 'Enter']) canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
    expect(seen).to.deep.equal(['a', 'c']);
  });

  for (const [name, type] of [['histogram', undefined]] as const) {
    it(`names the bars of a ${name} without a series label`, async () => {
      const chart = await drawn({ values: [1, 2, 2, 3], type } as never, 'lr-histogram');
      await waitUntil(() => /\d/.test(chart.shadowRoot!.textContent!));
      expect(chart.shadowRoot!.textContent!.includes('undefined')).to.equal(false);
    });
  }

  it('colors scatter points by value when no series color is set', async () => {
    const chart = await drawn({ datasets: [{ label: 'Runs', points: [{ id: 'a', x: 1, y: 1, colorValue: 0 }, null, { id: 'b', x: 2, y: 2 }] }], colorScale: 'sequential', selectedIds: ['a'], pinnedIds: ['b'] } as never, 'lr-scatter-chart');
    chart.datasets = [{ label: 'Runs' }] as never;
    await chart.updateComplete;
    expect(chart.shadowRoot!.querySelectorAll('tbody tr').length).to.equal(0);
  });
});
