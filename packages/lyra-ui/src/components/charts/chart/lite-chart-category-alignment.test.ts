import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';

// Grouped charts import this on first use; loading it here keeps a slow host out of the waits below.
before(async () => { await import('./chart-sync.js'); });

const labels = ['January', 'February', 'March', 'April'];
const datasets = [{ label: 'Samples', data: [3, 1, 4, 2] }];

function mark(chart: LyraLiteChart, index: number): SVGGraphicsElement {
  return chart.shadowRoot!.querySelector<SVGGraphicsElement>(`[data-index="${index}"][part]`)!;
}

function center(node: Element): number {
  const bounds = node.getBoundingClientRect();
  return bounds.x + bounds.width / 2;
}

for (const dir of ['ltr', 'rtl']) {
  it(`aligns ticks, line marks, pointer hits and synchronized crosshairs with bars in ${dir}`, async () => {
    const host = await fixture<HTMLDivElement>(html`<div dir=${dir} style="width:500px">
      <lr-lite-chart sync-group="months" height="7rem" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
      <lr-lite-chart type="line" sync-group="months" height="7rem" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
    </div>`);
    const [bar, line] = [...host.querySelectorAll('lr-lite-chart')] as [LyraLiteChart, LyraLiteChart];
    // The lazy sync controller replaces the standalone SVG tooltip after joining the group.
    await waitUntil(() => {
      const lastBar = mark(bar, 3);
      const lastPoint = mark(line, 3);
      return !!lastBar && !!lastPoint && !lastBar.querySelector('title') && !lastPoint.querySelector('title');
    }, 'both charts have joined the synchronization group');
    await Promise.all([bar.updateComplete, line.updateComplete]);
    await twoFrames();
    for (const index of [0, 1, 2, 3]) {
      expect(center(mark(line, index))).to.be.closeTo(center(mark(bar, index)), 0.5);
      const tick = [...line.shadowRoot!.querySelectorAll('[part="axis-label"]')].find(node =>
        node.getAttribute('aria-label') === labels[index] || node.textContent?.trim() === labels[index]);
      expect(Number(tick!.getAttribute('x'))).to.be.closeTo(Number(mark(line, index).getAttribute('cx')), 0.1);
    }
    const point = mark(line, 2);
    try {
      // Start on a different category so the observed crosshair must follow a real move.
      await hoverUntilMatched(mark(line, 1), 'pointer reaches the previous category');
      await hoverUntilMatched(point, 'pointer reaches the line point');
      await waitUntil(() => {
        const hair = bar.shadowRoot!.querySelector('[part="sync-crosshair"]');
        return !!hair && Math.abs(center(hair) - center(point)) <= 2;
      }, 'peer crosshair reaches the same category');
      expect(center(bar.shadowRoot!.querySelector('[part="sync-crosshair"]')!)).to.be.closeTo(center(point), 2);
      const bounds = point.getBoundingClientRect();
      const position: [number, number] = [Math.round(center(point)), Math.round(bounds.y + bounds.height / 2)];
      const activation = oneEvent(line, 'lr-datum-activate');
      await sendMouse({ type: 'click', position });
      expect((await activation).detail.index).to.equal(2);
    } finally {
      await resetMouse();
    }
    await focusByKeyboard(point as unknown as HTMLElement);
    // Category plots are not mirrored under RTL, so ArrowRight reaches the mark on the right.
    await sendKeys({ press: 'ArrowRight' });
    const keyboard = oneEvent(line, 'lr-datum-activate');
    await sendKeys({ press: 'Enter' });
    expect((await keyboard).detail.index).to.equal(3);
  });
}

