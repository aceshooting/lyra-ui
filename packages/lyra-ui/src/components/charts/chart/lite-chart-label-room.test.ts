import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import '../../lr-histogram.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraHistogram } from './histogram.class.js';
import type { LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';

type Box = { x: number; y: number; width: number; height: number };

async function mount(template: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = await fixture<LyraLiteChart>(template);
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return chart.plotWidth > 0 && chart.plotHeight > 0;
  }, 'lite-chart plot box measured');
  await el.updateComplete;
  // Label fitting runs in updated(); one more frame lets the refit settle.
  await new Promise(resolve => requestAnimationFrame(resolve));
  return el;
}

const box = (node: SVGGraphicsElement): Box => {
  const { x, y, width, height } = node.getBBox();
  return { x, y, width, height };
};

const intersects = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const attr = (node: Element, name: string): number => Number(node.getAttribute(name));

const bars = (el: LyraLiteChart) => [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];

const annotationText = (el: LyraLiteChart, label: string) =>
  el.shadowRoot!.querySelector<SVGTextElement>(`[part="annotation"][aria-label="${label}"] text`)!;

describe('logarithmic floor', () => {
  it('gives the smallest positive value a visible height and a round bottom tick', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" scale-type="logarithmic" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b', 'c']} .datasets=${[{ label: 'S', data: [1, 10, 100] }]}></lr-lite-chart>`);
    await waitUntil(() => bars(el).length === 3);
    const heights = bars(el).map(bar => attr(bar, 'height'));
    expect(heights[0], 'a value of 1 is not drawn on the baseline').to.be.greaterThan(5);
    // Each decade still gets the same height.
    expect(heights[1]! - heights[0]!).to.be.closeTo(heights[2]! - heights[1]!, 2);
    const ticks = [...el.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="y"]')].map(tick => tick.textContent!.trim());
    expect(ticks[0]).to.equal('0.1');
  });

  it('keeps a count-1 histogram bin distinguishable from an empty bin on a logarithmic axis', async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" scale-type="logarithmic"
      style="inline-size:480px;block-size:240px" .bins=${3} .values=${[0, 8, 8, 8, 8, 8, 9]}></lr-histogram>`);
    const chart = () => el.shadowRoot!.querySelector('lr-lite-chart');
    await waitUntil(() => (chart()?.shadowRoot?.querySelectorAll('[part="bar"]').length ?? 0) >= 2);
    const heights = [...chart()!.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')]
      .map(bar => Number(bar.getAttribute('height')));
    expect(heights[0], 'the single-value bin has height').to.be.greaterThan(1);
  });
});

describe('annotation label room', () => {
  it('keeps an x reference label above the tallest bar', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b', 'c']} .datasets=${[{ label: 'S', data: [3, 5, 10] }]}
      .annotations=${[{ axis: 'x', value: 2, label: 'Median 130' }]}></lr-lite-chart>`);
    await waitUntil(() => bars(el).length === 3 && !!annotationText(el, 'Median 130'));
    const label = box(annotationText(el, 'Median 130'));
    const tallest = bars(el)[2]!;
    expect(label.y + label.height, 'label ends above the tallest bar').to.be.at.most(attr(tallest, 'y') + 0.5);
    expect(intersects(label, box(tallest))).to.equal(false);
  });

  it('reserves no label row when no x annotation is labelled', async () => {
    const plain = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [3, 10] }]}></lr-lite-chart>`);
    const unlabelled = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [3, 10] }]}
      .annotations=${[{ axis: 'x', value: 1 }, { value: 4, label: 'Target' }]}></lr-lite-chart>`);
    await waitUntil(() => bars(plain).length === 2 && bars(unlabelled).length === 2);
    expect(attr(bars(unlabelled)[1]!, 'y')).to.equal(attr(bars(plain)[1]!, 'y'));
  });

  it('stacks colliding x labels instead of painting them over one another or a category band label', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="inline-size:320px;block-size:260px"
      .labels=${['a', 'b', 'c', 'd']} .datasets=${[{ label: 'S', data: [4, 6, 8, 10] }]}
      .categoryBands=${[{ start: 0, end: 1, label: 'First half of the period' }]}
      .annotations=${[
        { axis: 'x', value: 1, label: 'Campaign launch reference' },
        { axis: 'x', value: 2, label: 'Price change reference' },
      ]}></lr-lite-chart>`);
    await waitUntil(() => !!annotationText(el, 'Campaign launch reference') && !!annotationText(el, 'Price change reference'));
    const first = annotationText(el, 'Campaign launch reference');
    const second = annotationText(el, 'Price change reference');
    expect(first.textContent, 'the first label paints').to.not.equal('');
    expect(second.textContent, 'the second label paints').to.not.equal('');
    expect(intersects(box(first), box(second)), 'x labels do not overlap').to.equal(false);
    const band = el.shadowRoot!.querySelector<SVGTextElement>('[part="category-band-label"]')!;
    for (const label of [first, second]) {
      expect(intersects(box(label), box(band)), 'x label clears the band label').to.equal(false);
      for (const bar of bars(el)) expect(intersects(box(label), box(bar)), 'x label clears every bar').to.equal(false);
    }
  });

  it('places close y reference labels side by side instead of on top of one another', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [3, 10] }]}
      .annotations=${[{ value: 5, label: 'Lower target' }, { value: 5.2, label: 'Upper target' }]}></lr-lite-chart>`);
    await waitUntil(() => !!annotationText(el, 'Lower target') && !!annotationText(el, 'Upper target'));
    expect(intersects(box(annotationText(el, 'Lower target')), box(annotationText(el, 'Upper target')))).to.equal(false);
  });

  it('covers whole categories with an x range on a bar chart, including a one-category range', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b', 'c']} .datasets=${[{ label: 'S', data: [3, 5, 10] }]}
      .annotations=${[{ axis: 'x', from: 1, to: 1, label: 'Promotion' }]}></lr-lite-chart>`);
    await waitUntil(() => bars(el).length === 3 && !!el.shadowRoot!.querySelector('[part="annotation"] rect'));
    const rect = el.shadowRoot!.querySelector<SVGRectElement>('[part="annotation"] rect')!;
    const bar = bars(el)[1]!;
    expect(attr(rect, 'width'), 'a one-category range is visible').to.be.greaterThan(attr(bar, 'width'));
    expect(attr(rect, 'x')).to.be.at.most(attr(bar, 'x'));
    expect(attr(rect, 'x') + attr(rect, 'width')).to.be.at.least(attr(bar, 'x') + attr(bar, 'width'));
    expect(attr(rect, 'x') + attr(rect, 'width')).to.be.at.most(attr(bars(el)[2]!, 'x'));
  });

  it('places an x annotation between its sampled neighbours in a sampled scroll layout', async () => {
    const labels = Array.from({ length: 100 }, (_, index) => `c${index}`);
    const el = await mount(html`<lr-lite-chart type="bar" layout="scroll" max-records="10" bar-width="20"
      style="inline-size:240px;block-size:200px" .labels=${labels}
      .datasets=${[{ label: 'S', data: labels.map((_, index) => (index % 7) + 1) }]}></lr-lite-chart>`);
    await waitUntil(() => bars(el).length > 2);
    const sampled = bars(el).sort((a, b) => attr(a, 'data-index') - attr(b, 'data-index')).map(bar => ({ index: attr(bar, 'data-index'), center: attr(bar, 'x') + attr(bar, 'width') / 2 }));
    const gap = sampled.findIndex((entry, position) => position > 0 && entry.index - sampled[position - 1]!.index > 1);
    expect(gap, 'the sample skips rows').to.be.greaterThan(0);
    const before = sampled[gap - 1]!;
    const after = sampled[gap]!;
    el.annotations = [{ axis: 'x', value: before.index + 1, label: 'Between' }];
    await el.updateComplete;
    const line = el.shadowRoot!.querySelector<SVGLineElement>('[part="annotation"] line')!;
    expect(attr(line, 'x1')).to.be.greaterThan(before.center);
    expect(attr(line, 'x1')).to.be.lessThan(after.center);
  });
});

describe('value-axis gutter', () => {
  it('widens the unset gutter only as far as a measured tick label needs', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [1_200_000, 2_500_000] }]}></lr-lite-chart>`);
    const ticks = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"][data-axis="y"]')];
    expect(ticks.length).to.be.greaterThan(1);
    for (const tick of ticks) expect(tick.getBBox().x, `${tick.textContent} is not clipped`).to.be.at.least(-0.5);

    const short = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [1, 5] }]}></lr-lite-chart>`);
    const grid = short.shadowRoot!.querySelector('[part="grid-line"]')!;
    expect(attr(grid, 'x1'), 'short ticks keep the 36px default').to.equal(36);
  });

  it('measures automatic gutter labels with the resolved tick font size', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" value-axis-gutter="auto"
      style="inline-size:600px;block-size:240px;--lr-chart-tick-font-size:20px"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [10_000, 20_000] }]}></lr-lite-chart>`);
    for (const tick of el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"][data-axis="y"]')) {
      expect(tick.getBBox().x, `${tick.textContent} is not clipped`).to.be.at.least(-0.5);
    }
  });
});

