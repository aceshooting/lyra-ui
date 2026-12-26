import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendMouse, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';

function points(chart: LyraLiteChart): SVGCircleElement[] {
  return [...chart.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
}

it('keeps nonpositive observations individually accessible at the log baseline and restores decade spacing after replacement', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" scale-type="logarithmic"
    style="inline-size:420px;block-size:240px" .labels=${['Loss', 'Even', 'Gain']}
    .datasets=${[{ label: 'Balance', data: [-8, -4, 0] }]}></lr-lite-chart>`);
  await waitUntil(() => points(chart).length === 3);
  const positions = () => points(chart).map(point => point.cy.baseVal.value);
  const original = positions();
  expect(original.every(value => Number.isFinite(value) && value === original[0])).to.equal(true);
  for (const [index, point] of points(chart).entries()) {
    expect(point.getAttribute('aria-label')).to.include(chart.labels[index]!);
    expect(point.getAttribute('aria-label')).to.include(String(chart.datasets[0]!.data[index]));
  }
  chart.datasets = [{ label: 'Balance', data: [1, 10, 100] }];
  await chart.updateComplete;
  const [low, middle, high] = positions() as [number, number, number];
  expect(low - middle).to.be.greaterThan(1);
  expect(low - middle).to.be.closeTo(middle - high, 1);
  expect(points(chart)[0]!.getAttribute('aria-label')).to.include('1');
});

it('centres zero between opposite finite extremes when their linear span overflows', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" without-zero-baseline
    style="inline-size:420px;block-size:240px" .labels=${['Low', 'Middle', 'High']}
    .datasets=${[{ label: 'Range', data: [-Number.MAX_VALUE, 0, Number.MAX_VALUE] }]}></lr-lite-chart>`);
  await waitUntil(() => points(chart).length === 3);
  const [low, middle, high] = points(chart).map(point => point.cy.baseVal.value) as [number, number, number];
  expect(low - high).to.be.greaterThan(30);
  expect(middle).to.be.closeTo(high + (low - high) / 2, 1);
  expect(points(chart)[1]!.getAttribute('aria-label')).to.include('Middle');
});

it('keeps the previous overview window when a track press is vetoed and restores the default on Escape', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line"
    style="inline-size:500px;block-size:240px" .labels=${['A', 'B', 'C', 'D', 'E', 'F']}
    .datasets=${[{ label: 'Visits', data: [1, 2, 3, 4, 5, 6] }]} .defaultWindow=${{ last: 2 }}></lr-lite-chart>`);
  await waitUntil(() => points(chart).length === 2);
  const visible = () => points(chart).map(point => Number(point.dataset['index']));
  const events: unknown[] = [];
  chart.addEventListener('lr-zoom-request', event => events.push(event.detail));
  chart.addEventListener('lr-zoom-request', event => event.preventDefault(), { once: true });
  const strip = chart.shadowRoot!.querySelector('[part="overview"]')!.getBoundingClientRect();
  const position: [number, number] = [Math.round(strip.left + strip.width * 0.1), Math.round(strip.top + strip.height / 2)];
  try {
    await sendMouse({ type: 'click', position });
    await chart.updateComplete;
    expect(visible()).to.deep.equal([4, 5]);
    expect(chart.xRange).to.equal(null);
    await sendMouse({ type: 'click', position });
    await waitUntil(() => visible()[0] === 0);
    expect(visible()).to.deep.equal([0, 1]);
    expect(events).to.deep.equal(Array(2).fill({ zoomed: true, range: { startIndex: 0, endIndex: 1 } }));
    await focusByKeyboard(points(chart)[0]! as unknown as HTMLElement);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => visible()[0] === 4);
    expect(visible()).to.deep.equal([4, 5]);
    expect(events.at(-1)).to.deep.equal({ zoomed: true, range: { startIndex: 4, endIndex: 5 } });
    expect(chart.xRange).to.equal(null);
  } finally { await resetMouse(); }
});

it('draws a missing category marker inside its own grouped or stacked bar slot', async () => {
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="bar" null-style="gap-mark"
    style="inline-size:520px;block-size:240px" .labels=${['Start', 'Middle', 'End']}
    .datasets=${[{ label: 'Actual', data: [1, null, 2] }, { label: 'Forecast', data: [4, 5, 6] }]}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const gap = () => root.querySelector<SVGRectElement>('[part="gap-mark"]')!;
  const forecast = () => root.querySelector<SVGRectElement>('[part="bar"][data-dataset-index="1"][data-index="1"]')!;
  await waitUntil(() => !!gap() && !!forecast());
  expect(gap().getAttribute('aria-label')).to.include('Actual');
  expect(gap().getAttribute('aria-label')).to.include('Middle');
  expect(gap().getAttribute('aria-label')).to.include('No data');
  expect(gap().getBoundingClientRect().right).to.be.at.most(forecast().getBoundingClientRect().left + 1);
  chart.stacked = true;
  await chart.updateComplete;
  expect(gap().getBoundingClientRect().left).to.be.closeTo(forecast().getBoundingClientRect().left, 1);
  expect(gap().getBoundingClientRect().width).to.be.closeTo(forecast().getBoundingClientRect().width, 1);
});

it('reads an observation outside the calendar date range using the numeric timestamp', async () => {
  const time = 9e15;
  const sample = [{ x: time, y: 7 }, { x: time + 1000, y: 9 }];
  const prepared = await prepareLyraSeriesData([{ id: 'events', label: 'Events',
    input: { count: sample.length, revision: 1, read: (start, count) => sample.slice(start, start + count) } }]);
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" time-axis="hour" lang="en"
    style="inline-size:500px;block-size:240px" .preparedData=${prepared} .timeComparison=${{}}
    .strings=${{ liteChartBarLabel: '{series} at {label} equals {value}' }}></lr-lite-chart>`);
  await waitUntil(() => points(chart).length === 2);
  await focusByKeyboard(points(chart)[0]! as unknown as HTMLElement);
  const readout = chart.shadowRoot!.querySelector('[part="time-readout"]')!;
  expect(readout.textContent).to.equal(`Events at ${new Intl.NumberFormat('en').format(time)} equals 7`);
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(() => readout.textContent?.endsWith('equals 9') === true);
  expect(readout.textContent).to.include(new Intl.NumberFormat('en').format(time + 1000));
});