it('keeps standalone lines edge-aligned and honors explicit alignment across group changes', async () => {
  const line = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="width:400px" .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
  await waitUntil(() => !!mark(line, 3));
  const edge = center(mark(line, 0));
  line.categoryAlignment = 'band';
  await line.updateComplete;
  expect(center(mark(line, 0))).to.be.greaterThan(edge + 10);
  line.categoryAlignment = 'edge';
  line.syncGroup = 'months';
  await line.updateComplete;
  expect(center(mark(line, 0))).to.be.closeTo(edge, 0.1);
  line.removeAttribute('category-alignment');
  line.categoryAlignment = undefined;
  await line.updateComplete;
  expect(center(mark(line, 0))).to.be.greaterThan(edge + 10);
  line.syncGroup = '  ';
  await line.updateComplete;
  expect(center(mark(line, 0))).to.be.closeTo(edge, 0.1);
});

it('keeps fixed-pitch scrolling and single-category centers aligned', async () => {
  const host = await fixture<HTMLDivElement>(html`<div style="width:320px">
    <lr-lite-chart layout="scroll" bar-width="100" height="7rem" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
    <lr-lite-chart type="line" category-alignment="band" layout="scroll" bar-width="100" height="7rem"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>
  </div>`);
  const [bar, line] = [...host.querySelectorAll('lr-lite-chart')] as [LyraLiteChart, LyraLiteChart];
  await waitUntil(() => !!mark(bar, 3) && !!mark(line, 3));
  const x = (index: number) => Number(mark(line, index).getAttribute('cx'));
  expect(x(3) - x(0)).to.equal(300);
  expect(center(mark(line, 3))).to.be.closeTo(center(mark(bar, 3)), 0.5);
  for (const chart of [bar, line]) {
    chart.labels = ['Only'];
    chart.datasets = [{ label: 'Samples', data: [1] }];
    await chart.updateComplete;
  }
  expect(center(mark(line, 0))).to.be.closeTo(center(mark(bar, 0)), 0.5);
  const single = center(mark(line, 0));
  line.categoryAlignment = 'edge';
  await line.updateComplete;
  expect(center(mark(line, 0))).to.be.closeTo(single, 0.5);
});

it('honors category-alignment="edge" on bar charts along with plot inline padding and bar stroke tokens', async () => {
  const host = await fixture<HTMLDivElement>(html`<div style="width:400px">
    <lr-lite-chart
      type="bar"
      without-value-axis
      category-alignment="edge"
      style="--lr-lite-chart-plot-padding-inline: 20px; --lr-lite-chart-bar-stroke: rgb(255, 255, 255); --lr-lite-chart-bar-stroke-width: 2px;"
      .labels=${labels}
      .datasets=${datasets}
    ></lr-lite-chart>
    <lr-lite-chart
      type="line"
      without-value-axis
      category-alignment="edge"
      style="--lr-lite-chart-plot-padding-inline: 20px;"
      .labels=${labels}
      .datasets=${datasets}
    ></lr-lite-chart>
  </div>`);
  const [bar, line] = [...host.querySelectorAll('lr-lite-chart')] as [LyraLiteChart, LyraLiteChart];
  await waitUntil(() => !!mark(bar, 3) && !!mark(line, 3));
  await twoFrames();
  for (const index of [0, 1, 2, 3]) {
    expect(center(mark(bar, index))).to.be.closeTo(center(mark(line, index)), 0.75);
  }
  const barStyle = getComputedStyle(mark(bar, 0));
  expect([barStyle.stroke, barStyle.strokeWidth]).to.deep.equal(['rgb(255, 255, 255)', '2px']);
});

it('centres a single edge-aligned bar in the plot', async () => {
  const host = await fixture<HTMLDivElement>(html`<div style="width:400px"><lr-lite-chart type="bar" without-value-axis
    category-alignment="edge" .labels=${['Only']} .datasets=${[{ label: 'Load', data: [4] }]}></lr-lite-chart></div>`);
  const bar = host.querySelector<LyraLiteChart>('lr-lite-chart')!;
  await waitUntil(() => !!mark(bar, 0));
  await twoFrames();
  const plot = bar.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
  expect(center(mark(bar, 0))).to.be.closeTo(plot.left + plot.width / 2, 8);
});