describe('accessible alternative and legend totals', () => {
  it('keeps every row in the data table of a narrow chart and does not change it on resize', async () => {
    const labels = Array.from({ length: 300 }, (_, index) => `r${index}`);
    const el = await mount(html`<lr-lite-chart type="line" with-data-table style="inline-size:200px;block-size:160px"
      .labels=${labels} .datasets=${[
        { label: 'A', data: labels.map((_, index) => index) },
        { label: 'B', data: labels.map((_, index) => index * 2) },
      ]}></lr-lite-chart>`);
    const rows = () => el.shadowRoot!.querySelectorAll('[part="table"] tbody tr').length;
    const points = () => el.shadowRoot!.querySelectorAll('[part="point"]').length;
    await waitUntil(() => rows() > 0);
    expect(points(), 'the plot is thinned to its width').to.be.lessThan(600);
    expect(rows(), 'the table is not').to.equal(300);
    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.include('data table lists all data');
    el.style.inlineSize = '320px';
    await waitUntil(() => (el as unknown as { plotWidth: number }).plotWidth > 250);
    await el.updateComplete;
    expect(rows()).to.equal(300);
  });

  it('keeps every entry in the data list of a narrow single-series chart', async () => {
    const labels = Array.from({ length: 400 }, (_, index) => `r${index}`);
    const el = await mount(html`<lr-lite-chart type="line" style="inline-size:200px;block-size:160px"
      .labels=${labels} .datasets=${[{ label: 'A', data: labels.map((_, index) => index + 1) }]}></lr-lite-chart>`);
    await waitUntil(() => (el.shadowRoot!.querySelectorAll('[part="data-list"] li').length ?? 0) > 0);
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.be.lessThan(400);
    expect(el.shadowRoot!.querySelectorAll('[part="data-list"] li').length).to.equal(400);
  });

  it('sums the whole series for legend formatter totals, independent of the plotted sample', async () => {
    const labels = Array.from({ length: 500 }, (_, index) => `r${index}`);
    const data = labels.map(() => 2);
    const seen: number[] = [];
    const el = await mount(html`<lr-lite-chart type="line" with-legend style="inline-size:200px;block-size:160px"
      .labels=${labels} .datasets=${[{ label: 'A', data }]}
      .formatter=${({ value, surface }: { value: number; surface: string }) => {
        if (surface === 'legend') seen.push(value);
        return String(value);
      }}></lr-lite-chart>`);
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.be.lessThan(500);
    expect(seen.length).to.be.greaterThan(0);
    expect(seen.every(value => value === 1000)).to.equal(true);
  });
});

