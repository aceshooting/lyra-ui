import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart, LyraLiteChartSeries } from './lite-chart.class.js';

describe('lr-lite-chart streaming layout stability', () => {
  it('reuses SVG title nodes in place and avoids per-frame getComputedTextLength storms during appendData', async () => {
    const labels = Array.from({ length: 120 }, (_, i) => `T${i}`);
    const values = Array.from({ length: 120 }, (_, i) => (i % 40) + 1);
    const chart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        style="inline-size: 640px; height: 240px"
        type="bar"
        .labels=${labels}
        .datasets=${[{ label: 'Load', data: values }]}
      ></lr-lite-chart>
    `);
    await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="bar"]').length > 0);
    await chart.updateComplete;

    const initialTitles = [...chart.shadowRoot!.querySelectorAll('svg title')];
    expect(initialTitles.length).to.be.greaterThan(0);
    const firstTitle = initialTitles[0]!;

    const origTextLen = SVGTextElement.prototype.getComputedTextLength;
    const origGetComputedStyle = window.getComputedStyle;
    let svgTextLengthCalls = 0;
    let hostStyleCalls = 0;
    SVGTextElement.prototype.getComputedTextLength = function (this: SVGTextElement) {
      svgTextLengthCalls += 1;
      return origTextLen.call(this);
    };
    window.getComputedStyle = function (elt: Element, pseudo?: string | null) {
      if (elt === chart) hostStyleCalls += 1;
      return origGetComputedStyle.call(window, elt, pseudo);
    };

    try {
      for (let i = 0; i < 15; i += 1) {
        chart.appendData(`T${120 + i}`, [(i % 30) + 5], 120);
        await chart.updateComplete;
      }
    } finally {
      SVGTextElement.prototype.getComputedTextLength = origTextLen;
      window.getComputedStyle = origGetComputedStyle;
    }

    const afterTitles = [...chart.shadowRoot!.querySelectorAll('svg title')];
    expect(afterTitles.length).to.equal(initialTitles.length);
    expect(afterTitles[0] === firstTitle).to.equal(true);
    expect(svgTextLengthCalls).to.equal(0);
    expect(hostStyleCalls).to.be.lessThan(4);
  });

  it('keeps appendData descriptor reads bounded on large rolling label windows', async () => {
    const count = 2000;
    const chart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        type="line"
        .labels=${Array.from({ length: count }, (_, i) => `L${i}`)}
        .datasets=${[{ label: 'Series', data: Array.from({ length: count }, (_, i) => i) }]}
      ></lr-lite-chart>
    `);
    await chart.updateComplete;
    const original = Object.getOwnPropertyDescriptor;
    let reads = 0;
    Object.getOwnPropertyDescriptor = function (...args: Parameters<typeof original>) {
      reads += 1;
      return original(...args);
    };
    try {
      chart.appendData('L2000', [2000], count);
      await chart.updateComplete;
    } finally {
      Object.getOwnPropertyDescriptor = original;
    }
    expect(reads).to.be.lessThan(100);
    expect(chart.labels.length).to.equal(count);
    expect(chart.labels[0]).to.equal('L1');
    expect(chart.labels[count - 1]).to.equal('L2000');
  });
});

