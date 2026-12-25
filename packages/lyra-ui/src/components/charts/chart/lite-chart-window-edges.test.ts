import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraLiteChart } from './lite-chart.class.js';
import '../../lr-lite-chart.js';

const labels = Array.from({ length: 10 }, (_, index) => `L${index}`);
const datasets = [{ label: 'Visits', data: labels.map((_, index) => index + 1) }];
const part = (chart: LyraLiteChart, name: string): HTMLElement =>
  chart.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

describe('lr-lite-chart window edges', () => {
  it('drags and recentres the overview from the full range, then keeps it through a malformed range', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart with-overview type="line" style="width: 500px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    await waitUntil(() => (part(chart, 'overview')?.getBoundingClientRect().width ?? 0) > 0);
    const strip = part(chart, 'overview').getBoundingClientRect();
    const send = (target: HTMLElement, type: string, x: number, pointerId = 5): void => {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId,
        isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: strip.top + strip.height / 2 }));
    };
    expect(chart.xRange ?? null).to.equal(null);
    send(part(chart, 'overview-handle-end'), 'pointerdown', strip.right);
    send(part(chart, 'overview'), 'pointermove', strip.right - strip.width / 2);
    send(part(chart, 'overview'), 'pointerup', strip.right - strip.width / 2);
    expect(chart.xRange).to.deep.equal({ startIndex: 0, endIndex: 4 });
    await chart.updateComplete;
    // A press on the track beyond the window centres the same width there.
    send(part(chart, 'overview'), 'pointerdown', strip.left + strip.width * 0.75);
    send(part(chart, 'overview'), 'pointerup', strip.left + strip.width * 0.75);
    expect(chart.xRange).to.deep.equal({ startIndex: 5, endIndex: 9 });
    chart.xRange = 'all' as unknown as typeof chart.xRange;
    await chart.updateComplete;
    expect(part(chart, 'overview-window').getAttribute('aria-valuemin')).to.equal(
      part(chart, 'overview-window').getAttribute('aria-valuenow'));
  });

  it('moves each kind of category band with a rolling window', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="bar" style="width: 500px"
      .labels=${labels} .datasets=${datasets}></lr-lite-chart>`);
    chart.categoryBands = [
      { start: 0, end: 1, label: 'Gone' },
      { start: 1, end: 6, label: 'Clipped' },
      { start: 'L5', end: 'L6', label: 'By label' },
      { start: 8, end: 'L9', label: 'Mixed start' },
      { start: 'L4', end: 7, label: 'Mixed end' },
    ];
    await chart.updateComplete;
    chart.appendData('L10', [11], 8);
    expect(chart.labels[0]).to.equal('L3');
    expect(chart.categoryBands.map(({ start, end, label }) => [label, start, end])).to.deep.equal([
      ['Clipped', 0, 3], ['By label', 'L5', 'L6'], ['Mixed start', 5, 'L9'], ['Mixed end', 'L4', 4],
    ]);
  });

  it('plots negative square-root bars below zero and all-positive ones above it', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="bar" scale-type="sqrt" style="width: 400px"
      .labels=${['A', 'B']} .datasets=${[{ label: 'Change', data: [-16, -4] }]}></lr-lite-chart>`);
    await chart.updateComplete;
    const heights = (): number[] => [...chart.shadowRoot!.querySelectorAll('[part="bar"]')].map((bar) => bar.getBoundingClientRect().height);
    await waitUntil(() => heights().length === 2 && heights()[0]! > 0);
    expect(heights()[0]! / heights()[1]!).to.be.closeTo(2, 0.1);
    chart.datasets = [{ label: 'Change', data: [16, -4] }];
    await chart.updateComplete;
    const [up, down] = [...chart.shadowRoot!.querySelectorAll('[part="bar"]')].map((bar) => bar.getBoundingClientRect());
    expect(up!.bottom).to.be.closeTo(down!.top, 1.5);
  });
});