describe('appendData windows', () => {
  it('moves index-based properties with their categories when the window drops old ones', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" style="inline-size:480px;block-size:240px"
      .labels=${['a', 'b', 'c', 'd']} .datasets=${[{ label: 'S', data: [1, 2, 3, 4] }]}
      .selectedIndices=${[0, 2]} .missingCategories=${[1, 'c']}
      .categoryBands=${[{ start: 0, end: 0, label: 'Gone' }, { start: 1, end: 3, label: 'Kept' }, { start: 'c', end: 'd', label: 'Named' }]}
      .annotations=${[{ axis: 'x', value: 0, label: 'Old' }, { axis: 'x', value: 3, label: 'Recent' },
        { axis: 'x', from: 0, to: 2, label: 'Span' }, { value: 2, label: 'Target' }]}></lr-lite-chart>`);
    el.appendData('e', [5], 4);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['b', 'c', 'd', 'e']);
    expect(el.selectedIndices).to.deep.equal([1]);
    expect(el.missingCategories).to.deep.equal([0, 'c']);
    expect(el.categoryBands.map(band => [band.label, band.start, band.end])).to.deep.equal([
      ['Kept', 0, 2], ['Named', 'c', 'd'],
    ]);
    expect(el.annotations.map(annotation => [annotation.label, annotation.value, annotation.from, annotation.to])).to.deep.equal([
      ['Recent', 2, undefined, undefined], ['Span', undefined, -1, 1], ['Target', 2, undefined, undefined],
    ]);
  });

  it('leaves index-based properties alone while the window still holds every category', async () => {
    const selected = [0, 1];
    const el = await mount(html`<lr-lite-chart type="bar" .labels=${['a', 'b']}
      .datasets=${[{ label: 'S', data: [1, 2] }]} .selectedIndices=${selected}></lr-lite-chart>`);
    el.appendData('c', [3], 5);
    await el.updateComplete;
    expect(el.selectedIndices).to.deep.equal(selected);
  });
});

describe('prepared data with many series', () => {
  it('renders many uneven series that fit maxRecords instead of rejecting the chart for a table budget', async () => {
    // 300 + 9 x 70 = 930 entries fit the 1,000-entry budget, but the union of rows across ten
    // series (302 x 10 cells) exceeds a 1,000-cell rectangular table.
    const series = Array.from({ length: 10 }, (_, seriesIndex) => {
      const length = seriesIndex === 0 ? 300 : 70;
      return {
        id: `s${seriesIndex}`, label: `Series ${seriesIndex}`,
        counts: { sourceCount: length, validCount: length, invalidCount: 0 },
        xDomain: { min: 0, max: length - 1 }, yDomain: { min: 0, max: length - 1 },
        samples: Array.from({ length }, (_, index) => ({ x: index, y: index, sourceIndex: index, breakBefore: index === 0 })),
      };
    });
    const prepared: LyraPreparedSeriesData = { kind: 'series', revision: 'many', getPoint: ref => ({ x: ref.sourceIndex, y: 1 }), series };
    const el = await mount(html`<lr-lite-chart type="line" style="inline-size:600px;block-size:240px"
      .preparedData=${prepared}></lr-lite-chart>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="line"]').length === 10, 'every series is plotted');
    expect(el.shadowRoot!.textContent).to.not.include('unavailable');
    expect(el.shadowRoot!.querySelectorAll('[part="data-list"] li').length).to.equal(930);
  });
});