describe('lr-lite-chart maxBarWidth, symmetric padding, and reverseCategories', () => {
  it('clamps bar thickness via max-bar-width and --lr-lite-chart-max-bar-width while centering in the slot', async () => {
    const baseline = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        style="inline-size: 480px"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'S', data: [10, 20] }]}
      ></lr-lite-chart>
    `);
    await waitUntil(() => baseline.shadowRoot!.querySelectorAll('[part="bar"]').length === 2);
    const baseBar = baseline.shadowRoot!.querySelector<SVGRectElement>('[part="bar"]')!;
    const baseWidth = Number(baseBar.getAttribute('width'));
    const baseCenter = Number(baseBar.getAttribute('x')) + baseWidth / 2;
    expect(baseWidth).to.be.greaterThan(60);

    baseline.maxBarWidth = 20;
    await baseline.updateComplete;
    const clampedBar = baseline.shadowRoot!.querySelector<SVGRectElement>('[part="bar"]')!;
    const clampedWidth = Number(clampedBar.getAttribute('width'));
    const clampedCenter = Number(clampedBar.getAttribute('x')) + clampedWidth / 2;
    expect(clampedWidth).to.equal(20);
    expect(clampedCenter).to.be.closeTo(baseCenter, 0.5);

    const tokenChart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        style="inline-size: 480px; --lr-lite-chart-max-bar-width: 14px"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'One', data: [10, 20] }, { label: 'Two', data: [15, 25] }]}
      ></lr-lite-chart>
    `);
    await waitUntil(() => tokenChart.shadowRoot!.querySelectorAll('[part="bar"]').length === 4);
    const bars = [...tokenChart.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
    for (const bar of bars) {
      expect(Number(bar.getAttribute('width'))).to.be.at.most(14.01);
    }

    tokenChart.setAttribute('max-bar-width', '10');
    await tokenChart.updateComplete;
    expect(Number(tokenChart.shadowRoot!.querySelector<SVGRectElement>('[part="bar"]')!.getAttribute('width'))).to.equal(10);

    tokenChart.setAttribute('max-bar-width', '');
    await tokenChart.updateComplete;
    expect(tokenChart.maxBarWidth).to.equal(undefined);
    expect(Number(tokenChart.shadowRoot!.querySelector<SVGRectElement>('[part="bar"]')!.getAttribute('width'))).to.equal(14);
  });

  it('uses symmetric horizontal plot padding when the value axis is hidden unless valueAxisGutter is explicit', async () => {
    const inspectMargins = async (tpl: ReturnType<typeof html>) => {
      const el = await fixture<LyraLiteChart>(tpl);
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="point"]').length === 2);
      const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
      const viewWidth = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
      const points = [...el.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
      const leftPad = Number(points[0]!.getAttribute('cx'));
      const rightPad = viewWidth - Number(points[1]!.getAttribute('cx'));
      return { leftPad, rightPad };
    };

    const withAxis = await inspectMargins(html`
      <lr-lite-chart
        type="line"
        style="inline-size: 360px"
        .labels=${['Start', 'End']}
        .datasets=${[{ label: 'S', data: [10, 20] }]}
      ></lr-lite-chart>
    `);
    expect(withAxis.leftPad).to.be.at.least(36);
    expect(withAxis.rightPad).to.be.closeTo(8, 0.5);

    for (const attrs of ['without-value-axis', 'axes="none"', 'axes="x"'] as const) {
      const el = await fixture<LyraLiteChart>(html`
        <lr-lite-chart
          type="line"
          style="inline-size: 360px"
          ?without-value-axis=${attrs === 'without-value-axis'}
          axes=${attrs === 'axes="none"' ? 'none' : attrs === 'axes="x"' ? 'x' : 'both'}
          .labels=${['Start', 'End']}
          .datasets=${[{ label: 'S', data: [10, 20] }]}
        ></lr-lite-chart>
      `);
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="point"]').length === 2);
      const svg = el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
      const viewWidth = Number(svg.getAttribute('viewBox')!.split(' ')[2]);
      const points = [...el.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
      const leftPad = Number(points[0]!.getAttribute('cx'));
      const rightPad = viewWidth - Number(points[1]!.getAttribute('cx'));
      expect(leftPad).to.be.closeTo(rightPad, 0.5);
      expect(leftPad).to.be.closeTo(8, 0.5);
    }

    const explicit = await inspectMargins(html`
      <lr-lite-chart
        type="line"
        without-value-axis
        value-axis-gutter="44"
        style="inline-size: 360px"
        .labels=${['Start', 'End']}
        .datasets=${[{ label: 'S', data: [10, 20] }]}
      ></lr-lite-chart>
    `);
    expect(explicit.leftPad).to.be.closeTo(44, 0.5);
    expect(explicit.rightPad).to.be.closeTo(8, 0.5);
  });

  it('reverses painted category order and arrow navigation when reverse-categories is set while keeping default order unchanged', async () => {
    const labels = ['First', 'Second', 'Third', 'Fourth'];
    const data = [10, 20, 30, 40];
    const normal = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        dir="rtl"
        style="inline-size: 400px"
        .labels=${labels}
        .datasets=${[{ label: 'S', data }]}
      ></lr-lite-chart>
    `);
    await waitUntil(() => normal.shadowRoot!.querySelectorAll('[part="bar"]').length === 4);
    const normalX = [...normal.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')].map(b => Number(b.getAttribute('x')));
    expect(normalX[0]!).to.be.lessThan(normalX[3]!);

    const reversed = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        dir="rtl"
        reverse-categories
        max-labels="auto"
        style="inline-size: 400px"
        .labels=${labels}
        .datasets=${[{ label: 'S', data }]}
      ></lr-lite-chart>
    `);
    await waitUntil(() => reversed.shadowRoot!.querySelectorAll('[part="bar"]').length === 4);
    const revBars = [...reversed.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
    const revX = revBars.map(b => Number(b.getAttribute('x')));
    expect(revX[0]!).to.be.greaterThan(revX[1]!);
    expect(revX[1]!).to.be.greaterThan(revX[2]!);
    expect(revX[2]!).to.be.greaterThan(revX[3]!);

    await focusByKeyboard(revBars[0]!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(reversed.shadowRoot!.activeElement === revBars[1]).to.equal(true);
    await sendKeys({ press: 'ArrowRight' });
    expect(reversed.shadowRoot!.activeElement === revBars[0]).to.equal(true);

    reversed.type = 'line';
    await reversed.updateComplete;
    const revPoints = [...reversed.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
    expect(Number(revPoints[0]!.getAttribute('cx'))).to.be.greaterThan(Number(revPoints[3]!.getAttribute('cx')));
    await expect(reversed).to.be.accessible();
  });
});

