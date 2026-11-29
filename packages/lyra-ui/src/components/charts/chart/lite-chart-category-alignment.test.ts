import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys, sendMouse } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';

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
    await waitUntil(() => !!mark(bar, 3) && !!mark(line, 3));
    for (const index of [0, 1, 2, 3]) {
      expect(center(mark(line, index))).to.be.closeTo(center(mark(bar, index)), 0.5);
      const tick = [...line.shadowRoot!.querySelectorAll('[part="axis-label"]')].find(node =>
        node.getAttribute('aria-label') === labels[index] || node.textContent?.trim() === labels[index]);
      expect(Number(tick!.getAttribute('x'))).to.be.closeTo(Number(mark(line, index).getAttribute('cx')), 0.1);
    }
    const point = mark(line, 2);
    const bounds = point.getBoundingClientRect();
    const position: [number, number] = [Math.round(center(point)), Math.round(bounds.y + bounds.height / 2)];
    await sendMouse({ type: 'move', position });
    await waitUntil(() => !!bar.shadowRoot!.querySelector('[part="sync-crosshair"]'));
    expect(center(bar.shadowRoot!.querySelector('[part="sync-crosshair"]')!)).to.be.closeTo(center(point), 2);
    const activation = oneEvent(line, 'lr-datum-activate');
    await sendMouse({ type: 'click', position });
    expect((await activation).detail.index).to.equal(2);
    await focusByKeyboard(point as unknown as HTMLElement);
    await sendKeys({ press: dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight' });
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