describe('category-axis band', () => {
  const labels = Array.from({ length: 12 }, (_, index) => `2026-01-${String(index + 1).padStart(2, '0')}`);
  const datasets = [{ label: 'A', data: labels.map((_, index) => index + 1) }, { label: 'B', data: labels.map(() => 2) }];
  const gap = (el: LyraLiteChart) => {
    const svg = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
    return svg.bottom - Math.max(...bars(el).map(bar => bar.getBoundingClientRect().bottom));
  };

  it('collapses when every category tick is suppressed and keeps it while one tick paints', async () => {
    const el = await mount(html`<lr-lite-chart type="bar" stacked skip-zero scale-type="sqrt" min-bar-height="2"
      without-value-axis height="76px" bar-interaction="category" style="inline-size:480px"
      .labels=${labels} .datasets=${datasets} .axisLabelText=${() => null}></lr-lite-chart>`);
    expect(gap(el)).to.be.closeTo(0, 1);
    el.axisLabelText = (label: string, index: number) => index === 0 ? label : null;
    await el.updateComplete;
    expect(gap(el)).to.be.greaterThan(20);
    el.axisLabelText = () => null;
    el.xLabel = 'Week';
    await el.updateComplete;
    expect(gap(el), 'an axis title keeps the band').to.be.greaterThan(20);
  });

  for (const axes of ['y', 'none'] as const) {
    it(`collapses when axes="${axes}" hides the category axis`, async () => {
      const el = await mount(html`<lr-lite-chart type="bar" axes=${axes} height="76px" style="inline-size:480px"
        .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
      expect(gap(el)).to.be.closeTo(0, 1);
      expect(el.shadowRoot!.querySelectorAll('table tbody th').length || el.shadowRoot!.querySelectorAll('[part="data-list"] li').length)
        .to.be.greaterThan(0);
    });
  }

  it('keeps a stroke margin below a line chart without category text', async () => {
    const el = await mount(html`<lr-lite-chart type="line" axes="y" height="76px" style="inline-size:480px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    const svg = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
    const grid = [...el.shadowRoot!.querySelectorAll('[part="grid-line"]')].map(line => line.getBoundingClientRect().bottom);
    const lowest = Math.max(...grid);
    expect(svg.bottom - lowest).to.be.within(4, 12);
  });
});
