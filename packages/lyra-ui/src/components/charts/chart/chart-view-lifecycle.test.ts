import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraPreparedSeriesData, LyraSeriesObservation } from '../../../utilities/data-preparation.js';
import type { LyraChart } from './chart.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import '../../lr-chart.js';
import '../../lr-lite-chart.js';

it('declines a PNG capture during an unresolved point lookup and recovers after the reading resolves', async () => {
  let finish!: (point: LyraSeriesObservation) => void;
  const descriptor: LyraPreparedSeriesData = {
    kind: 'series', revision: 'snapshot',
    getPoint: () => new Promise(resolve => { finish = resolve; }),
    series: [{
      id: 'sensor', label: 'Sensor', counts: { sourceCount: 6, validCount: 6, invalidCount: 0 },
      xDomain: { min: 0, max: 5 }, yDomain: { min: 2, max: 8 },
      samples: [{ x: 0, y: 2, sourceIndex: 0, breakBefore: true },
        { x: 5, y: 8, sourceIndex: 5, breakBefore: false }],
    }],
  };
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line" style="inline-size:420px"
    .preparedData=${descriptor}></lr-lite-chart>`);
  await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part="point"]').length === 2);
  const lookup = chart.revealSourcePoint({ seriesId: 'sensor', sourceIndex: 3 });
  await waitUntil(() => finish !== undefined);
  try {
    let outcome = 'fulfilled';
    try { await chart.snapshotPng(); }
    catch (error) { outcome = (error as Error).name; }
    expect(outcome).to.equal('InvalidStateError');
  } finally { finish({ x: 3, y: 7 }); }
  expect(await lookup).to.equal(true);
  await chart.updateComplete;
  expect(chart.exportData('csv')).to.include('3:');
  expect((await chart.snapshotPng()).startsWith('data:image/png;base64,')).to.equal(true);
});

it('follows mirrored numeric positions through keyboard selection in an RTL prepared series', async () => {
  const descriptor: LyraPreparedSeriesData = {
    kind: 'series', revision: 'arabic-sensor', getPoint: () => null,
    series: [{
      id: 'sensor', label: 'القياسات', counts: { sourceCount: 6, validCount: 6, invalidCount: 0 },
      xDomain: { min: 0, max: 5 }, yDomain: { min: 2, max: 8 },
      samples: [{ x: 0, y: 2, sourceIndex: 0, breakBefore: true },
        { x: 5, y: 8, sourceIndex: 5, breakBefore: false }],
    }],
  };
  const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart dir="rtl" type="line"
    style="inline-size:420px" .preparedData=${descriptor}></lr-lite-chart>`);
  const root = chart.shadowRoot!;
  const points = () => [...root.querySelectorAll<SVGElement>('[part="point"]')];
  await waitUntil(() => points().length === 2);
  const [first, last] = points();
  expect(first!.getBoundingClientRect().left).to.be.greaterThan(last!.getBoundingClientRect().left);
  const selected: number[] = [];
  chart.addEventListener('lr-source-point-select', event => { selected.push(event.detail.sourceIndex); });
  await focusByKeyboard(first!);
  await sendKeys({ press: 'ArrowLeft' });
  expect(root.activeElement === last).to.equal(true);
  await sendKeys({ press: 'Enter' });
  expect(selected).to.deep.equal([5]);
  await sendKeys({ press: 'ArrowRight' });
  expect(root.activeElement === first).to.equal(true);
  await sendKeys({ press: 'Enter' });
  expect(selected).to.deep.equal([5, 0]);
});

it('relays the category under either side of one Lite Chart context strip to the same Chart.js peer', async () => {
  const holder = await fixture<HTMLDivElement>(html`<div style="inline-size:440px">
    <lr-lite-chart layout="scroll" height="8rem" sync-group="changes" .labels=${['Before', 'After']}
      .datasets=${[{ label: 'Reading', data: [null, null] }]}
      .categoryBands=${[{ start: 0, end: 1, label: 'Calibration', placement: 'strip', fill: 'none' }]}>
    </lr-lite-chart>
    <lr-chart height="8rem" sync-group="changes" without-animation .labels=${['After', 'Before']}
      .datasets=${[{ label: 'Reference', data: [10, 20] }]}>
    </lr-chart>
  </div>`);
  const owner = holder.querySelector<LyraLiteChart>('lr-lite-chart')!;
  const peer = holder.querySelector<LyraChart>('lr-chart')!;
  const strip = () => owner.shadowRoot!.querySelector<SVGRectElement>('[part="category-band-fill"]')!;
  const crosshair = () => peer.shadowRoot!.querySelector<HTMLElement>('[part="sync-crosshair"]');
  const move = async (position: number, label: string) => {
    await hoverUntilMatched(strip(), `hover the ${label} category in the strip`,
      box => [box.left + box.width * position, box.top + box.height / 2]);
    await waitUntil(() => owner.shadowRoot!.querySelector('[part="sync-tooltip"]')?.textContent?.includes(label) === true);
    await waitUntil(() => crosshair() !== null);
  };
  await waitUntil(() => (peer.chartArea?.width ?? 0) > 0 && strip()?.getBoundingClientRect().width > 0);
  // Synchronization loads on demand: a pointer that arrives before it is not replayed, and this test moves only once.
  const synced = (chart: LyraChart | LyraLiteChart) => (chart as unknown as { chartSync: { enabled: boolean } }).chartSync.enabled;
  await waitUntil(() => synced(owner) && synced(peer));
  await owner.updateComplete;
  try {
    await move(0.25, 'Before');
    const before = crosshair()!.getBoundingClientRect().left;
    await move(0.75, 'After');
    await waitUntil(() => crosshair()!.getBoundingClientRect().left < before);
    expect(owner.shadowRoot!.querySelector('[part="sync-tooltip"]')?.textContent).to.include('Calibration');

    const barRuntime = peer.chart;
    peer.type = 'pie';
    await waitUntil(() => !!peer.chart && peer.chart !== barRuntime && !crosshair());
    await hoverUntilMatched(strip(), 'hover the strip while the peer plots slices',
      box => [box.left + box.width * 0.25, box.top + box.height / 2]);
    await waitUntil(() => owner.shadowRoot!.querySelector('[part="sync-tooltip"]')?.textContent?.includes('Before') === true);
    expect(crosshair() === null).to.equal(true);

    const pieRuntime = peer.chart;
    peer.type = 'bar';
    await waitUntil(() => !!peer.chart && peer.chart !== pieRuntime && (peer.chartArea?.width ?? 0) > 0);
    await move(0.25, 'Before');
    expect(crosshair()!.getBoundingClientRect().left).to.be.closeTo(before, 2);
  } finally {
    await resetMouse();
  }
});