describe('lr-lite-chart type="scatter" and logarithmic axes', () => {
  it('renders peer-free SVG scatter points with linear and logarithmic axes, annotations, interaction, and CSV export', async () => {
    const chart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        type="scatter"
        label="Latency vs throughput"
        x-label="Requests/s"
        y-label="Latency (ms)"
        x-scale="log"
        y-scale="log"
        grid="both"
        with-legend
        style="inline-size: 520px; height: 280px"
        .datasets=${[
          {
            label: 'Cluster A',
            data: [],
            points: [
              { x: 10, y: 1, label: 'Low load' },
              { x: 100, y: 10, r: 6, color: 'rgb(20, 120, 180)', label: 'Mid load' },
              { x: 1000, y: 100, label: 'Peak load' },
            ],
          },
          {
            label: 'Cluster B',
            data: [],
            points: [
              { x: 20, y: 5 },
              { x: 500, y: 50 },
            ],
          },
        ]}
        .annotations=${[
          { axis: 'y', value: 10, label: 'SLO' },
          { axis: 'x', from: 50, to: 200, label: 'Target' },
        ]}
      ></lr-lite-chart>
    `);
    await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="point"]').length === 5);

    expect(chart.type).to.equal('scatter');
    expect(chart.xScale).to.equal('logarithmic');
    expect(chart.yScale).to.equal('logarithmic');

    const points = [...chart.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
    expect(points.length).to.equal(5);
    const x0 = Number(points[0]!.getAttribute('cx'));
    const x1 = Number(points[1]!.getAttribute('cx'));
    const x2 = Number(points[2]!.getAttribute('cx'));
    const y0 = Number(points[0]!.getAttribute('cy'));
    const y1 = Number(points[1]!.getAttribute('cy'));
    const y2 = Number(points[2]!.getAttribute('cy'));
    // Equally spaced decades on log-log axes (10 -> 100 -> 1000 and 1 -> 10 -> 100).
    expect(x1 - x0).to.be.closeTo(x2 - x1, 2);
    expect(y0 - y1).to.be.closeTo(y1 - y2, 2);
    expect(Number(points[1]!.getAttribute('r'))).to.equal(6);
    expect(chart.shadowRoot!.querySelectorAll('[part="annotation"] line').length).to.equal(1);
    expect(chart.shadowRoot!.querySelectorAll('[part="annotation"] rect').length).to.equal(1);

    await focusByKeyboard(points[0]!);
    await sendKeys({ press: 'ArrowRight' });
    expect(chart.shadowRoot!.activeElement === points[1]).to.equal(true);
    const activated = oneEvent(chart, 'lr-datum-activate');
    await sendKeys({ press: 'Enter' });
    const detail = (await activated).detail as { datasetIndex: number; index: number; value: number; label: string };
    expect(detail.datasetIndex).to.equal(0);
    expect(detail.index).to.equal(1);
    expect(detail.value).to.equal(10);
    expect(detail.label).to.equal('Mid load');

    const csv = chart.exportData('csv');
    expect(csv).to.include('Low load');
    expect(csv).to.include('10,1');
    expect(csv).to.include('1000,100');

    await expect(chart).to.be.accessible();
  });

  it('supports scale-type="log" shorthand alias, numeric data fallback, and empty scatter states', async () => {
    const chart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        type="scatter"
        scale-type="log"
        .labels=${['One', 'Two', 'Three']}
        .datasets=${[{ label: 'Fallback', data: [1, 10, 100] }]}
      ></lr-lite-chart>
    `);
    await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="point"]').length === 3);
    expect(chart.scaleType).to.equal('logarithmic');
    expect(chart.xScale).to.equal('linear');

    chart.datasets = [{ label: 'Empty', data: [], points: [{ x: Number.NaN, y: 1 }] }];
    await chart.updateComplete;
    expect(chart.shadowRoot!.querySelector('[part="axis-label"][data-empty]') !== null).to.equal(true);
    expect(chart.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(0);
  });

  it('covers selectedIndices, reverse-categories, points-only datasets, degenerate log domains, and focus ring cleanup on scatter', async () => {
    const chart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart
        type="scatter"
        dir="rtl"
        reverse-categories
        x-scale="logarithmic"
        y-scale="logarithmic"
        style="inline-size: 480px; height: 240px"
        .selectedIndices=${[0]}
        .datasets=${[{ label: 'Single', points: [{ x: 10, y: 10 }] }] as unknown as LyraLiteChart['datasets']}
      ></lr-lite-chart>
    `);
    await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="point"]').length === 1);
    const pt = chart.shadowRoot!.querySelector<SVGCircleElement>('[part="point"]')!;
    expect(pt.hasAttribute('data-selected')).to.equal(true);

    // Non-positive log points and tiny linear scatter values both render cleanly.
    chart.xScale = 'linear';
    chart.yScale = 'linear';
    chart.datasets = [{ label: 'Tiny', data: [], points: [{ x: 1e-8, y: 2e-8 }, { x: 4e-8, y: 5e-8 }] }];
    await chart.updateComplete;
    const pts = [...chart.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
    expect(pts.length).to.equal(2);
    expect(Number(pts[0]!.getAttribute('cx'))).to.be.greaterThan(Number(pts[1]!.getAttribute('cx')));

    // Moving keyboard focus between marks and blurring clears the hit-group focus ring.
    await focusByKeyboard(pts[0]!);
    expect((pts[0]!.parentNode as Element).hasAttribute('data-focus-visible')).to.equal(true);
    await sendKeys({ press: 'ArrowLeft' });
    expect((pts[0]!.parentNode as Element).hasAttribute('data-focus-visible')).to.equal(false);
    expect((pts[1]!.parentNode as Element).hasAttribute('data-focus-visible')).to.equal(true);
    pts[1]!.blur();
    expect((pts[1]!.parentNode as Element).hasAttribute('data-focus-visible')).to.equal(false);

    // Numeric string labels drive X positions when data fallback is used.
    chart.reverseCategories = false;
    chart.labels = ['10', '30'];
    chart.datasets = [{ label: 'NumericLabels', data: [5, 15] }];
    await chart.updateComplete;
    const numPts = [...chart.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
    expect(numPts.length).to.equal(2);
    expect(Number(numPts[1]!.getAttribute('cx'))).to.be.greaterThan(Number(numPts[0]!.getAttribute('cx')));
  });
});

describe('lr-lite-chart scatter domains with annotations and extreme values', () => {
  async function scatter(points: { x: number; y: number }[]): Promise<LyraLiteChart> {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" style="inline-size:480px;height:260px"></lr-lite-chart>`);
    chart.datasets = [{ points } as unknown as LyraLiteChartSeries];
    await chart.updateComplete;
    return chart;
  }
  const marks = (chart: LyraLiteChart) => chart.shadowRoot!.querySelectorAll('[part="point"], circle[part~="point"], [part="bar"]');
  const axisText = (chart: LyraLiteChart, axis: 'x' | 'y') =>
    [...chart.shadowRoot!.querySelectorAll(`[part="axis-label"][data-axis="${axis}"]`)].map((node) => node.textContent!.trim());

  it('widens linear and logarithmic domains to annotations and ignores non-positive log bounds', async () => {
    const chart = await scatter([{ x: 2, y: 3 }, { x: 4, y: 5 }]);
    chart.annotations = [
      { axis: 'x', from: 1, to: 90, label: 'Window' },
      { axis: 'y', value: 70, label: 'Limit' },
      { axis: 'x', from: 8 },
    ];
    await chart.updateComplete;
    await waitUntil(() => chart.shadowRoot!.textContent!.includes('Limit'), 'annotation labels render');
    expect(Number(axisText(chart, 'y').at(-1))).to.be.at.least(70);
    expect(Number(axisText(chart, 'x').at(-1))).to.be.at.least(90);

    chart.xScale = 'logarithmic';
    chart.yScale = 'logarithmic';
    chart.annotations = [{ axis: 'x', from: -5, to: 500 }, { axis: 'y', from: -5, to: 900 }, { axis: 'y', from: 0.5, to: 1 }];
    await chart.updateComplete;
    expect(axisText(chart, 'x').at(-1)).to.equal('1,000');
    expect(axisText(chart, 'y')[0]).to.equal('0.1');
  });

  it('keeps a finite logarithmic domain at both ends of the number range', async () => {
    for (const value of [Number.MIN_VALUE, 1e308]) {
      const chart = await scatter([{ x: value, y: value }]);
      chart.scaleType = 'logarithmic';
      chart.xScale = 'logarithmic';
      await chart.updateComplete;
      const coordinates = [...chart.shadowRoot!.querySelectorAll('svg [x], svg [cx]')]
        .map((node) => node.getAttribute('x') ?? node.getAttribute('cx')!);
      expect(coordinates.filter((entry) => !Number.isFinite(Number(entry)))).to.deep.equal([]);
    }
  });

  it('places axis titles on the right in RTL and names points of an unlabeled series', async () => {
    const chart = await scatter([{ x: 1, y: 1 }, { x: 2, y: 2 }]);
    chart.yLabel = 'Value';
    chart.grid = 'none';
    chart.dir = 'rtl';
    await chart.updateComplete;
    const title = () => chart.shadowRoot!.querySelector('[part="axis-title"]');
    await waitUntil(() => title()?.getAttribute('transform')?.startsWith('rotate(90') === true, 'mirrored title');
    expect(chart.shadowRoot!.querySelectorAll('[part="grid-line"]').length).to.equal(0);
    expect(marks(chart).length).to.be.greaterThan(0);
    expect(chart.shadowRoot!.querySelector('svg title')!.textContent).to.contain('Series');
  });
});

it('spreads x values on a logarithmic axis whose upper power of ten overflows', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="scatter" x-scale="logarithmic" style="inline-size:400px;block-size:200px"
    .datasets=${[{ label: 'S', data: [], points: [1, 10, 1.5e308].map(x => ({ x, y: 1 })) }]}></lr-lite-chart>`);
  const centers = () => [...el.shadowRoot!.querySelectorAll('[part="point"]')].map(point => point.getBoundingClientRect().left);
  await waitUntil(() => centers().length === 3);
  const [one, ten, huge] = centers();
  expect(ten! - one!).to.be.within(0.5, 5);
  expect(huge! - ten!).to.be.greaterThan(200);
});

it('falls back to endpoint ticks when logarithmic log10 span collapses near Number.MAX_VALUE', async () => {
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
    type="scatter"
    x-scale="logarithmic"
    style="inline-size:320px;block-size:180px"
    .datasets=${[{ label: 'Extreme', data: [], points: [{ x: 1.000000000000001e308, y: 10 }] }]}
  ></lr-lite-chart>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="point"]').length === 1);
  expect(el.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="x"]').length).to.equal(2);
});
